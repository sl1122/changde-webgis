"""多图层管理与符号化样式状态中心。"""

from typing import Dict, List, Optional

from .models import LayerRecord, LayerStyle, LayerSummary, StyleUpdateRequest


class LayerManager:
    """集中管理已加载的所有 GeoJSON 图层及其显隐、透明度、颜色样式。"""

    def __init__(self) -> None:
        self._layers: Dict[str, LayerRecord] = {}
        self._order: List[str] = []

    def add_layer(self, summary: LayerSummary, geojson: Dict) -> LayerRecord:
        record = LayerRecord(summary=summary, style=LayerStyle(), geojson=geojson)
        self._layers[summary.layer_id] = record
        self._order.append(summary.layer_id)
        return record

    def list_layers(self) -> List[LayerRecord]:
        return [self._layers[lid] for lid in self._order if lid in self._layers]

    def get_layer(self, layer_id: str) -> Optional[LayerRecord]:
        return self._layers.get(layer_id)

    def update_style(self, layer_id: str, req: StyleUpdateRequest) -> Optional[LayerRecord]:
        rec = self._layers.get(layer_id)
        if not rec:
            return None
        st = rec.style
        if req.visible is not None:
            st.visible = req.visible
        if req.opacity is not None:
            st.opacity = req.opacity
            st.polygon_fill_opacity = round(max(0.08, min(0.85, req.opacity * 0.5)), 2)
        if req.color:
            # 统一自定义颜色快捷入口：按该图层包含的几何类型同步更新
            st.point_color = req.color
            st.line_color = req.color
            st.polygon_color = req.color
            st.polygon_border = req.color
        if req.point_color:
            st.point_color = req.point_color
        if req.line_color:
            st.line_color = req.line_color
        if req.polygon_color:
            st.polygon_color = req.polygon_color
        return rec

    def remove_layer(self, layer_id: str) -> bool:
        if layer_id not in self._layers:
            return False
        del self._layers[layer_id]
        self._order = [x for x in self._order if x != layer_id]
        return True

    def clear_all(self) -> None:
        self._layers.clear()
        self._order.clear()
