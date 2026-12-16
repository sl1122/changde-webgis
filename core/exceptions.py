"""自定义异常体系：保证非法文件与空要素场景给出友好提示而非程序崩溃。"""


class GeoJSONError(Exception):
    """GeoJSON 处理基础异常。"""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class InvalidGeoJSONError(GeoJSONError):
    """文件格式非法或不是有效的 GeoJSON 结构。"""

    def __init__(self, message: str = "文件格式非法，不是有效的 GeoJSON 数据"):
        super().__init__(message, status_code=400)


class EmptyFeatureError(GeoJSONError):
    """文件为空或不含任何有效地理要素（严格遵循任务书提示文案）。"""

    def __init__(self, message: str = "未找到有效地理要素"):
        super().__init__(message, status_code=422)
