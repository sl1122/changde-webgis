"""Pydantic 强类型数据模型定义。"""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class LayerStyle(BaseModel):
    """图层符号化样式配置（默认遵循任务三：点红 / 线蓝 / 面绿半透明）。"""

    point_color: str = Field(default="#ef4444", description="点要素颜色（默认红色）")
    point_radius: float = Field(default=6.5, ge=2.0, le=20.0)
    line_color: str = Field(default="#2563eb", description="线要素颜色（默认蓝色）")
    line_weight: float = Field(default=2.5, ge=1.0, le=10.0)
    polygon_color: str = Field(default="#22c55e", description="面要素填充色（默认绿色）")
    polygon_border: str = Field(default="#166534", description="面要素边框色（默认深绿色）")
    opacity: float = Field(default=0.8, ge=0.05, le=1.0, description="图层整体透明度（含 0.2/0.5/0.8 档位）")
    polygon_fill_opacity: float = Field(default=0.4, ge=0.05, le=1.0, description="面要素填充透明度（默认 0.4）")
    visible: bool = Field(default=True, description="图层显示/隐藏状态")


class StyleUpdateRequest(BaseModel):
    """前端动态更新图层显隐、透明度与自定义颜色的请求体。"""

    visible: Optional[bool] = None
    opacity: Optional[float] = Field(default=None, ge=0.05, le=1.0)
    color: Optional[str] = None
    point_color: Optional[str] = None
    line_color: Optional[str] = None
    polygon_color: Optional[str] = None


class LayerSummary(BaseModel):
    """GeoJSON 解析摘要信息（同步输出至终端控制台与前端侧边栏）。"""

    layer_id: str
    filename: str
    feature_count: int
    geometry_types: List[str]
    geometry_counts: Dict[str, int]
    property_fields: List[str]
    bbox: Optional[List[float]] = None
    crs_source: str = "WGS-84"
    invalid_repaired: int = 0


class LayerRecord(BaseModel):
    """图层完整返回体（元信息 + 样式 + 标准化 GeoJSON）。"""

    summary: LayerSummary
    style: LayerStyle
    geojson: Dict[str, Any]
