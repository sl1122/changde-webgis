"""GeoJSON 文件解析、校验、GeoPandas/Shapely 拓扑分析与终端摘要打印模块。"""

import json
import uuid
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import geopandas as gpd
from shapely.geometry import mapping, shape
from shapely.validation import make_valid

from .crs_converter import CRSConverter
from .exceptions import EmptyFeatureError, InvalidGeoJSONError
from .models import LayerSummary


class GeoJSONParser:
    """基于 GeoPandas + Shapely 的 GeoJSON 解析与校验引擎。"""

    VALID_GEOM_TYPES = {
        "Point",
        "MultiPoint",
        "LineString",
        "MultiLineString",
        "Polygon",
        "MultiPolygon",
        "GeometryCollection",
    }

    @staticmethod
    def _clean_value(val: Any) -> Any:
        """空值统一规范化为 '暂无数据'（严格遵循任务四要求）。"""
        if val is None:
            return "暂无数据"
        if isinstance(val, str):
            return val.strip() if val.strip() != "" else "暂无数据"
        if isinstance(val, float) and (val != val):  # NaN
            return "暂无数据"
        return val

    @classmethod
    def parse_file(cls, file_path: Path, source_crs: str = "WGS-84") -> Tuple[LayerSummary, Dict[str, Any]]:
        if not file_path.exists():
            raise InvalidGeoJSONError(f"文件不存在：{file_path}")
        raw_text = None
        for enc in ("utf-8-sig", "utf-8", "gb18030", "gbk"):
            try:
                raw_text = file_path.read_text(encoding=enc)
                break
            except UnicodeDecodeError:
                continue
        if raw_text is None:
            raise InvalidGeoJSONError("文件编码无法读取，请使用 UTF-8 或 GBK/GB18030 编码保存")
        return cls.parse_text(raw_text, filename=file_path.name, source_crs=source_crs)

    @classmethod
    def parse_text(
        cls,
        raw_text: str,
        filename: str = "uploaded.geojson",
        source_crs: str = "WGS-84",
    ) -> Tuple[LayerSummary, Dict[str, Any]]:
        if not raw_text or not raw_text.strip():
            raise EmptyFeatureError("未找到有效地理要素")

        try:
            payload = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            raise InvalidGeoJSONError(f"JSON 语法错误（第 {exc.lineno} 行第 {exc.colno} 列）：{exc.msg}") from exc

        if not isinstance(payload, dict) or "type" not in payload:
            raise InvalidGeoJSONError("不是有效的 GeoJSON 对象：缺少必需的 'type' 字段")

        root_type = payload.get("type")
        if root_type == "FeatureCollection":
            raw_features = payload.get("features")
            if not isinstance(raw_features, list):
                raise InvalidGeoJSONError("FeatureCollection 缺少有效的 'features' 数组")
        elif root_type == "Feature":
            raw_features = [payload]
        elif root_type in cls.VALID_GEOM_TYPES:
            raw_features = [{"type": "Feature", "geometry": payload, "properties": {}}]
        else:
            raise InvalidGeoJSONError(f"不支持的 GeoJSON 根类型：'{root_type}'")

        if len(raw_features) == 0:
            raise EmptyFeatureError("未找到有效地理要素")

        normalized_features: List[Dict[str, Any]] = []
        geom_counter: Counter = Counter()
        field_names: List[str] = []
        field_seen = set()
        repaired_count = 0

        for idx, feat in enumerate(raw_features):
            if not isinstance(feat, dict):
                continue
            geom_dict = feat.get("geometry")
            if not isinstance(geom_dict, dict) or geom_dict.get("type") not in cls.VALID_GEOM_TYPES:
                continue

            # 若用户声明源数据为 GCJ-02，则通过 CRSConverter 转为标准 WGS-84 叠加 OSM
            if source_crs.upper() == "GCJ-02" and "coordinates" in geom_dict:
                geom_dict = {
                    "type": geom_dict["type"],
                    "coordinates": CRSConverter.convert_coords_recursive(geom_dict["coordinates"], mode="gcj2wgs"),
                }

            try:
                geom_obj = shape(geom_dict)
            except Exception:
                continue
            if geom_obj.is_empty:
                continue
            if not geom_obj.is_valid:
                geom_obj = make_valid(geom_obj)
                repaired_count += 1

            raw_props = feat.get("properties")
            if not isinstance(raw_props, dict):
                raw_props = {}

            cleaned_props: Dict[str, Any] = {}
            for k, v in raw_props.items():
                key_str = str(k)
                if key_str not in field_seen:
                    field_seen.add(key_str)
                    field_names.append(key_str)
                cleaned_props[key_str] = cls._clean_value(v)

            # 提取悬停名称（严格优先取 name 或 Name）
            hover_name = raw_props.get("name")
            if hover_name is None or str(hover_name).strip() == "":
                hover_name = raw_props.get("Name")
            hover_str = str(hover_name).strip() if (hover_name is not None and str(hover_name).strip() != "") else ""

            # 补充 PyProj 测地线量算结果
            metrics = CRSConverter.measure_geometry(geom_obj)

            gtype = geom_obj.geom_type
            geom_counter[gtype] += 1

            normalized_features.append(
                {
                    "type": "Feature",
                    "id": str(feat.get("id", f"f_{idx + 1}")),
                    "geometry": mapping(geom_obj),
                    "properties": cleaned_props,
                    "_meta": {
                        "hover_name": hover_str,
                        "geom_type": gtype,
                        "metrics": metrics,
                    },
                }
            )

        if not normalized_features:
            raise EmptyFeatureError("未找到有效地理要素")

        # 通过 GeoPandas 构建 GeoDataFrame 进行空间范围（total_bounds）计算
        gdf = gpd.GeoDataFrame.from_features(normalized_features, crs="EPSG:4326")
        bounds = gdf.total_bounds.tolist() if len(gdf) > 0 else None
        bbox = [round(float(x), 6) for x in bounds] if bounds is not None else None

        layer_id = f"lyr_{uuid.uuid4().hex[:8]}"
        summary = LayerSummary(
            layer_id=layer_id,
            filename=filename,
            feature_count=len(normalized_features),
            geometry_types=list(geom_counter.keys()),
            geometry_counts=dict(geom_counter),
            property_fields=field_names,
            bbox=bbox,
            crs_source=source_crs,
            invalid_repaired=repaired_count,
        )

        # 任务二硬性要求：在控制台打印解析摘要（要素数量、几何类型、属性字段名列表）
        cls.print_console_summary(summary)

        fc = {
            "type": "FeatureCollection",
            "name": filename,
            "features": normalized_features,
        }
        return summary, fc

    @staticmethod
    def print_console_summary(summary: LayerSummary) -> None:
        line = "=" * 62
        print(f"\n{line}")
        print(f"[GeoJSON 解析成功] 文件名：{summary.filename} (ID: {summary.layer_id})")
        print(f"  · 要素数量：{summary.feature_count}")
        geom_desc = ", ".join(f"{k}×{v}" for k, v in summary.geometry_counts.items())
        print(f"  · 几何类型：{', '.join(summary.geometry_types)} ({geom_desc})")
        fields_desc = ", ".join(summary.property_fields) if summary.property_fields else "（无属性字段）"
        print(f"  · 属性字段（{len(summary.property_fields)}）：{fields_desc}")
        if summary.bbox:
            print(f"  · 空间范围 (BBox)：{summary.bbox}")
        if summary.invalid_repaired > 0:
            print(f"  · Shapely 拓扑修复：{summary.invalid_repaired} 个要素已自动修复")
        print(f"{line}\n")
