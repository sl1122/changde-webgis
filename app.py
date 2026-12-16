"""统一入口：常德市公共服务 WebGIS + 《Python 程序设计》GeoJSON 地图浏览器。

运行方式：
    python app.py
    python app.py --file sample_data/changde_districts_wgs84.geojson
"""

import argparse
import threading
import time
import webbrowser
from pathlib import Path
from typing import Dict, List
from urllib.parse import unquote

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from core import (
    EmptyFeatureError,
    GeoJSONError,
    GeoJSONParser,
    InvalidGeoJSONError,
    LayerManager,
    StyleUpdateRequest,
)

BASE_DIR = Path(__file__).resolve().parent
SAMPLE_DIR = BASE_DIR / "sample_data"

app = FastAPI(
    title="常德 WebGIS · Python GeoJSON 地图浏览器",
    description="融合常德公共服务 WebGIS 与《Python 程序设计》GeoJSON 地图浏览器（FastAPI + GeoPandas + Shapely + PyProj）。",
    version="1.47.0",
)

layer_manager = LayerManager()

SAMPLE_CATALOG: Dict[str, Dict[str, str]] = {
    "districts": {
        "file": "changde_districts_wgs84.geojson",
        "display_name": "常德武陵鼎城行政边界.geojson",
        "label": "常德中心城区行政边界（武陵区 · 鼎城区 · 面）",
    },
    "roads": {
        "file": "changde_roads_wgs84.geojson",
        "display_name": "常德主干道路网.geojson",
        "label": "常德主干道路网（线）",
    },
    "schools": {
        "file": "changde_schools_wgs84.geojson",
        "display_name": "常德市区学校设施.geojson",
        "label": "常德市区学校设施（点）",
    },
}


@app.exception_handler(GeoJSONError)
async def geojson_exception_handler(_request: Request, exc: GeoJSONError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


@app.get("/api/samples")
async def list_samples() -> List[Dict[str, str]]:
    out = []
    for key, info in SAMPLE_CATALOG.items():
        if (SAMPLE_DIR / info["file"]).exists():
            out.append({"key": key, "label": info["label"], "file": info["file"]})
    return out


@app.get("/api/layers")
async def get_layers():
    return [rec.model_dump() for rec in layer_manager.list_layers()]


@app.post("/api/upload")
async def upload_geojson(
    file: UploadFile = File(...),
    source_crs: str = Form("WGS-84"),
):
    raw_name = unquote(file.filename or "上传图层.geojson")
    filename = Path(raw_name.replace("\\", "/")).name or "上传图层.geojson"
    raw_bytes = await file.read()
    if not raw_bytes:
        raise EmptyFeatureError("未找到有效地理要素")
    raw_text = None
    for enc in ("utf-8-sig", "utf-8", "gb18030", "gbk"):
        try:
            raw_text = raw_bytes.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if raw_text is None:
        raise InvalidGeoJSONError("无法解码文件编码，请使用 UTF-8 或 GBK/GB18030 编码保存后重试")

    summary, fc = GeoJSONParser.parse_text(raw_text, filename=filename, source_crs=source_crs)
    record = layer_manager.add_layer(summary, fc)
    return record.model_dump()


@app.post("/api/sample/{sample_key}")
async def load_sample(sample_key: str):
    info = SAMPLE_CATALOG.get(sample_key)
    if not info:
        raise HTTPException(status_code=404, detail=f"未找到示例数据：{sample_key}")
    path = SAMPLE_DIR / info["file"]
    summary, fc = GeoJSONParser.parse_file(path, source_crs="WGS-84")
    if info.get("display_name"):
        summary.filename = info["display_name"]
        fc["name"] = info["display_name"]
    record = layer_manager.add_layer(summary, fc)
    return record.model_dump()


@app.patch("/api/layers/{layer_id}/style")
async def update_layer_style(layer_id: str, req: StyleUpdateRequest):
    rec = layer_manager.update_style(layer_id, req)
    if not rec:
        raise HTTPException(status_code=404, detail="未找到指定图层")
    return {"summary": rec.summary.model_dump(), "style": rec.style.model_dump()}


@app.delete("/api/layers/{layer_id}")
async def delete_layer(layer_id: str):
    if not layer_manager.remove_layer(layer_id):
        raise HTTPException(status_code=404, detail="未找到指定图层")
    return {"ok": True, "layer_id": layer_id}


@app.get("/")
async def serve_index():
    return FileResponse(BASE_DIR / "index.html")


# 挂载静态目录与根目录文件（放在 API 路由之后避免遮盖 /api 与 /docs）
for sub in ("data", "fonts", "vendor", "sample_data"):
    p = BASE_DIR / sub
    if p.exists():
        app.mount(f"/{sub}", StaticFiles(directory=str(p)), name=sub)


@app.get("/{file_name:path}")
async def serve_root_asset(file_name: str):
    target = (BASE_DIR / file_name).resolve()
    if not str(target).startswith(str(BASE_DIR.resolve())) or not target.is_file():
        raise HTTPException(status_code=404, detail="Not Found")
    return FileResponse(target)


def _open_browser_later(url: str) -> None:
    time.sleep(1.0)
    try:
        webbrowser.open(url)
    except Exception:
        pass


def main() -> None:
    parser = argparse.ArgumentParser(description="常德 WebGIS · Python GeoJSON 地图浏览器")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址（默认 127.0.0.1）")
    parser.add_argument("--port", type=int, default=8000, help="监听端口（默认 8000）")
    parser.add_argument("--file", type=str, default="", help="启动时自动解析并加载指定本地 GeoJSON 文件")
    parser.add_argument("--crs", type=str, default="WGS-84", choices=["WGS-84", "GCJ-02"])
    parser.add_argument("--no-browser", action="store_true", help="启动时不自动打开浏览器")
    args = parser.parse_args()

    if args.file:
        try:
            summary, fc = GeoJSONParser.parse_file(Path(args.file), source_crs=args.crs)
            layer_manager.add_layer(summary, fc)
        except GeoJSONError as exc:
            print(f"[启动预加载失败] {exc.message}")

    url = f"http://{args.host}:{args.port}/"
    print(f"统一 WebGIS & Python GeoJSON 地图浏览器已启动：{url}")
    print(f"OpenAPI 交互接口文档：{url}docs")
    if not args.no_browser:
        threading.Thread(target=_open_browser_later, args=(url,), daemon=True).start()

    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
