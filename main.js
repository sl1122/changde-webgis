/* ============================================================
 * 常德市城市公共服务 WebGIS 系统 - main.js（v39 全开源版）
 * 引擎：Leaflet 1.9 + OpenStreetMap 瓦片 + leaflet.markercluster
 * 坐标系：WGS-84（数据已由 GCJ-02 反变换，浏览器定位零转换直接叠加）
 * 不含任何高德成分：无高德底图 / 无高德组件 / 无高德 API 缓存
 * ============================================================ */
(function () {
    'use strict';

    // ---------------- 1. 数据加载（服务器 fetch 优先，内嵌 geo-data 兜底） ----------------
    var GEO_KEYS = ['school', 'hospital', 'scenic', 'road'];
    var DATA = {};
    var EMBED = null;
    try { EMBED = JSON.parse(document.getElementById('geo-data').textContent); } catch (e) { EMBED = null; }

    function fetchOrEmbed(key) {
        return fetch('data/' + key + '.geojson')
            .then(function (r) { return r.json(); })
            .then(function (d) { DATA[key] = d; })
            .catch(function () { if (EMBED && EMBED[key]) DATA[key] = EMBED[key]; });
    }

    // ---------------- 2. 工具函数 ----------------
    function havMeters(lat1, lng1, lat2, lng2) {
        var R = 6371000, p1 = lat1 * Math.PI / 180, p2 = lat2 * Math.PI / 180;
        var dp = (lat2 - lat1) * Math.PI / 180, dl = (lng2 - lng1) * Math.PI / 180;
        var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
        return 2 * R * Math.asin(Math.sqrt(h));
    }
    function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
    function toast(msg, isErr) {
        var el = document.getElementById('map-toast');
        if (!el) return;
        // v144：脱离 #map 层叠上下文，挂到 body 顶层，避免被全屏专题出图工作台(z-index:1600)遮挡
        if (el.parentNode !== document.body) document.body.appendChild(el);
        el.textContent = msg;
        el.className = 'map-toast' + (isErr ? ' error' : '');
        el.hidden = false;
        clearTimeout(toast._t);
        toast._t = setTimeout(function () { el.hidden = true; }, isErr ? 7000 : 4000);
    }
    function showMeasure(msg, persist) {
        var el = document.getElementById('measure-result');
        if (!el) return;
        // v81：空消息不显示卡片——杜绝只剩关闭按钮的空壳残留
        if (!msg) { el.hidden = true; return; }
        var txt = document.getElementById('measure-text');
        if (txt) txt.textContent = msg; else el.textContent = msg;
        var done = document.getElementById('measure-done');
        if (done) done.hidden = !measure || !measure.mode;
        el.hidden = false;
        clearTimeout(showMeasure._t);
        // v79：结果卡常驻（清除测量 / 退出模式 / 切换工具时隐藏）；操作提示卡 3s 自动消退
        if (!persist) {
            showMeasure._t = setTimeout(function () { el.hidden = true; }, 3000);
        }
    }

    // ---------------- 3. 地图（Leaflet + 多源开源底图，默认高德瓦片） ----------------
    var gcjMode = true; // 当前底图是否为高德 GCJ-02（默认高德，切换时同步数据坐标系）
    var map = L.map('map', {
        center: gcjMode ? [29.045, 111.69] : gcj2wgs([29.045, 111.69]),
        zoom: 13,
        zoomControl: false,
        minZoom: 3,
        maxZoom: 18,
        attributionControl: true,
        // v125：矢量线/面/圆标记默认走 Canvas 后端（Leaflet 官方 FAQ：矢量大数据从 SVG 切 Canvas，
        // 避免每条线/每个圆一个 SVG path 节点）。内置设施点仍是 divIcon DOM marker，不受此 renderer 影响；
        // tooltip / 弹窗是独立 overlay，也不经过 renderer。
        renderer: L.canvas()
    });
    // 底图多源链：高德矢量/栅格（GCJ-02，国内最快最稳）→ OSM（WGS-84）
    // 同坐标系内先切换（高德矢量→高德栅格，数据不重绘、无缝），跨坐标系才重绘数据
    // v54：裁剪掉易丢瓦片的 CartoDB / ArcGIS 源，保留三个稳定源
    var TILE_CHAIN = [
        { url: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', name: '高德·矢量', gcj: true, maxZoom: 18, attr: '&copy; <a href="https://www.amap.com/">高德地图</a> &copy; OpenStreetMap &copy; CARTO' },
        { url: 'https://wprd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=7&x={x}&y={y}&z={z}', name: '高德·栅格', gcj: true, maxZoom: 18, attr: '&copy; <a href="https://www.amap.com/">高德地图</a> &copy; OpenStreetMap &copy; CARTO' },
        { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', name: 'OSM', attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
        { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', name: '卫星影像', gcj: false, maxZoom: 18, subs: '', attr: '&copy; <a href="https://www.esri.com/en-us/arcgis/products/arcgis-location-services/overview">Esri</a>, Maxar, Earthstar Geographics' }
    ];
    // v100：高德 wprd0{s}+night=1 瓦片参数实测无效（返回仍亮色，PIL 实测 avg-rgb 228,222,209）；免费暗色瓦片源
    // （Carto Dark / Esri Dark Gray / OpenFreeMap）2026 已全部 API key 化或停服；高德暗色样式只能走 JS API 矢量
    // 渲染（mapStyle，需 AMap 地图实例，与 Leaflet 瓦片体系不兼容）。夜间底图统一由 CSS 高覆盖深色遮罩
    // --map-tint: rgba(8,12,32,.8) 呈现深色底（视觉=底色真正更换），POI/道路/标注在上层保持原色清晰；纯 CSS
    // 单层合成一次、零逐帧开销、拖动缩放零 filter 成本。
    // 标准 WGS-84 → GCJ-02（高德）加密转换
    function transformLat(x, y) {
        var ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
        ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
        ret += (20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin(y / 3.0 * Math.PI)) * 2.0 / 3.0;
        ret += (160.0 * Math.sin(y / 12.0 * Math.PI) + 320 * Math.sin(y * Math.PI / 30.0)) * 2.0 / 3.0;
        return ret;
    }
    function transformLng(x, y) {
        var ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
        ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
        ret += (20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin(x / 3.0 * Math.PI)) * 2.0 / 3.0;
        ret += (150.0 * Math.sin(x / 12.0 * Math.PI) + 300.0 * Math.sin(x / 30.0 * Math.PI)) * 2.0 / 3.0;
        return ret;
    }
    // v144：境外坐标保护（避免中国境外数据被误加火星偏移）
    function outOfChina(lat, lng) {
        return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
    }
    function wgs2gcj(ll) { // [lat, lng] → GCJ-02 [lat, lng]
        var lat = ll[0], lng = ll[1];
        if (outOfChina(lat, lng)) return [lat, lng];
        var a = 6378245.0, ee = 0.00669342162296594323;
        var dLat = transformLat(lng - 105.0, lat - 35.0);
        var dLng = transformLng(lng - 105.0, lat - 35.0);
        var radLat = lat / 180.0 * Math.PI;
        var magic = Math.sin(radLat);
        magic = 1 - ee * magic * magic;
        var sqrtMagic = Math.sqrt(magic);
        dLat = (dLat * 180.0) / ((a * (1 - ee)) / (magic * sqrtMagic) * Math.PI);
        dLng = (dLng * 180.0) / (a / sqrtMagic * Math.cos(radLat) * Math.PI);
        return [lat + dLat, lng + dLng];
    }
    // GeoJSON [lng,lat] → Leaflet [lat,lng]
    // 数据坐标 = GCJ-02（高德原始采集，v36 时代坐标系）：高德底图零转换直用（完全对齐），
    // 开源底图(WGS-84)时动态转换；v144 升级为 4 次迭代精确反解（残差 < 0.01m）+ 境外保护
    function gcj2wgs(ll) { // [lat,lng] GCJ-02 → WGS-84 [lat,lng]
        var gLat = ll[0], gLng = ll[1];
        if (outOfChina(gLat, gLng)) return [gLat, gLng];
        var wLat = gLat, wLng = gLng;
        for (var iter = 0; iter < 4; iter++) {
            var tmp = wgs2gcj([wLat, wLng]);
            var dLat = tmp[0] - gLat, dLng = tmp[1] - gLng;
            wLat -= dLat;
            wLng -= dLng;
            if (Math.abs(dLat) < 1e-9 && Math.abs(dLng) < 1e-9) break;
        }
        return [wLat, wLng];
    }
    function toMapCoord(c) {
        var ll = [c[1], c[0]];
        return gcjMode ? ll : gcj2wgs(ll);
    }
    function fromMapLatLng(latlng) {
        var lat = Array.isArray(latlng) ? latlng[0] : latlng.lat;
        var lng = Array.isArray(latlng) ? latlng[1] : latlng.lng;
        var gcj = gcjMode ? [lat, lng] : wgs2gcj([lat, lng]);
        return [gcj[1], gcj[0]];
    }
    var tile = null, tileIdx = 0, tileWatchdog = null;
    var basemapLocked = false; // 手动选择底图后锁定，不再自动跳变
    function activateTile(idx, silent) {
        var old = tile;
        var t = TILE_CHAIN[idx];
        var mz = t.maxZoom || 20;
        var newT = L.tileLayer(t.url, {
            maxZoom: mz, maxNativeZoom: mz, subdomains: t.subs || '1234',
            attribution: t.attr
        });
        var errN = 0;
        newT.on('tileerror', function () {
            errN++;
            // 单源连续失败过多才降级；手动锁定后不自动切换，仅提示
            if (errN >= 8 && tileIdx < TILE_CHAIN.length - 1) {
                if (basemapLocked) {
                    toast('底图加载异常（' + TILE_CHAIN[tileIdx].name + '），可在「底图」面板手动切换');
                } else {
                    activateTile(tileIdx + 1, true);
                    toast('底图加载不畅，已切换为 ' + TILE_CHAIN[tileIdx].name + ' 瓦片');
                }
            }
        });
        // 平滑切换：新源首张瓦片加载成功后移除旧层，避免切换瞬间地图空白
        newT.on('load', function () {
            if (old && old !== newT) { try { map.removeLayer(old); } catch (e) { } }
        });
        newT.addTo(map);
        tile = newT;
        tileIdx = idx;
        // 切换底图时自动隐藏测量结果卡片（状态联动）
        try { hideMeasureCard(); } catch (e) { }
        // 底图坐标系切换 → 全部数据与定位点重绘对齐（高德矢量/栅格同为 GCJ-02，不触发重绘）
        var wasGcj = gcjMode;
        gcjMode = !!t.gcj;
        if (wasGcj !== gcjMode) {
            try { refreshAllLayers(); } catch (e) { }
            try { if (typeof renderCustom === 'function') renderCustom(); } catch (e) { }
            try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
            try { if (window.__spatial && window.__spatial.syncCrs) window.__spatial.syncCrs(); } catch (e) { }
            try { if (window.__vizChart && window.__vizChart.syncCrs) window.__vizChart.syncCrs(); } catch (e) { }
            try { if (window.__zoneSum && window.__zoneSum.syncCrs) window.__zoneSum.syncCrs(); } catch (e) { }
            if (geoLastBest && typeof geoLastBest.lat === 'number' && typeof geoLastBest.lng === 'number')
                renderLoc(L.latLng(geoLastBest.lat, geoLastBest.lng), geoLastBest.acc, geoLastBest.src || '', 'gps', false);
            if (typeof pointsLayer !== 'undefined' && pointsLayer &&
                (pointsLayer.clusters.school || pointsLayer.plains.school)) map.setView(map.getCenter(), map.getZoom());
        }
        // 兜底：3 秒后新源仍无任何瓦片加载则强制移除旧层（避免双重叠加）
        setTimeout(function () {
            if (old && old !== newT) { try { map.removeLayer(old); } catch (e) { } }
        }, 3000);
        // 看门狗：12 秒后瓦片仍稀少且 5 秒内无增长才判定当前源过慢，降级下一源
        function loadedCount() {
            var n = 0;
            try {
                Object.keys(newT._tiles).forEach(function (k) {
                    if (newT._tiles[k] && newT._tiles[k].loaded) n++;
                });
            } catch (e) { }
            return n;
        }
        if (tileWatchdog) clearTimeout(tileWatchdog);
        tileWatchdog = setTimeout(function () {
            var n1 = loadedCount();
            setTimeout(function () {
                var n2 = loadedCount();
                if (n2 < 10 && n2 - n1 < 2 && tileIdx < TILE_CHAIN.length - 1) {
                    if (basemapLocked) {
                        toast('底图加载缓慢（' + TILE_CHAIN[tileIdx].name + '），可在「底图」面板手动切换');
                    } else {
                        activateTile(tileIdx + 1, true);
                        toast('底图加载缓慢，已切换为 ' + TILE_CHAIN[tileIdx].name + ' 瓦片');
                    }
                }
            }, 5000);
        }, 12000);
    }
    // 默认直接启用高德矢量瓦片（国内加载最快），异常自动在同坐标系内切换高德栅格，再降级 OSM/CartoDB/ArcGIS
    activateTile(0);
    L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 140 }).addTo(map);
    // 自定义放大缩小按钮
    // 缩放键：防抖 320ms，避免快速连点触发多级缩放叠加导致卡顿
    function bindZoom(btnId, fn) {
        var btn = document.getElementById(btnId);
        if (!btn) return;
        var locked = false;
        btn.addEventListener('click', function () {
            if (locked) return;
            locked = true;
            setTimeout(function () { locked = false; }, 320);
            fn();
        });
    }
    bindZoom('btn-zoom-in', function () { map.zoomIn(); });
    bindZoom('btn-zoom-out', function () { map.zoomOut(); });

    var INIT_CENTER = [29.045, 111.69], INIT_ZOOM = 13; // GCJ-02 中心（高德底图直用）

    // ---------------- 4. 图层管理 ----------------
    var LAYER_CONFIG = {
        school: { name: '学校', color: '#2563eb', radius: 7 },
        hospital: { name: '医院', color: '#dc2626', radius: 7 },
        scenic: { name: '景点', color: '#059669', radius: 7 },
        road: { name: '道路', color: '#d97706' }
    };
    var layerState = {
        school: { visible: true, data: [] },
        hospital: { visible: true, data: [] },
        scenic: { visible: true, data: [] },
        road: { visible: true, data: [] }
    };
    // Leaflet 图层对象：pointsLayer.clusters[key] / plains[key]（每个图层独立槽位，可同时显示）
    var pointsLayer = { clusters: {}, plains: {} };
    var linesLayer = null;
    var clusterEnabled = true;

    // 用户打点道路库（localStorage 持久化；与内置 14 条道路合并显示，同名自动替代内置线）
    var userRoads = [];
    function loadUserRoads() {
        try { userRoads = JSON.parse(localStorage.getItem('cd_user_roads') || '[]'); } catch (e) { userRoads = []; }
        if (!Array.isArray(userRoads)) userRoads = [];
    }
    function saveUserRoads() {
        try { localStorage.setItem('cd_user_roads', JSON.stringify(userRoads)); } catch (e) { }
    }
    loadUserRoads();

    // ---------------- v114：自建要素统一数据模型（点 / 线 / 面） ----------------
    // 存储结构：[{id, geometry:{type,coordinates}, properties:{name,kind,remark}, crs, ts}]
    // 坐标约定与既有图层一致：存 [lng,lat]（底图坐标系），显示统一走 toMapCoord()
    var CF_KEY = 'cd_custom_features';
    var customFeatures = [];
    var CF_KINDS = ['设施点', '公交站', '公园', '自定区域', '道路'];
    // v126：兜底类型也走主题变量（--cf-*），随材质包/夜间/纸笺联动；不再写死 hex。
    // 变量名与 CSS :root / night / paper 三段一一对应，未知新类型落区域紫兜底。
    var CF_KIND_VAR = { '设施点': '--cf-facility', '公交站': '--cf-bus', '公园': '--cf-park', '自定区域': '--cf-area' };
    // v120：导入归并出的「学校/医院/景点/道路」直接取内置图层色（跟主题变量走），
    // 否则四类全落进兜底色，侧栏三行点色一样、地图上同是学校却两个颜色
    var CF_KIND_TO_LAYER = { '学校': 'school', '医院': 'hospital', '景点': 'scenic', '道路': 'road' };
    function cfColor(kind) {
        var lk = CF_KIND_TO_LAYER[kind];
        if (lk && LAYER_CONFIG[lk]) return LAYER_CONFIG[lk].color;
        var v = CF_KIND_VAR[kind];
        if (v) return themeCSSVar(v);
        return themeCSSVar('--cf-area');
    }
    // ===== v122：导入文件即图层 =====
    // 每个要素记住自己的来源文件（properties.source），图层管理按「文件 → 地类」两级呈现。
    // 显隐的唯一真源是 pair 开关（source|kind）；文件行的勾选只是该文件全部 pair 的批量镜像，
    // 不再另存一份 cfFileOn —— 双真源必然出现「文件勾着、子类全关」的自相矛盾态。
    var CF_SRC_MANUAL = '手工绘制';
    function cfSource(f) {
        var s = f && f.properties && f.properties.source;
        s = s ? String(s).trim() : '';
        return s || CF_SRC_MANUAL;
    }
    function cfKindOf(f) { return (f && f.properties && f.properties.kind) || '设施点'; }
    function cfPairKey(srcOrF, kind) {
        var s = (typeof srcOrF === 'string') ? srcOrF : cfSource(srcOrF);
        var k = (kind == null) ? cfKindOf(srcOrF) : kind;
        return s + '\u0001' + k;
    }
    var cfPairOn = {};        // pairKey -> false 表示「该文件下的该类」隐藏
    function cfRowVisible(f) { return cfPairOn[cfPairKey(f)] !== false; }
    // v119：外部数据（如常德地区 js）的业务类型五花八门——先归一到本站的四类点/线，再成层，
    // 避免「高等院校」「卫生院」「风景名胜」各占一行，图层列表被同义类型撑散
    var KIND_EXACT = {
        '学校': '学校', '高校': '学校', '大学': '学校', '学院': '学校', '中学': '学校', '小学': '学校', '幼儿园': '学校',
        '医院': '医院', '医疗': '医院', '卫生院': '医院', '诊所': '医院', '医疗机构': '医院',
        '景点': '景点', '景区': '景点', '风景名胜': '景点', '公园': '景点', '旅游景点': '景点', '古迹': '景点',
        '道路': '道路', '公路': '道路', '主干道': '道路', '街道': '道路',
        '公交站': '公交站', '公交站点': '公交站', '站台': '公交站',
        '区域': '自定区域', '片区': '自定区域', '自定区域': '自定区域',
        '设施点': '设施点'
    };
    // 只对强特征词做包含匹配，避免「公园路」被判成景点、「学院路」被判成学校
    // v120：补「医院」包含词——外部数据常写「三甲医院」「人民医院」「口腔医院」，只认 exact 会把它们各立一行
    var KIND_CONTAIN = ['高校', '大学', '学院', '中学', '小学', '幼儿园', '卫生院', '诊所', '医院', '景区', '风景名胜', '公交站', '公交站点'];
    function normKind(raw) {
        var s = String(raw == null ? '' : raw).trim().slice(0, 12);
        if (!s) return '设施点';
        if (KIND_EXACT[s]) return KIND_EXACT[s];
        if (s.indexOf('路') >= 0 && s.length <= 6) return '道路';
        for (var i = 0; i < KIND_CONTAIN.length; i++) {
            if (s.indexOf(KIND_CONTAIN[i]) >= 0) return KIND_EXACT[KIND_CONTAIN[i]];
        }
        return s;
    }
    function cfCoordList(f) {
        if (!f || !f.geometry) return [];
        var g = f.geometry;
        if (g.type === 'Point') return [g.coordinates];
        if (g.type === 'LineString') return g.coordinates || [];
        if (g.type === 'Polygon') return (g.coordinates && g.coordinates[0]) || [];
        return [];
    }
    function cfById(id) {
        for (var i = 0; i < customFeatures.length; i++) if (String(customFeatures[i].id) === String(id)) return customFeatures[i];
        return null;
    }
    // v119：地区归属——按坐标粗判常德市域框，导入数据在图层行上直接标出所属地区
    var REGION_BOX = { w: 110.9, e: 112.4, s: 28.5, n: 30.1 };
    function regionOfPoint(c) {
        if (!c || c.length < 2) return '未标注';
        if (c[0] >= REGION_BOX.w && c[0] <= REGION_BOX.e && c[1] >= REGION_BOX.s && c[1] <= REGION_BOX.n) return '常德';
        return '外地';
    }
    // v122：地区判定下沉到"要素集合"层——文件与地类各自用自己那批点算归属，互不串味
    function regionOfList(list) {
        var cd = 0, out = 0;
        (list || []).forEach(function (f) {
            var r = regionOfPoint((cfCoordList(f) || [])[0]);
            if (r === '常德') cd++; else if (r === '外地') out++;
        });
        if (!cd && !out) return '未标注';
        if (cd && !out) return '常德';
        if (out && !cd) return '外地';
        return '常德+外';
    }
    function regionOfKind(k) {
        return regionOfList(customFeatures.filter(function (f) { return (f.properties.kind || '设施点') === k; }));
    }
    function saveCustom() {
        try {
            localStorage.setItem(CF_KEY, JSON.stringify(customFeatures));
        } catch (e) {
            // v144：捕获 localStorage 5MB 配额溢出并显式提示，杜绝静默丢档
            toast('本地存储空间已满（>5MB），本次自建/导入要素仅在当前会话生效，刷新后将丢失，建议精简或导出备份', true);
        }
    }
    function loadCustom() {
        var raw = null;
        try { raw = localStorage.getItem(CF_KEY); } catch (e) { }
        if (raw === null) {
            // 首次运行 v114：把旧 cd_user_roads 一次性迁入，旧键保留只读，不删用户数据
            customFeatures = (userRoads || []).map(function (r, i) {
                return {
                    id: 'cf' + (r.id || (Date.now() + i)),
                    geometry: { type: 'LineString', coordinates: (r.coordinates || []).slice() },
                    properties: { name: (r.street || r.name || ('道路' + (i + 1))), kind: '道路', remark: '' },
                    crs: r.crs || 'WGS-84', ts: r.ts || Date.now(), legacy: 'cd_user_roads'
                };
            }).filter(function (f) { return f.geometry.coordinates.length >= 2; });
            saveCustom();
        } else {
            try { customFeatures = JSON.parse(raw); } catch (e) { customFeatures = []; }
        }
        if (!Array.isArray(customFeatures)) customFeatures = [];
        customFeatures = customFeatures.filter(function (f) { return f && f.geometry && f.properties; });
    }
    loadCustom();

    function userRoadPopupHtml(r) {
        var n = (r.coordinates || []).length;
        var dt = r.ts ? new Date(r.ts).toLocaleString() : '';
        return '<div class="pw-box"><div class="pw-t" style="border-left-color:#6d28d9">我的标注 · ' + esc(r.street || r.name) + '</div>' +
            '<div class="pw-row"><span class="pw-k">点数</span><span class="pw-v">' + n + '</span></div>' +
            '<div class="pw-row"><span class="pw-k">坐标系</span><span class="pw-v">' + esc(r.crs || 'GCJ-02') + '</span></div>' +
            '<div class="pw-row"><span class="pw-k">底图</span><span class="pw-v">' + esc(r.basemap || '-') + '</span></div>' +
            '<div class="pw-row"><span class="pw-k">时间</span><span class="pw-v">' + esc(dt) + '</span></div></div>';
    }

    function pointPopupHtml(key, p, fid) {
        var c = LAYER_CONFIG[key];
        var rows = [
            ['名称', p.name], ['类别', p.type || '-'], ['区域', p.adname || '-'],
            ['地址', p.address || '-'], ['来源', p.source || '-']
        ].map(function (r) {
            return '<div class="pw-row"><span class="pw-k">' + r[0] + '</span><span class="pw-v">' + esc(r[1]) + '</span></div>';
        }).join('');
        // v117b：单点删除入口（只删这一个要素，图层与其它点保留）
        var del = '<button type="button" class="pw-del" data-poi-key="' + key + '" data-poi-id="' + esc(fid) +
            '" data-poi-name="' + esc(p.name) + '">删除此点</button>';
        return '<div class="pw-box"><div class="pw-t" style="border-left-color:' + c.color + '">' + esc(p.name) + '</div>' + rows + del + '</div>';
    }
    function roadPopupHtml(p) {
        return '<div class="pw-box"><div class="pw-t" style="border-left-color:#d97706">' + esc(p.name) + '</div>' +
            '<div class="pw-row"><span class="pw-k">类别</span><span class="pw-v">' + esc(p.type || '主干道') + '</span></div>' +
            '<div class="pw-row"><span class="pw-k">长度</span><span class="pw-v">' + (p.len_km != null ? esc(p.len_km) + ' 公里' : '-') + '</span></div>' +
            '</div>';
    }

    // v115 地物点「形状语义化」：学校=方块+书页 / 医院=方块+十字 / 景点=四瓣花
    // 统一画法：1.5px 白环 + 同色核，夜间由 repaintThemeColors 换核色
    var POI_SHAPE = {
        school: '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="3.2"/>',
        hospital: '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="3.2"/>',
        scenic: '<g><circle cx="12" cy="8.2" r="3.6"/><circle cx="15.8" cy="12" r="3.6"/><circle cx="12" cy="15.8" r="3.6"/><circle cx="8.2" cy="12" r="3.6"/><circle cx="12" cy="12" r="2.1"/></g>'
    };
    var POI_GLYPH = {
        school: '<rect x="8.2" y="8" width="7.6" height="1.7" rx=".5" opacity=".92"/><rect x="8.2" y="11.2" width="7.6" height="1.7" rx=".5" opacity=".92"/><rect x="8.2" y="14.4" width="4.8" height="1.7" rx=".5" opacity=".92"/>',
        hospital: '<rect x="11" y="8" width="2" height="10" rx=".5"/><rect x="7" y="12" width="10" height="2" rx=".5"/>',
        scenic: '<path d="M6.6 17.4 L10.8 9.6 L14 15 L16.4 11.8 L19.8 17.4 Z" opacity=".92"/><circle cx="17.6" cy="8.6" r="1.5" opacity=".7"/>'
    };
    // v116 纸章图钉：白纸圆章 + 类别色细环 + 下压尖角，取代 v115 的实心方块
    function poiIconHtml(key) {
        var c = LAYER_CONFIG[key] ? LAYER_CONFIG[key].color : '#2563eb';
        return '<svg class="poi-svg" viewBox="0 0 28 32" width="24" height="26" aria-hidden="true">' +
            '<path d="M14 31 L9.9 21.5 h8.2 Z" fill="' + c + '" fill-opacity=".9"/>' +
            '<circle cx="14" cy="13" r="9.4" fill="#fffdf8" stroke="' + c + '" stroke-width="1.5"/>' +
            '<g fill="' + c + '" transform="translate(2,1)">' + (POI_GLYPH[key] || '') + '</g>' +
            '</svg>';
    }
    // ---- v124：内置设施点多选（Shift 点选 / 多选态点击不弹卡 / 实时淡化预览）----
    // v122 只在自建要素上做了多选，内置 POI 仍走 bindPopup：卡片必弹、遮住半屏，且无法追加选择。
    // 这里把卡片改成「受控打开」（不再 bindPopup 自动开），点击语义：
    //   无选中 + 普通点击 -> 开卡片；Shift/Ctrl/⌘ 点击 -> 进入/追加多选；
    //   已有多选 + 普通点击 -> 追加/取消（手机上没法按 Shift，也能继续选）；
    //   多选态一律不开卡片，选中/未选中靠透明度 100% / 34% 实时预览。
    var POI_MK = {};                 // fid -> marker
    var poiSel = { ids: [] };        // 多选集合（fid 是坐标指纹，已带图层 key）
    var poiBatchDel = false;
    var pwPopup = null;
    function poiSelHas(id) {
        for (var i = 0; i < poiSel.ids.length; i++) if (poiSel.ids[i] === id) return true;
        return false;
    }
    // v124b：淡化要按点量自适应。558 个点一律压到 34% 会把整个城区糊成灰雾（实测截图确认），
    // 所以只有候选点很少（<= 60，如自建要素或单类）时才整体淡化，否则只给选中项加白环高亮。
    function poiSelPaint() {
        var ids = Object.keys(POI_MK);
        var on = poiSel.ids.length > 0;
        var dimAll = on && ids.length <= 60;
        ids.forEach(function (id) {
            var mk = POI_MK[id];
            var el = mk && mk.getElement ? mk.getElement() : null;
            if (!el) return;
            var sel = poiSelHas(id);
            el.style.opacity = (dimAll && !sel) ? '0.34' : '';
            el.style.filter = (dimAll && !sel) ? 'saturate(.55)' : '';
            if (sel) {
                el.classList.add('poi-sel');
                el.style.zIndex = '1300';
            } else {
                el.classList.remove('poi-sel');
                el.style.zIndex = '';
            }
        });
    }
    function clearPoiSel() {
        if (!poiSel.ids.length) return;
        poiSel.ids = [];
        poiSelPaint();
        updatePoiSelBar();
    }
    function poiToggle(id, key) {
        var i = -1;
        for (var j = 0; j < poiSel.ids.length; j++) if (poiSel.ids[j] === id) { i = j; break; }
        if (i >= 0) poiSel.ids.splice(i, 1); else poiSel.ids.push(id);
        // 自建要素与内置点共用底部一条选择条：进这边就清那边，避免两条叠在一起
        if (typeof cfSelIds !== 'undefined' && cfSelIds.length) {
            cfSelIds = [];
            if (typeof cfSelId !== 'undefined') cfSelId = null;
            if (typeof renderCustom === 'function') renderCustom();
            if (typeof updateCfSelBar === 'function') updateCfSelBar();
        }
        poiSelPaint();
        updatePoiSelBar();
    }
    function updatePoiSelBar() {
        var bar = document.getElementById('poi-selbar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'poi-selbar';
            bar.className = 'cf-selbar';
            bar.hidden = true;
            document.body.appendChild(bar);
        }
        if (!poiSel.ids.length) { bar.hidden = true; bar.innerHTML = ''; return; }
        var byKind = {}, n = 0;
        poiSel.ids.forEach(function (id) {
            var mk = POI_MK[id]; if (!mk) return;
            var k = mk.__pKey;
            var nm = (LAYER_CONFIG[k] && LAYER_CONFIG[k].name) || k;
            byKind[nm] = (byKind[nm] || 0) + 1; n++;
        });
        bar.hidden = false;
        bar.innerHTML = '<span class="cf-sel-n">已选 ' + n + ' 个点</span>' +
            '<span class="cf-sel-kinds">' + esc(Object.keys(byKind).map(function (k) { return k + ' ' + byKind[k]; }).join(' · ')) + '</span>' +
            '<button type="button" class="cf-sel-btn danger" data-poi-sel="del">删除选中</button>' +
            '<button type="button" class="cf-sel-btn" data-poi-sel="clear">取消</button>';
    }
    function openPwCard(htmlStr, ll) {
        if (pwPopup) { map.closePopup(pwPopup); pwPopup = null; }
        pwPopup = L.popup({ autoPan: true, maxWidth: 280, closeButton: true, className: 'pw-pop', offset: [0, -16] })
            .setLatLng(ll).setContent(htmlStr).openOn(map);
        return pwPopup;
    }
    function makePointMarker(key, feat) {
        var p = feat.properties;
        var coords = feat.geometry.coordinates;
        var icon = L.divIcon({
            className: 'poi-node-wrap',
            html: '<div class="poi-node poi-' + key + '">' + poiIconHtml(key) + '</div>',
            iconSize: [24, 26], iconAnchor: [12, 26]
        });
        var fid = String(poiFid(feat));
        var mk = L.marker(toMapCoord(coords), { icon: icon });
        mk.bindTooltip(esc(p.name), { direction: 'top', offset: [0, -24], className: 'poi-tip' });
        mk.__pKey = key;
        mk.__pFid = fid;
        mk.__pFeat = feat;
        POI_MK[fid] = mk;
        mk.on('click', function (e) {
            if (e.originalEvent) L.DomEvent.stop(e.originalEvent);
            if (APP_MODE === 'spatial' && window.__spatial && window.__spatial.onFeatureClick) {
                if (window.__spatial.onFeatureClick(feat, p.name || '')) return;
            }
            if (markMode || (measure && measure.mode) || cfEditing) return;
            var oe = e.originalEvent || {};
            var add = !!(oe.shiftKey || oe.ctrlKey || oe.metaKey);
            if (add || poiSel.ids.length) { poiToggle(fid, key); return; }
            openPwCard(pointPopupHtml(key, p, fid), mk.getLatLng());
            highlightSearchRow(p.name);
            try { if (window.__attrTable && window.__attrTable.focusUid) window.__attrTable.focusUid('b:' + key + ':' + fid); } catch (e) { }
        });
        return mk;
    }

    var vizOverlayState = { mode: 'cluster', target: 'all' }; // v137：专题可视化三态（plain/cluster/heat）与目标类型

    function makeCluster(key) {
        var cg = L.markerClusterGroup({
            maxClusterRadius: 60,
            // v115 P0-b：分块灌入，勾选图层时不再一次性冻结主线程
            chunkedLoading: true,
            chunkInterval: 200,
            chunkDelay: 30,
            showCoverageOnHover: false,
            zoomToBoundsOnClick: true,
            spiderfyOnMaxZoom: true,
            disableClusteringAtZoom: 18,
            iconCreateFunction: function (cluster) {
                var n = cluster.getChildCount();
                // v137 挑战 1：4 档分级符号（<10 / 10-29 / 30-79 / >=80），数量越多直径越大、层次越深
                var tier = n < 10 ? 1 : n < 30 ? 2 : n < 80 ? 3 : 4;
                var size = tier === 1 ? 30 : tier === 2 ? 38 : tier === 3 ? 46 : 54;
                var fs = tier === 1 ? 12 : tier === 2 ? 13 : tier === 3 ? 15 : 16;
                return L.divIcon({
                    html: '<div class="mc-bubble mc-' + key + ' mc-tier-' + tier + '" style="width:' + size + 'px;height:' + size + 'px;line-height:' + size + 'px;font-size:' + fs + 'px">' + n + '</div>',
                    className: 'mc-wrap',
                    iconSize: L.point(size, size)
                });
            }
        });
        // v137 超越优化：悬浮聚合气泡显示内部设施数量与类型构成预览
        cg.on('clustermouseover', function (ev) {
            if (document.body.classList.contains('labels-off')) return;
            var cl = ev.layer;
            var kids = cl.getAllChildMarkers();
            var counts = {};
            kids.forEach(function (m) {
                var kName = (m.__pKey && LAYER_CONFIG[m.__pKey]) ? LAYER_CONFIG[m.__pKey].name : (m.__cfKind || '设施');
                counts[kName] = (counts[kName] || 0) + 1;
            });
            var parts = Object.keys(counts).map(function (k) { return k + ' ' + counts[k]; });
            var txt = '聚合 ' + kids.length + ' 个设施（' + parts.join(' · ') + '）· 点击展开';
            cl.unbindTooltip();
            cl.bindTooltip(txt, { direction: 'top', offset: [0, -14], className: 'poi-tip' }).openTooltip();
        });
        cg.on('clustermouseout', function (ev) {
            if (ev.layer && ev.layer.closeTooltip) ev.layer.closeTooltip();
        });
        return cg;
    }
    function buildPointLayers(key, useCluster) {
        var feats = layerState[key].data;
        if (useCluster) {
            var cg = makeCluster(key);
            feats.forEach(function (f) { cg.addLayer(makePointMarker(key, f)); });
            return cg;
        }
        var g = L.layerGroup();
        // v115：关聚合时也用同一套形状标记，保证「开关聚合」前后符号不跳变
        feats.forEach(function (f) { g.addLayer(makePointMarker(key, f)); });
        return g;
    }

    function buildLinesLayer() {
        var g = L.layerGroup();
        // 同名替代：用户打点道路（如"武陵大道"）优先于内置同名线
        var userNames = {};
        customFeatures.forEach(function (f) { if (f.geometry.type === 'LineString') userNames[f.properties.name] = true; });
        layerState.road.data.forEach(function (f) {
            if (userNames[f.properties.name]) return;
            var coords = f.geometry.coordinates.map(function (c) { return toMapCoord(c); });
            if (coords.length < 2) return;
            // 双层线：极淡描边 + 琥珀主线（描边仅用于分离底色，不喧宾夺主）
            g.addLayer(L.polyline(coords, {
                color: '#ffffff', weight: 6.5, opacity: 0.22,
                lineJoin: 'round', lineCap: 'round'
            }));
            var line = L.polyline(coords, {
                color: LAYER_CONFIG.road.color, weight: 4.5, opacity: 0.95,
                lineJoin: 'round', lineCap: 'round'
            }).bindPopup(roadPopupHtml(f.properties), { autoPan: true, maxWidth: 280 });
            // 悬停高亮
            line.on('mouseover', function () { line.setStyle({ weight: 7.5, opacity: 1 }); });
            line.on('mouseout', function () { line.setStyle({ weight: 4.5, opacity: 0.95 }); });
            g.addLayer(line);
            // 路名标签（中点，玻璃质感）
            if (!f.properties.no_name) {
                var mid = coords[Math.floor(coords.length / 2)];
                var tag = L.tooltip({
                    permanent: true, direction: 'center', className: 'road-tag', opacity: 1
                }).setContent(f.properties.name).setLatLng(mid);
                g.addLayer(tag);
            }
        });
        // v114：用户自建要素不再挂在内置道路图层上，改由 customLayer 统一渲染（点/线/面）
        updateRoadLabelZoom();
        return g;
    }
    // 路名标签随缩放级别控制字号与显隐：缩小地图时标签变小/隐藏，避免互相遮盖
    function updateRoadLabelZoom() {
        var z = map.getZoom();
        var fs = z <= 12 ? 0 : z === 13 ? 10 : z === 14 ? 12 : z >= 17 ? 15 : 13;
        document.querySelectorAll('.leaflet-tooltip.road-tag').forEach(function (t) {
            if (fs <= 0) { t.style.display = 'none'; }
            else { t.style.display = ''; t.style.fontSize = fs + 'px'; }
        });
    }
    map.on('zoomend', updateRoadLabelZoom);

    function refreshLayer(key) {
        var vis = layerState[key].visible;
        if (key === 'road') {
            if (linesLayer) { map.removeLayer(linesLayer); linesLayer = null; }
            if (vis) { linesLayer = buildLinesLayer(); map.addLayer(linesLayer); }
            return;
        }
        if (pointsLayer.clusters[key]) { map.removeLayer(pointsLayer.clusters[key]); pointsLayer.clusters[key] = null; }
        if (pointsLayer.plains[key]) { map.removeLayer(pointsLayer.plains[key]); pointsLayer.plains[key] = null; }
        if (!vis) return;
        // v137：热力图模式下不叠加内置点（杜绝重复要素）；专题指定单一目标类型时仅显示该类
        if (vizOverlayState.mode === 'heat') return;
        if (vizOverlayState.target !== 'all' && vizOverlayState.target !== key) return;
        if (clusterEnabled) {
            pointsLayer.clusters[key] = buildPointLayers(key, true);
            map.addLayer(pointsLayer.clusters[key]);
        } else {
            pointsLayer.plains[key] = buildPointLayers(key, false);
            map.addLayer(pointsLayer.plains[key]);
        }
        // v124：重建 marker 后 DOM 是新的，多选淡化要重新刷一次
        if (poiSel.ids.length) poiSelPaint();
    }
    function refreshAllLayers() {
        GEO_KEYS.forEach(refreshLayer);
        updateCounts();
        try { if (window.__vizChart && window.__vizChart.onDataChange) window.__vizChart.onDataChange(); } catch (e) { }
    }

    // 聚合总开关
    document.getElementById('chk-cluster').addEventListener('change', function () {
        clusterEnabled = this.checked;
        if (vizOverlayState.mode !== 'heat') {
            vizOverlayState.mode = clusterEnabled ? 'cluster' : 'plain';
        }
        ['school', 'hospital', 'scenic'].forEach(refreshLayer);
        updateCounts();
        syncSetToggles();
        try { if (window.__vizChart && window.__vizChart.syncVizUi) window.__vizChart.syncVizUi(); } catch (e) { }
    });

    // ---------------- 5. 视野实时计数 ----------------
    function visibleCount(key) {
        if (!layerState[key].visible) return 0;
        var b = map.getBounds();
        if (key === 'road') {
            var n = 0;
            layerState[key].data.forEach(function (f) {
                var any = f.geometry.coordinates.some(function (c) { return b.contains(toMapCoord(c)); });
                if (any) n++;
            });
            // v114：自建要素中的「线」计入道路视野计数（v130：仅计当前可见要素）
            n += customFeatures.filter(function (f) {
                return cfRowVisible(f) && f.geometry.type === 'LineString' && cfCoordList(f).some(function (c) { return b.contains(toMapCoord(c)); });
            }).length;
            return n;
        }
        return layerState[key].data.filter(function (f) {
            var c = f.geometry.coordinates;
            return b.contains(toMapCoord(c));
        }).length;
    }
    function updateCounts() {
        GEO_KEYS.forEach(function (k) {
            var el = document.getElementById('cnt-' + k);
            if (el) el.textContent = visibleCount(k);
        });
    }
    map.on('moveend', updateCounts);
    map.on('zoomend', updateCounts);
    // v78：手机端信息密度分级——默认只显示聚合气泡；缩放 >= 13 浮现地名标签、>= 14 浮现道路标签
    // （内容按缩放压力分层浮现，CSS 控制 opacity，零性能负担、不碰数据层）
    map.on('zoomend', function () {
        var z = map.getZoom();
        document.body.classList.toggle('labels-13', z >= 13);
        document.body.classList.toggle('labels-14', z >= 14);
    });

    // ---------------- 6. 图层勾选 / 全选 / 隐藏 ----------------
    // 图例动态联动：勾选状态 ↔ 图例行增删（带过渡）
    function syncLegend() {
        GEO_KEYS.forEach(function (k) {
            var row = document.querySelector('.legend-row[data-layer="' + k + '"]');
            if (row) row.classList.toggle('off', !layerState[k].visible);
        });
    }
    function bindLayerCheck(k) {
        document.getElementById('chk-' + k).addEventListener('change', function () {
            layerState[k].visible = this.checked;
            refreshLayer(k);
            updateCounts();
            syncLegend();
            syncLayerActions();
            try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        });
    }
    GEO_KEYS.forEach(bindLayerCheck);

    // ---- v126：分组可见性统计与批量切换（内置组 / 我的图层组，组头三态 + 全局全选全隐）----
    function builtinAliveKeys() { return GEO_KEYS.filter(function (k) { return !goneLayers[k] && (layerState[k].data || []).length; }); }
    function builtinAllOn() { var ks = builtinAliveKeys(); return ks.length > 0 && ks.every(function (k) { return layerState[k].visible; }); }
    function builtinSomeOn() { return builtinAliveKeys().some(function (k) { return layerState[k].visible; }); }
    function cfAllPairKeys() { var m = {}; customFeatures.forEach(function (f) { m[cfPairKey(f)] = true; }); return Object.keys(m); }
    function cfAllOn() { var ks = cfAllPairKeys(); return ks.length > 0 && ks.every(function (k) { return cfPairOn[k] !== false; }); }
    function cfSomeOn() { return cfAllPairKeys().some(function (k) { return cfPairOn[k] !== false; }); }
    function setBuiltinVisible(on) {
        builtinAliveKeys().forEach(function (k) {
            layerState[k].visible = on;
            var chk = document.getElementById('chk-' + k); if (chk) chk.checked = on;
        });
        refreshAllLayers(); syncLegend();
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
    }
    function setCfVisible(on) {
        cfAllPairKeys().forEach(function (k) { cfPairOn[k] = on; });
        renderCustom(); syncCfCats();
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
    }
    // 刷新组头三态（全勾 / 横线半选 / 全不选）与全局按钮禁用态；无存在层时禁用
    function syncLayerActions() {
        var bAll = builtinAllOn(), bSome = builtinSomeOn();
        var cAll = cfAllOn(), cSome = cfSomeOn();
        var builtinHead = document.getElementById('chk-builtin-all');
        if (builtinHead) {
            var alive = builtinAliveKeys().length;
            builtinHead.disabled = !alive;
            builtinHead.checked = bAll;
            builtinHead.indeterminate = !bAll && bSome;
        }
        var cfHead = document.getElementById('chk-cf-all');
        if (cfHead) {
            cfHead.disabled = !customFeatures.length;
            cfHead.checked = cAll;
            cfHead.indeterminate = !cAll && cSome;
        }
        var allBtn = document.getElementById('btn-all'), noneBtn = document.getElementById('btn-none');
        var totalAlive = builtinAliveKeys().length + cfAllPairKeys().length;
        if (allBtn) allBtn.disabled = !totalAlive || (bAll && cAll);
        if (noneBtn) noneBtn.disabled = !totalAlive || (!bSome && !cSome);
    }
    var builtinHeadCb = document.getElementById('chk-builtin-all');
    if (builtinHeadCb) builtinHeadCb.addEventListener('change', function () {
        setBuiltinVisible(this.checked); syncLayerActions();
    });
    document.getElementById('btn-all').addEventListener('click', function () {
        setBuiltinVisible(true);
        setCfVisible(true);
        syncSetToggles(); syncLayerActions();
    });
    document.getElementById('btn-none').addEventListener('click', function () {
        setBuiltinVisible(false);
        setCfVisible(false);
        syncLayerActions();
    });

    // ---------------- 7. 搜索与类型筛选 ----------------
    var searchIdx = [];
    function buildSearchIndex() {
        searchIdx = [];
        GEO_KEYS.forEach(function (k) {
            layerState[k].data.forEach(function (f) {
                searchIdx.push({ key: k, name: f.properties.name || '', feat: f });
            });
        });
        // v114：自建要素一并进索引，删除后重建索引即不再出现（杜绝"删了还能搜到"）
        customFeatures.forEach(function (f) {
            searchIdx.push({ key: 'custom', name: f.properties.name || '', cf: f, kind: f.properties.kind });
        });
    }
    function refreshSearch() {
        buildSearchIndex();
        if ((searchInput.value || '').trim()) runSearch();
    }
    var searchResultEl = document.getElementById('search-result');
    var searchInput = document.getElementById('search-input');
    var searchType = document.getElementById('search-type');
    function runSearch() {
        var q = (searchInput.value || '').trim();
        var type = searchType.value;
        var hits = searchIdx.filter(function (it) {
            if (type) {
                if (it.key === 'custom') { if (it.kind !== type) return false; }
                else if (it.key !== type) return false;
            }
            return it.name.toLowerCase().indexOf(q.toLowerCase()) >= 0;
        }).slice(0, 30);
        if (!q) { searchResultEl.innerHTML = ''; searchResultEl.hidden = true; return; }
        if (!hits.length) {
            searchResultEl.innerHTML = '<div class="sr-none">未找到匹配地点</div>';
            searchResultEl.hidden = false;
            return;
        }
        searchResultEl.innerHTML = hits.map(function (it, i) {
            var conf = it.key === 'custom'
                ? { color: cfColor(it.kind), name: '我的' + it.kind }
                : LAYER_CONFIG[it.key];
            return '<div class="sr-item" data-i="' + i + '"><span class="sr-name">' + esc(it.name) + '</span><span class="sr-type" style="color:' + conf.color + '">' + conf.name + '</span></div>';
        }).join('');
        searchResultEl.hidden = false;
        Array.prototype.forEach.call(searchResultEl.querySelectorAll('.sr-item'), function (el) {
            el.addEventListener('click', function () {
                var it = hits[+el.getAttribute('data-i')];
                if (!it) return;
                if (it.key === 'custom') {
                    showCfKind(it.kind, true);
                    selectCf(it.cf.id, true);
                    closeDrawer();
                    return;
                }
                if (!layerState[it.key].visible) {
                    document.getElementById('chk-' + it.key).checked = true;
                    layerState[it.key].visible = true;
                    refreshLayer(it.key);
                }
                locateFeature(it.key, it.feat);
                closeDrawer();
            });
            // v125 B1：列表行悬停 → 地图上对应点临时放大描边（仅内置点；自建点走 cf 层，不在此列）
            el.addEventListener('mouseenter', function () {
                var it = hits[+el.getAttribute('data-i')];
                if (!it || it.key === 'custom') return;
                var mk = POI_MK[poiFid(it.feat)];
                var dom = mk && mk.getElement ? mk.getElement() : null;
                if (dom) dom.classList.add('sr-hover');
            });
            el.addEventListener('mouseleave', function () {
                var it = hits[+el.getAttribute('data-i')];
                if (!it || it.key === 'custom') return;
                var mk = POI_MK[poiFid(it.feat)];
                var dom = mk && mk.getElement ? mk.getElement() : null;
                if (dom) dom.classList.remove('sr-hover');
            });
        });
    }
    // v125 B1：地图点被点开时，若搜索结果列表可见且含同名项，滚动定位并短暂高亮（地图→列表反向联动）
    function highlightSearchRow(name) {
        if (!searchResultEl || searchResultEl.hidden || !name) return;
        var rows = Array.prototype.slice.call(searchResultEl.querySelectorAll('.sr-item'));
        var hit = null;
        rows.forEach(function (r) {
            var nm = r.querySelector('.sr-name');
            if (!hit && nm && nm.textContent === name) hit = r;
        });
        if (!hit) return;
        rows.forEach(function (r) { r.classList.remove('sr-active'); });
        hit.classList.add('sr-active');
        hit.scrollIntoView({ block: 'nearest' });
    }
    searchInput.addEventListener('input', runSearch);
    searchType.addEventListener('change', runSearch);

    function locateFeature(key, feat) {
        var coords = feat.geometry.coordinates;
        if (key === 'road') {
            var rPts = (Array.isArray(coords) ? coords : []).map(toMapCoord);
            if (rPts.length) {
                map.fitBounds(L.latLngBounds(rPts).pad(0.15), { maxZoom: 16 });
                var mid = rPts[Math.floor(rPts.length / 2)];
                openPwCard(roadPopupHtml(feat.properties), L.latLng(mid[0], mid[1]));
                highlightSearchRow(feat.properties && feat.properties.name);
            }
            return;
        }
        var ll = toMapCoord(coords);
        map.setView(ll, Math.max(map.getZoom(), 15));
        var target = POI_MK[String(poiFid(feat))] || null;
        var container = (clusterEnabled ? pointsLayer.clusters[key] : pointsLayer.plains[key]);
        if (!target && container) {
            container.eachLayer(function (ly) {
                if (!target && ly.getLatLng && ly.getLatLng().lat === ll[0] && ly.getLatLng().lng === ll[1]) target = ly;
            });
        }
        openTargetPopup(container, target);
    }
    // v125 B1：聚合态下子点被气泡包住、不在地图上，直接 openPopup 无效；
    // 先用 zoomToShowLayer 散开/放大到该点，回调里再通过 openPwCard 打开详情卡（v130 修复 v124 撤掉 bindPopup 后搜索不弹卡）
    function openTargetPopup(container, target) {
        if (!target) return;
        function showCard() {
            if (target.__pKey && target.__pFeat) {
                openPwCard(pointPopupHtml(target.__pKey, target.__pFeat.properties, target.__pFid), target.getLatLng());
                highlightSearchRow(target.__pFeat.properties && target.__pFeat.properties.name);
            } else if (target.openPopup) {
                target.openPopup();
            }
        }
        if (container && typeof container.zoomToShowLayer === 'function') {
            container.zoomToShowLayer(target, showCard);
        } else {
            showCard();
        }
    }

    // ---------------- 8. 测距 / 测面 ----------------
    var measure = { mode: null, pts: [], line: null, poly: null, dots: [], segs: [], total: 0 };
    function hideMeasureCard() {
        clearTimeout(showMeasure._t);
        var mr = document.getElementById('measure-result');
        if (mr) mr.hidden = true;
    }
    function clearMeasure() {
        measure.pts = []; measure.total = 0;
        (measure.dots || []).forEach(function (m) { map.removeLayer(m); });
        (measure.segs || []).forEach(function (l) { map.removeLayer(l); });
        if (measure.line) map.removeLayer(measure.line);
        if (measure.poly) map.removeLayer(measure.poly);
        measure.dots = []; measure.segs = []; measure.line = null; measure.poly = null;
        document.getElementById('btn-distance').classList.remove('active');
        document.getElementById('btn-area').classList.remove('active');
        measure.mode = null;
        hideMeasureCard();
        if (window._recordsClearEcho) window._recordsClearEcho(); // v86：清除测量同时清掉记录回显
    }
    // v75：UI 命中守卫——Leaflet 地图点击监听收到事件时，若来源是任何玻璃面板/卡片/弹窗，
    // 一律忽略（彻底杜绝卡片点击"刺透"到地图触发打点/测量/选点，不依赖冒泡拦截顺序）
    function uiHit(ev) {
        var t = ev && ev.originalEvent && ev.originalEvent.target;
        if (!t || !t.closest) return false;
        return !!t.closest('.settings-panel, .basemap-panel, .mark-panel, .legend-panel, .measure-result, .records-panel, .export-panel, .spatial-panel, .attr-panel, .cl-card, .map-toast, .toolbar, .zoom-ctrl, .leaflet-popup');
    }
    map.on('click', function (e) {
        if (uiHit(e)) return; // v75：卡片/面板内点击不触发测量
        if (!measure.mode) {
            // v81：非测量模式下点击地图任意处 → 隐藏测量结果卡（看完即走；打点面板打开时不打扰）
            var mp = document.getElementById('mark-panel');
            if (!(mp && !mp.hidden)) { try { hideMeasureCard(); } catch (err) { } }
            return;
        }
        // 双击结束时的第二次 click（detail>1）不添加测量点，避免距离/面积多算
        if (e.originalEvent && e.originalEvent.detail > 1) return;
        var ll = [e.latlng.lat, e.latlng.lng];
        measure.pts.push(ll);
        var dot = L.circleMarker(ll, { radius: 4, color: '#2563eb', weight: 1.5, fillColor: '#2563eb', fillOpacity: 0.9 });
        measure.dots.push(dot); map.addLayer(dot);
        if (measure.mode === 'dist') {
            if (measure.pts.length >= 2) {
                var n = measure.pts.length;
                var seg = L.polyline([measure.pts[n - 2], measure.pts[n - 1]], { color: '#2563eb', weight: 2.5, dashArray: '6 6' });
                measure.segs.push(seg); map.addLayer(seg);
                measure.total += havMeters(measure.pts[n - 2][0], measure.pts[n - 2][1], measure.pts[n - 1][0], measure.pts[n - 1][1]);
            }
            showMeasure('距离：' + fmtDist(measure.total) + '（双击结束）', false);
        } else {
            if (measure.pts.length >= 2) {
                if (measure.line) map.removeLayer(measure.line);
                measure.line = L.polyline(measure.pts, { color: '#059669', weight: 2.5, dashArray: '6 6' });
                map.addLayer(measure.line);
            }
            showMeasure('已添加 ' + measure.pts.length + ' 个顶点（双击闭合求面积）', false);
        }
    });
    map.on('dblclick', function (e) {
        if (uiHit(e)) return; // v86：双击任何玻璃面板/卡片不再触发地图测量结束/多边形闭合（防穿透），地图本体双击缩放保留
        if (!measure.mode) return;
        e.originalEvent.preventDefault();
        if (measure.mode === 'dist') {
            showMeasure('总距离：' + fmtDist(measure.total));
            if (window._recordsAdd) window._recordsAdd('dist', '总距离', fmtDist(measure.total), measure.pts.slice());
        } else if (measure.pts.length >= 3) {
            if (measure.line) map.removeLayer(measure.line);
            measure.poly = L.polygon(measure.pts, { color: '#059669', weight: 2, fillColor: '#059669', fillOpacity: 0.15 });
            map.addLayer(measure.poly);
            var area = polygonAreaM2(measure.pts);
            showMeasure('面积：' + fmtArea(area));
            if (window._recordsAdd) window._recordsAdd('area', '面积', fmtArea(area), measure.pts.slice());
        }
        measure.mode = null;
        document.getElementById('btn-distance').classList.remove('active');
        document.getElementById('btn-area').classList.remove('active');
        APP_MODE = (typeof cfSelId !== 'undefined' && cfSelId != null) ? 'select' : 'idle';
    });
    function polygonAreaM2(pts) {
        var R = 6371000, n = pts.length, area = 0;
        for (var i = 0; i < n; i++) {
            var p1 = pts[i], p2 = pts[(i + 1) % n];
            var lng1 = p1[1] * Math.PI / 180, lng2 = p2[1] * Math.PI / 180;
            var lat1 = p1[0] * Math.PI / 180, lat2 = p2[0] * Math.PI / 180;
            area += (lng2 - lng1) * (2 + Math.sin(lat1) + Math.sin(lat2));
        }
        return Math.abs(area * R * R / 2);
    }
    // v105：测量单位自动转换（课程第10节验收要求）——距离 ≥1000m 切 km、面积 ≥1e6 m² 切 km²，保留两位小数
    function fmtDist(m) { return m >= 1000 ? (m / 1000).toFixed(2) + ' km' : m.toFixed(2) + ' m'; }
    function fmtArea(m2) { return m2 >= 1000000 ? (m2 / 1000000).toFixed(2) + ' km²' : m2.toFixed(2) + ' m²'; }
    document.getElementById('btn-distance').addEventListener('click', function () {
        if (measure.mode) { clearMeasure(); APP_MODE = (cfSelId != null ? 'select' : 'idle'); return; }
        setAppMode('measure');
        clearMeasure();
        measure.mode = 'dist';
        this.classList.add('active');
        // v76：激活测量工具即显示测量卡片（操作提示），默认不显示；清除/退出自动隐藏
        showMeasure('单击地图添加测量点，双击结束并显示总距离', false);
    });
    document.getElementById('btn-area').addEventListener('click', function () {
        if (measure.mode) { clearMeasure(); APP_MODE = (cfSelId != null ? 'select' : 'idle'); return; }
        setAppMode('measure');
        clearMeasure();
        measure.mode = 'area';
        this.classList.add('active');
        // v76：激活测量工具即显示测量卡片（操作提示），默认不显示；清除/退出自动隐藏
        showMeasure('单击地图添加顶点，双击闭合计算面积', false);
    });
    document.getElementById('btn-clear').addEventListener('click', function () {
        clearMeasure();
        APP_MODE = (cfSelId != null ? 'select' : 'idle');
    });
    // 「完成测量」按钮（手机端无法双击结束，必须有明确结束入口）
    var measureDoneBtn = document.getElementById('measure-done');
    if (measureDoneBtn) measureDoneBtn.addEventListener('click', function () {
        if (measure.mode === 'dist') {
            showMeasure('总距离：' + fmtDist(measure.total));
            if (window._recordsAdd) window._recordsAdd('dist', '总距离', fmtDist(measure.total), measure.pts.slice());
        } else if (measure.mode === 'area' && measure.pts.length >= 3) {
            if (measure.line) map.removeLayer(measure.line);
            measure.poly = L.polygon(measure.pts, { color: '#059669', weight: 2, fillColor: '#059669', fillOpacity: 0.15 });
            map.addLayer(measure.poly);
            var area = polygonAreaM2(measure.pts);
            showMeasure('面积：' + fmtArea(area));
            if (window._recordsAdd) window._recordsAdd('area', '面积', fmtArea(area), measure.pts.slice());
        }
        measure.mode = null;
        document.getElementById('btn-distance').classList.remove('active');
        document.getElementById('btn-area').classList.remove('active');
        measureDoneBtn.hidden = true;
        APP_MODE = (typeof cfSelId !== 'undefined' && cfSelId != null) ? 'select' : 'idle';
    });
    // v83：「×」关闭按钮已彻底移除——测量结果卡靠点地图任意处 / 清除测量 / 退出测量模式自动隐藏

    // ---------------- 8.7 测量历史记录（导出 / 导入 / 点击回显点线面）v86 ----------------
    (function initRecords() {
        var records = [];
        try { records = JSON.parse(localStorage.getItem('cd_records_v1') || '[]'); } catch (e) { records = []; }
        var echoId = null, echoLayers = [];
        function fmtNow() {
            try { return new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-'); } catch (e) { return ''; }
        }
        function saveRec() { try { localStorage.setItem('cd_records_v1', JSON.stringify(records)); } catch (e) { } }
        // 记录坐标统一存 WGS-84 标准（跨底图不偏移）；回显时按当前底图坐标系转回
        function stdPt(ll) { return gcjMode ? gcj2wgs(ll) : ll.slice(); }
        function wgsToDisp(ll) { return gcjMode ? wgs2gcj(ll) : ll.slice(); }
        function addRecord(type, label, value, pts) {
            records.push({ id: Date.now() + Math.floor(Math.random() * 999), type: type, label: label, value: String(value), pts: pts.map(stdPt), time: fmtNow() });
            saveRec(); renderRec();
        }
        function clearRecordEcho() {
            echoLayers.forEach(function (l) { try { map.removeLayer(l); } catch (e) { } });
            echoLayers = []; echoId = null;
            document.querySelectorAll('.rp-item.echo').forEach(function (el) { el.classList.remove('echo'); });
        }
        function renderRec() {
            var list = document.getElementById('records-list');
            var empty = document.getElementById('records-empty');
            if (!list) return;
            list.innerHTML = '';
            if (!records.length) { if (empty) empty.hidden = false; return; }
            if (empty) empty.hidden = true;
            records.forEach(function (r) {
                var item = document.createElement('div');
                item.className = 'rp-item' + (r.id === echoId ? ' echo' : '');
                item.innerHTML =
                    '<span class="rp-type ' + (r.type === 'area' ? 'area' : 'dist') + '">' + (r.type === 'area' ? '面' : '距') + '</span>' +
                    '<span class="rp-val">' + esc(r.label) + '：' + esc(r.value) + '</span>' +
                    '<span class="rp-time">' + esc(r.time || '') + '</span>' +
                    '<button class="rp-del" data-id="' + r.id + '" title="删除该记录">×</button>';
                item.addEventListener('click', function (ev) {
                    if (ev.target.classList.contains('rp-del')) return;
                    echoRecord(r.id);
                });
                list.appendChild(item);
            });
            list.querySelectorAll('.rp-del').forEach(function (b) {
                b.addEventListener('click', function (ev) {
                    ev.stopPropagation();
                    var id = Number(b.getAttribute('data-id'));
                    records = records.filter(function (x) { return x.id !== id; });
                    if (echoId === id) clearRecordEcho();
                    saveRec(); renderRec();
                });
            });
        }
        function echoRecord(id) {
            var r = null;
            records.forEach(function (x) { if (x.id === id) r = x; });
            if (!r || !r.pts || !r.pts.length) return;
            clearRecordEcho(); echoId = id;
            var disp = r.pts.map(wgsToDisp);
            var col = r.type === 'area' ? '#059669' : '#2563eb';
            r.pts.forEach(function (ll) {
                var dot = L.circleMarker(wgsToDisp(ll), { radius: 4, color: col, weight: 1.5, fillColor: col, fillOpacity: .9 });
                echoLayers.push(dot); map.addLayer(dot);
            });
            if (r.type === 'area' && disp.length >= 3) {
                var poly = L.polygon(disp, { color: col, weight: 2, fillColor: col, fillOpacity: .12 });
                echoLayers.push(poly); map.addLayer(poly);
            } else if (disp.length >= 2) {
                var line = L.polyline(disp, { color: col, weight: 2.5, dashArray: '6 6' });
                echoLayers.push(line); map.addLayer(line);
            }
            try { map.fitBounds(L.latLngBounds(disp).pad(0.2)); } catch (e) { }
            showMeasure(r.label + '：' + r.value, true);
            renderRec();
        }
        function exportRec() {
            if (!records.length) { toast('暂无测量记录可导出', true); return; }
            var payload = { app: 'changde-webgis', version: 86, exportedAt: new Date().toISOString(), records: records };
            var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url; a.download = '常德WebGIS测量记录_' + Date.now() + '.json';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
            toast('已导出 ' + records.length + ' 条测量记录');
        }
        function importRec(file) {
            var reader = new FileReader();
            reader.onload = function () {
                try {
                    var data = JSON.parse(reader.result);
                    var arr = Array.isArray(data) ? data : (data.records || []);
                    var added = 0;
                    arr.forEach(function (x) {
                        if (x && x.pts && Array.isArray(x.pts) && x.pts.length >= 2 && (x.type === 'dist' || x.type === 'area')) {
                            records.push({ id: Date.now() + added++, type: x.type, label: x.label || (x.type === 'area' ? '面积' : '总距离'), value: String(x.value || ''), pts: x.pts, time: x.time || fmtNow() });
                        }
                    });
                    if (added) { saveRec(); renderRec(); toast('导入 ' + added + ' 条测量记录'); }
                    else toast('文件中没有有效测量记录', true);
                } catch (e) { toast('导入文件解析失败，请选择有效的 JSON 文件', true); }
            };
            reader.readAsText(file, 'utf-8');
        }
        var panel = document.getElementById('records-panel');
        var btnRec = document.getElementById('btn-records');
        if (btnRec && panel) {
            btnRec.addEventListener('click', function () {
                var willOpen = panel.hidden;
                if (willOpen && typeof closeFloatingPanels === 'function') closeFloatingPanels('records-panel');
                panel.hidden = !willOpen;
                if (!panel.hidden) { renderRec(); if (typeof toggleSettingsBackdrop === 'function') toggleSettingsBackdrop(true); }
                else { clearRecordEcho(); if (typeof toggleSettingsBackdrop === 'function') toggleSettingsBackdrop(false); }
            });
            var closeBtn = document.getElementById('records-close');
            if (closeBtn) closeBtn.addEventListener('click', function () { panel.hidden = true; clearRecordEcho(); if (typeof toggleSettingsBackdrop === 'function') toggleSettingsBackdrop(false); });
            var expBtn = document.getElementById('records-export');
            if (expBtn) expBtn.addEventListener('click', exportRec);
            var impBtn = document.getElementById('records-import');
            var fileInput = document.getElementById('records-file');
            if (impBtn && fileInput) impBtn.addEventListener('click', function () { fileInput.click(); });
            if (fileInput) fileInput.addEventListener('change', function () {
                if (fileInput.files && fileInput.files[0]) importRec(fileInput.files[0]);
                fileInput.value = '';
            });
            var clrBtn = document.getElementById('records-clear');
            if (clrBtn) clrBtn.addEventListener('click', function () {
                if (!records.length) return;
                records = []; clearRecordEcho(); saveRec(); renderRec();
                toast('已清空全部测量记录');
            });
        }
        window._recordsAdd = addRecord;
        window._recordsClearEcho = clearRecordEcho;
    })();

    // ---------------- 8.5 手动底图切换 ----------------
    var btnBasemap = document.getElementById('btn-basemap');
    var basemapPanel = document.getElementById('basemap-panel');
    function paintBasemapSel() {
        basemapPanel.querySelectorAll('.bm-item').forEach(function (it) {
            it.classList.toggle('sel', parseInt(it.getAttribute('data-idx')) === tileIdx);
        });
    }
    if (btnBasemap && basemapPanel) {
        btnBasemap.addEventListener('click', function () {
            var willOpen = !basemapPanel.classList.contains('open');
            if (willOpen && typeof closeFloatingPanels === 'function') closeFloatingPanels('basemap-panel');
            basemapPanel.classList.toggle('open', willOpen);
            if (willOpen) {
                paintBasemapSel();
                if (typeof toggleSettingsBackdrop === 'function') toggleSettingsBackdrop(true);
            } else if (typeof toggleSettingsBackdrop === 'function') {
                toggleSettingsBackdrop(false);
            }
        });
        document.getElementById('basemap-close').addEventListener('click', function () {
            basemapPanel.classList.remove('open');
            if (typeof toggleSettingsBackdrop === 'function') toggleSettingsBackdrop(false);
            try { hideMeasureCard(); } catch (e) { }
        });
        basemapPanel.querySelectorAll('.bm-item').forEach(function (it) {
            it.addEventListener('click', function () {
                var idx = parseInt(it.getAttribute('data-idx'));
                if (idx === tileIdx) { basemapPanel.classList.remove('open'); return; }
                activateTile(idx, true);
                basemapLocked = true;
                paintBasemapSel();
                try { localStorage.setItem('cd_basemap', idx); } catch (e) { }
                toast('已切换为「' + TILE_CHAIN[idx].name + '」底图（已锁定，不再自动跳变）');
                basemapPanel.classList.remove('open');
            });
        });
        try {
            var savedBm = parseInt(localStorage.getItem('cd_basemap'));
            if (!isNaN(savedBm) && savedBm > 0 && savedBm < TILE_CHAIN.length) {
                activateTile(savedBm, true);
                basemapLocked = true;
            }
        } catch (e) { }
    }

    // ---------------- 8.6 道路打点工具 ----------------
    var markMode = false, markStreet = '', markPts = [], markLayer = null, markLine = null, markEditingId = null;
    var markDrawType = 'LineString', markKind = '道路';
    var btnMark = document.getElementById('btn-mark');
    var markPanel = document.getElementById('mark-panel');

    // v114：把「道路打点」面板升级为「自建要素」面板（点 / 线 / 面 + 业务类型 + 备注）
    (function injectDrawUI() {
        if (!markPanel || document.getElementById('mark-seg')) return;
        var title = markPanel.querySelector('.settings-title');
        if (title) title.innerHTML = '自建要素<span class="settings-close" id="mark-close" title="关闭">×</span>';
        var seg = document.createElement('div');
        seg.className = 'cf-seg';
        seg.id = 'mark-seg';
        seg.innerHTML = '<button type="button" data-t="Point">点</button><button type="button" data-t="LineString" class="on">线</button><button type="button" data-t="Polygon">面</button>';
        var firstRow = markPanel.querySelector('.set-row');
        // v114w：给「点/线/面」加标题，避免和列表上方的「编辑权限」三个同名 chip 混成一团
        var segCap = document.createElement('div');
        segCap.className = 'cf-seg-cap';
        segCap.textContent = '绘制类型';
        if (firstRow) {
            markPanel.insertBefore(segCap, firstRow);
            markPanel.insertBefore(seg, firstRow);
        } else {
            markPanel.appendChild(segCap);
            markPanel.appendChild(seg);
        }
        var kindRow = document.createElement('div');
        kindRow.className = 'set-row';
        kindRow.innerHTML = '<span class="set-name" style="width:60px">业务类型</span><select id="mark-kind">' +
            CF_KINDS.map(function (k) { return '<option value="' + k + '">' + k + '</option>'; }).join('') + '</select>';
        var startBtn = document.getElementById('mark-start');
        if (startBtn) markPanel.insertBefore(kindRow, startBtn); else markPanel.appendChild(kindRow);
        var remark = document.createElement('textarea');
        remark.id = 'mark-remark';
        remark.className = 'mark-export';
        remark.style.height = '54px';
        remark.placeholder = '备注（选填，如：临时站点 / 边界待核）';
        var status = document.getElementById('mark-status');
        if (status) markPanel.insertBefore(remark, status); else markPanel.appendChild(remark);
        var secTitle = markPanel.querySelector('.mark-sec-title');
        if (secTitle) secTitle.innerHTML = '我的自建要素（<span id="mark-sec-n">0</span>）';
        var secNote = markPanel.querySelector('.mark-sec-note');
        if (secNote) secNote.textContent = '点 / 线 / 面统一入库；点击地图上的要素可选中，再进行改形状、整体移动或删除';
        seg.addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('button[data-t]') : null;
            if (!b) return;
            markDrawType = b.getAttribute('data-t');
            Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
            markPts = [];
            if (markMode) paintMarkDots();
            updateMarkHint();
        });
        var kindSel = document.getElementById('mark-kind');
        if (kindSel) {
            kindSel.value = markKind;
            kindSel.addEventListener('change', function () { markKind = kindSel.value; if (markMode) paintMarkDots(); });
        }
        updateMarkHint();
    })();

    // ---------------- 8.6.1 编辑权限（v114 P2 挑战 2）----------------
    // 只锁几何操作（改形状 / 整体移动 / 删除）；属性仍可改，避免「关掉编辑＝连备注都存不了」。
    // 总开关「整体」+ 点 / 线 / 面 三档独立开关，状态存 cd_edit_geom（不改动既有红线键）。
    var EDIT_MOD = { all: true, Point: true, LineString: true, Polygon: true };
    var EDIT_MOD_KEY = 'cd_edit_geom';
    (function loadEditMod() {
        try {
            var s = JSON.parse(localStorage.getItem(EDIT_MOD_KEY) || 'null');
            if (s && typeof s === 'object') {
                ['all', 'Point', 'LineString', 'Polygon'].forEach(function (k) {
                    if (typeof s[k] === 'boolean') EDIT_MOD[k] = s[k];
                });
            }
        } catch (e) { }
    })();
    function saveEditMod() {
        try { localStorage.setItem(EDIT_MOD_KEY, JSON.stringify(EDIT_MOD)); } catch (e) { }
    }
    function editAllowed(t) {
        var ty = (t && t.geometry) ? t.geometry.type : t;
        return !!EDIT_MOD.all && !!EDIT_MOD[ty];
    }
    function editOffTip(ty) {
        if (!EDIT_MOD.all) return '（编辑已整体关闭，在「编辑权限」里打开）';
        return '（' + (ty === 'Point' ? '点' : ty === 'LineString' ? '线' : '面') + '要素编辑已关闭，在「编辑权限」里打开）';
    }
    window.__editAllowed = editAllowed;
    window.__editOffTip = editOffTip;
    window.__applyEditMod = applyEditMod;
    window.__syncCardEditBtns = syncCardEditBtns;
    (function injectEditModUI() {
        var sec = document.getElementById('mark-sec');
        if (!sec || document.getElementById('cf-editmod')) return;
        var box = document.createElement('div');
        box.className = 'cf-editmod';
        box.id = 'cf-editmod';
        box.innerHTML =
            '<span class="cf-em-label">编辑权限</span>' +
            '<button type="button" class="cf-em-chip" id="cf-em-all" title="总开关：关闭后只能查看与改属性，改形状 / 整体移动 / 删除全部上锁">整体</button>' +
            '<button type="button" class="cf-em-chip" data-t="Point" title="是否允许编辑「点」要素">点</button>' +
            '<button type="button" class="cf-em-chip" data-t="LineString" title="是否允许编辑「线」要素">线</button>' +
            '<button type="button" class="cf-em-chip" data-t="Polygon" title="是否允许编辑「面」要素">面</button>';
        sec.appendChild(box);
        box.addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('button') : null;
            if (!b || b.disabled) return;
            if (b.id === 'cf-em-all') {
                EDIT_MOD.all = !EDIT_MOD.all;
                toast(EDIT_MOD.all ? '编辑已开启：可改形状 / 整体移动 / 删除' : '编辑已关闭：几何操作全部上锁，仍可查看与改属性');
            } else {
                var t = b.getAttribute('data-t');
                EDIT_MOD[t] = !EDIT_MOD[t];
                toast((EDIT_MOD[t] ? '已开放编辑：' : '已锁定编辑：') + (t === 'Point' ? '点' : t === 'LineString' ? '线' : '面') + '要素');
            }
            saveEditMod();
            applyEditMod();
        });
        applyEditMod();
    })();
    function applyEditMod() {
        var box = document.getElementById('cf-editmod');
        if (box) {
            var allBtn = document.getElementById('cf-em-all');
            if (allBtn) allBtn.classList.toggle('on', !!EDIT_MOD.all);
            Array.prototype.forEach.call(box.querySelectorAll('.cf-em-chip[data-t]'), function (b) {
                var t = b.getAttribute('data-t');
                b.classList.toggle('on', !!EDIT_MOD[t] && !!EDIT_MOD.all);
                b.classList.toggle('is-locked', !EDIT_MOD.all);
                b.disabled = !EDIT_MOD.all;
            });
        }
        try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
        if (cfSelId !== null) {
            var f = cfById(cfSelId);
            var card = document.getElementById('cf-card');
            if (f && card && card.classList.contains('open')) syncCardEditBtns(f);
        }
    }
    function syncCardEditBtns(f) {
        var ok = editAllowed(f);
        ['cf-shape', 'cf-move', 'cf-del'].forEach(function (id) {
            var b = document.getElementById(id);
            if (!b) return;
            b.disabled = !ok;
            b.classList.toggle('is-off', !ok);
            var base = id === 'cf-shape' ? '改形状（拖顶点改轮廓）' : id === 'cf-move' ? '整体移动（拖动整个要素）' : '删除该要素';
            b.title = ok ? base : base + editOffTip(f.geometry.type);
        });
    }

    function updateMarkHint() {
        var st = document.getElementById('mark-status');
        var ph = document.getElementById('mark-name');
        if (ph) ph.placeholder = markDrawType === 'Point' ? '如：柳叶湖公交站' : markDrawType === 'LineString' ? '如：武陵大道' : '如：滨湖公园';
        if (!st || markMode) return;
        var label = markDrawType === 'Point' ? '单击地图放置一个点，再点「完成」入库'
            : markDrawType === 'LineString' ? '沿线连续单击添加节点（≥2 点可完成）'
                : '沿边界连续单击添加顶点（≥3 点自动闭合成面）';
        st.textContent = '选类型 → 输入名称 → 点「开始打点」→ ' + label;
    }
    function exitMark() {
        markMode = false;
        markEditingId = null;
        if (btnMark) btnMark.classList.remove('active');
        if (markLayer) { map.removeLayer(markLayer); markLayer = null; }
        if (markLine) { map.removeLayer(markLine); markLine = null; }
        markPts = [];
    }
    // 载入已有道路为可编辑草稿（节点可拖动，完成后更新原记录）
    function loadUserRoadForEdit(f) {
        if (!f) return;
        if (!editAllowed(f)) { toast('编辑已锁定：' + editOffTip(f.geometry.type).replace(/[（）]/g, ''), true); return; }
        if (measure.mode) clearMeasure();
        clearCfSel();
        markEditingId = f.id;
        markDrawType = f.geometry.type;
        markStreet = f.properties.name || '';
        markKind = f.properties.kind || '道路';
        markPts = cfCoordList(f).map(function (c) { return toMapCoord(c); });
        markMode = true;
        btnMark.classList.add('active');
        var seg = document.getElementById('mark-seg');
        if (seg) Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x.getAttribute('data-t') === markDrawType); });
        var kindSel = document.getElementById('mark-kind');
        if (kindSel) kindSel.value = markKind;
        var remarkEl = document.getElementById('mark-remark');
        if (remarkEl) remarkEl.value = f.properties.remark || '';
        document.getElementById('mark-name').value = markStreet;
        document.getElementById('mark-ops').hidden = false;
        document.getElementById('mark-export').value = '';
        document.getElementById('mark-copy').hidden = true;
        markPanel.classList.add('open');
        paintMarkDots();
        toast('已载入「' + markStreet + '」进入编辑模式：拖动节点微调，完成后点「完成」保存');
    }
    function paintMarkDots() {
        if (markLayer) map.removeLayer(markLayer);
        if (markLine) { map.removeLayer(markLine); markLine = null; }
        markLayer = L.layerGroup();
        markPts.forEach(function (p, i) {
            var icon = L.divIcon({
                className: 'mark-dot-icon',
                html: '<div class="mark-dot">' + (i + 1) + '</div>',
                iconSize: [20, 20], iconAnchor: [10, 10]
            });
            var m = L.marker(p, { icon: icon, draggable: true, title: '第 ' + (i + 1) + ' 个点（可拖动调整）' });
            // 移动点：拖动节点实时更新坐标并重绘连线
            m.on('dragend', function (e) {
                var ll = e.target.getLatLng();
                markPts[i] = [ll.lat, ll.lng];
                paintMarkDots();
                toast('已移动第 ' + (i + 1) + ' 个节点');
            });
            markLayer.addLayer(m);
        });
        if (markPts.length >= 2) {
            if (markDrawType === 'Polygon') {
                markLine = L.polygon(markPts, { color: cfColor(markKind), weight: 2.5, opacity: .9, fillColor: cfColor(markKind), fillOpacity: .18, dashArray: '3 7' });
            } else {
                markLine = L.polyline(markPts, { color: cfColor(markKind), weight: 3, opacity: .85, dashArray: '2 8' });
            }
            map.addLayer(markLine);
        }
        map.addLayer(markLayer);
        var needPts = markDrawType === 'Point' ? 1 : markDrawType === 'LineString' ? 2 : 3;
        document.getElementById('mark-status').textContent =
            '「' + (markStreet || '未命名') + '」已打 ' + markPts.length + ' 个' + (markDrawType === 'LineString' ? '节点' : '点') +
            (markPts.length >= needPts
                ? '，可以点「完成」入库'
                : '，还需 ' + (needPts - markPts.length) + ' 个' + (markDrawType === 'Polygon' ? '顶点（≥3 自动闭合成面）' : '节点'));
    }
    map.on('click', function (e) {
        if (uiHit(e)) return; // v75：卡片/面板内点击不触发打点
        if (!markMode) return;
        if (markDrawType === 'Point') markPts = [[e.latlng.lat, e.latlng.lng]];
        else markPts.push([e.latlng.lat, e.latlng.lng]);
        paintMarkDots();
    });
    if (btnMark && markPanel) {
        btnMark.addEventListener('click', function () {
            var willOpen = !markPanel.classList.contains('open');
            if (willOpen && typeof closeFloatingPanels === 'function') closeFloatingPanels('mark-panel');
            markPanel.classList.toggle('open', willOpen);
            if (willOpen) {
                setAppMode('mark');   // v114 P1-I：开自建要素面板即退出测量 / 结束编辑 / 清选中，避免卡片互相叠压
                if (typeof toggleSettingsBackdrop === 'function') toggleSettingsBackdrop(true);
            } else {
                if (markMode) { exitMark(); toast('打点已退出'); }
                APP_MODE = (cfSelId != null ? 'select' : 'idle');
                if (typeof toggleSettingsBackdrop === 'function') toggleSettingsBackdrop(false);
            }
        });
        document.getElementById('mark-close').addEventListener('click', function () {
            markPanel.classList.remove('open');
            if (markMode) { exitMark(); toast('打点已退出'); }
            APP_MODE = (cfSelId != null ? 'select' : 'idle');
            if (typeof toggleSettingsBackdrop === 'function') toggleSettingsBackdrop(false);
        });
        document.getElementById('mark-start').addEventListener('click', function () {
            var name = (document.getElementById('mark-name').value || '').trim();
            if (!name) { toast('请先输入要素名称', true); return; }
            setAppMode('mark');
            markStreet = name; markPts = []; markMode = true; markEditingId = null;
            var kindSel = document.getElementById('mark-kind');
            if (kindSel) markKind = kindSel.value;
            btnMark.classList.add('active');
            document.getElementById('mark-ops').hidden = false;
            document.getElementById('mark-export').value = '';
            document.getElementById('mark-copy').hidden = true;
            paintMarkDots();
            var what = markDrawType === 'Point' ? '设施点' : markDrawType === 'LineString' ? '线要素' : '面要素';
            toast('开始绘制「' + name + '」（' + what + '）：' + (markDrawType === 'Point' ? '单击地图放置' : '单击地图连续加点'));
        });
        document.getElementById('mark-undo').addEventListener('click', function () {
            if (markMode && markPts.length) { markPts.pop(); paintMarkDots(); toast('已撤销一个节点'); }
        });
        // 清空：始终清空当前草稿节点；已入库的标注道路不受影响（用「清空全部」删除）
        document.getElementById('mark-clear').addEventListener('click', function () {
            markPts = [];
            if (markMode) paintMarkDots();
            if (markEditingId) {
                markEditingId = null;
                btnMark.classList.remove('active');
                document.getElementById('mark-ops').hidden = true;
            }
            toast('已清空当前绘制草稿（已入库的 ' + customFeatures.length + ' 个自建要素仍保留，删除请选中要素或点「清空全部」）');
        });
        document.getElementById('mark-done').addEventListener('click', function () {
            if (!markMode) return;
            var name = (markStreet || '').trim();
            if (!name) { toast('请先输入要素名称', true); return; }
            var needPts = markDrawType === 'Point' ? 1 : markDrawType === 'LineString' ? 2 : 3;
            if (markPts.length < needPts) {
                toast(markDrawType === 'Point' ? '请先在地图上点一个位置' : markDrawType === 'LineString' ? '线至少要 2 个节点' : '面至少要 3 个顶点', true);
                return;
            }
            // v130：无论当前是高德(GCJ-02)还是 OSM/卫星(WGS-84)底图，入库统一经 fromMapLatLng 转为规范 GCJ-02 坐标，
            // 确保切底图或导出再导入时与内置要素坐标系完全一致
            var ring = markPts.map(function (p) {
                return fromMapLatLng({ lat: p[0], lng: p[1] });
            });
            if (markDrawType === 'Polygon') {
                if (ring.length === 3 || ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) {
                    ring.push([ring[0][0], ring[0][1]]);
                }
            }
            var geom = markDrawType === 'Point'
                ? { type: 'Point', coordinates: ring[0] }
                : markDrawType === 'LineString'
                    ? { type: 'LineString', coordinates: ring }
                    : { type: 'Polygon', coordinates: [ring] };
            var kindSel = document.getElementById('mark-kind');
            var kindVal = (kindSel && kindSel.value) || markKind;
            var remarkVal = ((document.getElementById('mark-remark') || {}).value || '').trim();
            var isEdit = !!markEditingId;
            var feat = {
                id: isEdit ? markEditingId : ('cf' + Date.now()),
                geometry: geom,
                properties: { name: name, kind: kindVal, remark: remarkVal },
                crs: 'GCJ-02',
                basemap: TILE_CHAIN[tileIdx].name,
                ts: Date.now()
            };
            markEditingId = null;
            var idx = -1;
            for (var k = 0; k < customFeatures.length; k++) { if (String(customFeatures[k].id) === String(feat.id)) { idx = k; break; } }
            if (isEdit && idx >= 0) customFeatures[idx] = feat; else customFeatures.push(feat);
            saveCustom();
            markMode = false;
            btnMark.classList.remove('active');
            if (markLayer) { map.removeLayer(markLayer); markLayer = null; }
            if (markLine) { map.removeLayer(markLine); markLine = null; }
            markPts = [];
            document.getElementById('mark-ops').hidden = true;
            renderCustom();
            syncCfCats();
            renderMarkList();
            refreshSearch();
            updateCounts();
            try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
            var txt = JSON.stringify(feat, null, 2);
            document.getElementById('mark-export').value = txt;
            document.getElementById('mark-copy').hidden = false;
            var geoLabel = markDrawType === 'Point' ? '点' : markDrawType === 'LineString' ? '线' : '面';
            document.getElementById('mark-status').textContent =
                (isEdit ? '已更新「' : '已入库「') + name + '」（' + kindVal + ' · ' + geoLabel + '），当前共 ' + customFeatures.length + ' 个自建要素；刷新页面仍会保留';
            toast((isEdit ? '已更新「' : '已存入「') + name + '」，已同步到图层 / 搜索 / 图例');
        });
        document.getElementById('mark-copy').addEventListener('click', function () {
            var v = document.getElementById('mark-export').value;
            if (!v) return;
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(v).then(function () {
                    toast('坐标 JSON 已复制，直接粘贴发送即可');
                }).catch(function () {
                    toast('复制失败，请手动全选复制');
                });
            } else {
                var ta = document.getElementById('mark-export');
                ta.focus(); ta.select();
                toast('已选中，请手动复制');
            }
        });

        // ---- 我的道路点库：管理列表 ----
        // 已合入判断：拉取服务端 road.geojson 的道路名集合，与标注同名即显示「已合入」徽标
        var mergedNames = null;
        function ensureMergedNames() {
            if (mergedNames) return mergedNames;
            mergedNames = [];
            try {
                fetch('data/road.geojson').then(function (r) { return r.json(); }).then(function (j) {
                    mergedNames = (j.features || []).map(function (f) { return f.properties && f.properties.name; });
                    renderMarkList();
                }).catch(function () { });
            } catch (e) { }
            return mergedNames;
        }
        function renderMarkList() {
            window.__renderMarkList = renderMarkList;  // v114：暴露给外层的删除 / 拖拽落库 / 属性保存后刷新列表
            var sec = document.getElementById('mark-sec');
            var list = document.getElementById('mark-list');
            if (!sec || !list) return;
            var nEl = document.getElementById('mark-sec-n');
            if (nEl) nEl.textContent = customFeatures.length;
            list.innerHTML = '';
            if (!customFeatures.length) {
                list.innerHTML = '<div class="mark-empty">暂无自建要素：选点 / 线 / 面 → 输入名称 → 开始绘制 → 完成即入库</div>';
                return;
            }
            customFeatures.forEach(function (f) {
                var row = document.createElement('div');
                row.className = 'mark-item';
                var geo = f.geometry.type === 'Point' ? '点' : f.geometry.type === 'LineString' ? '线' : '面';
                var pts = cfCoordList(f).length;
                // v114 P2-2：编辑权限关闭时，改 / 删两个入口置灰禁用（定位不受影响）
                var okE = window.__editAllowed ? window.__editAllowed(f) : true;
                var offCls = okE ? '' : ' is-off';
                var disAttr = okE ? '' : ' disabled';
                var offTip = okE ? '' : (window.__editOffTip ? window.__editOffTip(f.geometry.type) : '（编辑已关闭）');
                row.innerHTML =
                    '<span class="mi-name">' + esc(f.properties.name) + '</span>' +
                    '<span class="mi-badge" style="background:' + cfColor(f.properties.kind) + '">' + esc(f.properties.kind) + '</span>' +
                    '<span class="mi-meta">' + geo + '·' + pts + '点</span>' +
                    '<span class="mi-ops">' +
                    // v114 P2-4：文字按钮换图标 + 悬浮提示（title 兼作读屏标签），行宽够放三个
                    '<button data-act="zoom" class="mi-btn ico" title="定位到该要素" aria-label="定位"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg></button>' +
                    '<button data-act="edit" class="mi-btn ico' + offCls + '"' + disAttr + ' title="编辑形状（拖顶点改轮廓）' + offTip + '" aria-label="编辑形状"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L18.5 9.5l-4-4L4 16v4z"/><path d="M14.5 5.5l4 4"/></svg></button>' +
                    '<button data-act="del" class="mi-btn ico' + offCls + '"' + disAttr + ' title="删除该要素' + offTip + '" aria-label="删除"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9.5 7V4.5h5V7M7.5 7l1 12.5h7l1-12.5"/></svg></button>' +
                    '</span>';
                row.querySelector('[data-act=zoom]').addEventListener('click', function () {
                    var c = cfCoordList(f);
                    if (!c.length) return;
                    var pts = c.map(function (p) { return toMapCoord(p); });
                    if (pts.length === 1) map.setView(pts[0], Math.max(map.getZoom(), 16));
                    else map.fitBounds(L.latLngBounds(pts).pad(0.2));
                    selectCf(f.id);
                });
                row.querySelector('[data-act=edit]').addEventListener('click', function () {
                    loadUserRoadForEdit(f);
                });
                row.querySelector('[data-act=del]').addEventListener('click', function () {
                    deleteCf(f.id);   // 确认框只在 deleteCf 内弹一次，避免双击确认
                });
                list.appendChild(row);
            });
        }
        // ---- v114 P1-H：自建要素 GeoJSON 导出 / 导入（按 id 去重合并）----
        // 坐标口径如实标注：本项目存的是底图坐标系（GCJ-02），不是 WGS-84；
        // 导出文件不谎报坐标系，需要 WGS-84 时先做偏移纠偏，避免在 QGIS 里错位上百米。
        // v126：内置采集层要素纳入导出（此前导出只含自建/导入）。隐藏层仍导出，已整层删除（goneLayers）的不含。
        // v127：内置要素收集。keys=null 取全部存在层；includeHidden=false 时跳过当前隐藏层
        function collectBuiltinFeatures(keys, includeHidden) {
            var out = [];
            GEO_KEYS.forEach(function (k) {
                if (goneLayers[k]) return;
                if (keys && keys.indexOf(k) === -1) return;
                if (includeHidden === false && layerState[k].visible === false) return;
                (layerState[k].data || []).forEach(function (f, i) {
                    var p = (f && f.properties) || {};
                    out.push({
                        type: 'Feature',
                        id: String(poiFid(f) || ('bi-' + k + '-' + i)),
                        geometry: f.geometry,
                        properties: { name: p.name || '', kind: LAYER_CONFIG[k].name, source: '内置', remark: p.remark || '', crs: f.crs || '', ts: 0 }
                    });
                });
            });
            return out;
        }
        // v127：自建要素收集。pairKeys=null 取全部；includeHidden=false 时跳过当前隐藏地类
        function collectCustomFeatures(pairKeys, includeHidden) {
            var allow = null;
            if (pairKeys) { allow = {}; pairKeys.forEach(function (p) { allow[p] = true; }); }
            return customFeatures.map(function (f) {
                return {
                    type: 'Feature',
                    id: f.id,
                    geometry: f.geometry,
                    properties: { name: f.properties.name, kind: f.properties.kind, remark: f.properties.remark || '', source: cfSource(f), crs: f.crs || '', ts: f.ts || 0 }
                };
            }).filter(function (f) {
                var pk = cfPairKey(f);
                if (allow && !allow[pk]) return false;
                if (includeHidden === false && cfPairOn[pk] === false) return false;
                return true;
            });
        }
        // opts 兼容旧 scope 字符串：'all' / 'builtin' / 'custom'；对象形式 {builtinKeys:[], cfPairs:[], includeHidden, filename}
        function buildExportGeoJSON(opts) {
            var scope = 'all', builtinKeys = null, cfPairs = null, includeHidden = true;
            if (typeof opts === 'string') { scope = opts; }
            else if (opts) {
                scope = opts.scope || 'all';
                builtinKeys = opts.builtinKeys || null;
                cfPairs = opts.cfPairs || null;
                includeHidden = opts.includeHidden !== false;
            }
            var isGcj = (typeof gcjMode === 'undefined') ? true : !!gcjMode;
            var feats = [], counts = { builtin: 0, custom: 0 };
            if (scope !== 'custom') { var b = collectBuiltinFeatures(builtinKeys, includeHidden); counts.builtin = b.length; feats = feats.concat(b); }
            if (scope !== 'builtin') { var c = collectCustomFeatures(cfPairs, includeHidden); counts.custom = c.length; feats = feats.concat(c); }
            return {
                type: 'FeatureCollection',
                name: 'changde-webgis-exported',
                scope: scope,
                crs_note: '坐标为 GCJ-02（高德/腾讯系，非 WGS-84）；如需 WGS-84 请先做 GCJ-02→WGS-84 偏移纠偏',
                generated: new Date().toISOString(),
                counts: counts,
                features: feats
            };
        }
        // 兼容旧探针 / 打点面板：cfGeoJSON 仍只取我的图层
        function cfGeoJSON() { return buildExportGeoJSON('custom'); }
        function downloadGeoJSON(payload, filename) {
            var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
        }
        // 规范化坐标：容错「面少一层外环」「环首尾没闭合」「点写成嵌套数组」这三种真实坏数据
        function normPt(p) {
            if (!p) return null;
            var x = null, y = null;
            if (typeof p[0] === 'number' && typeof p[1] === 'number') { x = p[0]; y = p[1]; }
            else if (p[0] && typeof p[0][0] === 'number') { x = p[0][0]; y = p[0][1]; }
            if (x === null || y === null || !isFinite(x) || !isFinite(y)) return null;
            if (Math.abs(y) > 90 || Math.abs(x) > 180) return null;   // [lng,lat] 顺序，纬度不可能超过 90
            return [x, y];
        }
        function normRing(arr) {
            if (!Array.isArray(arr)) return null;
            var ring = [];
            for (var i = 0; i < arr.length; i++) {
                var q = normPt(arr[i]);
                if (!q) return null;
                ring.push(q);
            }
            if (ring.length < 3) return null;
            var a = ring[0], b = ring[ring.length - 1];
            if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);   // 首尾不闭合就补上
            return ring;
        }
        function normCfGeom(type, c) {
            if (!c) return null;
            if (type === 'Point') return normPt(c);
            if (type === 'LineString') {
                if (!Array.isArray(c) || c.length < 2) return null;
                var line = [];
                for (var i = 0; i < c.length; i++) {
                    var q = normPt(c[i]);
                    if (!q) return null;
                    line.push(q);
                }
                return line;
            }
            if (type === 'Polygon') {
                // 两层（[[lng,lat],…]）是漏了外环那一层——正是让整个面不渲染的经典坏数据，这里自动补一层
                if (Array.isArray(c) && c.length && typeof c[0][0] === 'number') {
                    var r0 = normRing(c);
                    return r0 ? [r0] : null;
                }
                var rings = [];
                for (var k = 0; k < c.length; k++) {
                    var r = normRing(c[k]);
                    if (!r) return null;
                    rings.push(r);
                }
                return rings.length ? rings : null;
            }
            return null;
        }
        function importCfText(text, fname) {
            var data;
            try { data = JSON.parse(text); } catch (e) {
                // v122：常德地区的图层数据常以 .js 交付（var 名 = {...}; / window.DATA = {...}），
                // JSON.parse 直接失败，这里截取首个 { 到最后一个 } 再试一次，仍失败才报错
                var s0 = String(text || ''), a = s0.indexOf('{'), b = s0.lastIndexOf('}');
                if (a >= 0 && b > a) { try { data = JSON.parse(s0.slice(a, b + 1)); } catch (e2) { data = null; } }
                if (!data) { toast('导入失败：不是合法 JSON（.js 数据文件需形如 var 名 = {...};）', true); return; }
            }
            // v122：图层名 = 文件名（去扩展名），同一文件重复导入自动并回同一图层行
            var srcName = String(fname || '导入图层').replace(/\.(geojson|json|js|txt)$/i, '').trim().slice(0, 40) || '导入图层';
            var arr = [];
            if (data && data.type === 'FeatureCollection' && Array.isArray(data.features)) arr = data.features;
            else if (data && data.type === 'Feature') arr = [data];
            else if (Array.isArray(data)) arr = data;
            if (!arr.length) { toast('文件里没有可导入的要素', true); return; }
            // v130：构建已有要素防重集合（覆盖自定义要素 + 未删内置图层，避免导出再导入重复翻倍）
            function featSig(type, nm, cList) {
                var c0 = cList && cList[0];
                if (!c0) return '';
                return type + '|' + String(nm || '').trim() + '|' + (Math.round(c0[0] * 1e5) / 1e5) + ',' + (Math.round(c0[1] * 1e5) / 1e5);
            }
            var seenSig = {};
            customFeatures.forEach(function (ef) {
                var sg = featSig(ef.geometry.type, ef.properties && ef.properties.name, cfCoordList(ef));
                if (sg) seenSig[sg] = true;
            });
            var builtinIds = {};
            GEO_KEYS.forEach(function (bk) {
                if (goneLayers[bk]) return;
                (layerState[bk].data || []).forEach(function (bf, bi) {
                    var bfid = String(poiFid(bf) || ('bi-' + bk + '-' + bi));
                    builtinIds[bfid] = true;
                    var sg = featSig(bf.geometry.type, bf.properties && bf.properties.name, cfCoordList(bf));
                    if (sg) seenSig[sg] = true;
                });
            });
            var added = 0, dup = 0, bad = 0, newKinds = {}, newPts = [];
            // v144：放开 MultiPoint / MultiLineString / MultiPolygon / GeometryCollection 支持（自动展平为标准单几何）
            function expandSimpleGeoms(geom) {
                if (!geom || !geom.type) return [];
                if (geom.type === 'Point' || geom.type === 'LineString' || geom.type === 'Polygon') return [geom];
                if (geom.type === 'MultiPoint' && Array.isArray(geom.coordinates)) {
                    return geom.coordinates.map(function (c) { return { type: 'Point', coordinates: c }; });
                }
                if (geom.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
                    return geom.coordinates.map(function (c) { return { type: 'LineString', coordinates: c }; });
                }
                if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
                    return geom.coordinates.map(function (c) { return { type: 'Polygon', coordinates: c }; });
                }
                if (geom.type === 'GeometryCollection' && Array.isArray(geom.geometries)) {
                    var res = [];
                    geom.geometries.forEach(function (sub) { res = res.concat(expandSimpleGeoms(sub)); });
                    return res;
                }
                return [];
            }
            arr.forEach(function (ft) {
                try {
                    var g = ft && ft.geometry;
                    var parts = expandSimpleGeoms(g);
                    if (!parts.length) { bad++; return; }
                    var p = ft.properties || {};
                    var rawKind = String(p.kind || p.KIND || p.category || p.type || p.类型 || '').trim().slice(0, 12);
                    var kind = normKind(rawKind);
                    parts.forEach(function (pg, partIdx) {
                        var type = pg.type;
                        var coords = normCfGeom(type, pg.coordinates);
                        if (!coords) { bad++; return; }
                        var baseId = String(ft.id || p.id || ('cfimp' + Date.now() + '_' + added));
                        var id = parts.length > 1 ? (baseId + '_p' + partIdx) : baseId;
                        var baseNm = String(p.name || p.NAME || ('导入要素 ' + (added + 1))).slice(0, 40);
                        var nm = parts.length > 1 ? (baseNm + ' #' + (partIdx + 1)).slice(0, 40) : baseNm;
                        var sg = featSig(type, nm, cfCoordList({ geometry: { type: type, coordinates: coords } }));
                        if (cfById(id) || builtinIds[id] || (sg && seenSig[sg])) { dup++; return; }
                        if (sg) seenSig[sg] = true;
                        customFeatures.push({
                            id: id,
                            geometry: { type: type, coordinates: coords },
                            properties: {
                                name: nm,
                                kind: kind,
                                subtype: String(p.subtype || p.type || '').slice(0, 40),
                                adname: String(p.adname || p.district || '').slice(0, 40),
                                address: String(p.address || '').slice(0, 120),
                                remark: String(p.remark || p.note || '').slice(0, 120),
                                source: srcName
                            },
                            crs: p.crs || 'GCJ-02',
                            ts: Date.now() + added
                        });
                        newKinds[kind] = (newKinds[kind] || 0) + 1;
                        cfCoordList({ geometry: { type: type, coordinates: coords } }).forEach(function (c) { newPts.push(c); });
                        added++;
                    });
                } catch (eOne) { bad++; }
            });
            saveCustom(); renderCustom(); syncCfCats(); updateCounts(); renderMarkList(); refreshSearch();
            try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
            // v116：导入后自动把视野移到数据范围（padding 避开左侧栏），新增业务类型由 syncCfCats 自动生成图层行
            if (added > 0 && newPts.length) {
                try {
                    var b = L.latLngBounds(newPts.map(toMapCoord));
                    map.fitBounds(b, { paddingTopLeft: [86, 70], paddingBottomRight: [70, 60], maxZoom: 16 });
                } catch (e) { }
            }
            // v116：导入的类型若正好是「此前被整层删除的内置图层」，自动把它复活（笔记验收 8）
            var revived = [];
            if (added > 0) {
                Object.keys(newKinds).forEach(function (nm) {
                    GEO_KEYS.forEach(function (k) {
                        if (!LAYER_CONFIG[k] || LAYER_CONFIG[k].name !== nm) return;
                        if (!goneLayers[k]) return;
                        var src = (DATA[k] && DATA[k].features) || [];
                        if (!src.length) return;
                        layerState[k].data = src;
                        layerState[k].visible = true;
                        var chk = document.getElementById('chk-' + k);
                        if (chk) chk.checked = true;
                        delete goneLayers[k];
                        refreshLayer(k);
                        revived.push(nm);
                    });
                });
                if (revived.length) {
                    saveGoneLayers();
                    try { syncLegend(); } catch (e) { }
                    try { syncGoneOptions(); } catch (e) { }
                    try { renderRestoreBtn(); } catch (e) { }
                    updateCounts();
                }
            }
            var kindList = Object.keys(newKinds);
            var msg = (fname ? '「' + fname + '」' : '') + '导入 ' + added + ' 个要素';
            if (kindList.length) msg += '：' + kindList.map(function (k) { return k + ' ×' + newKinds[k]; }).join('、') + '，图层列表已同步';
            if (dup) msg += '，跳过 ' + dup + ' 个（重复数据）';
            if (bad) msg += '，跳过 ' + bad + ' 个（结构不合法）';
            toast(msg, !added);
        }
        window.__cfExport = cfGeoJSON;                 // 验收探针：当前我的图层导出结构
        window.__cfExportAll = function () { return buildExportGeoJSON('all'); };  // 探针：内置 + 我的全部
        window.__cfImport = importCfText;              // 验收探针：直接喂文本走导入
        document.getElementById('mark-export-all').addEventListener('click', function () {
            if (!customFeatures.length) { toast('暂无自建要素可导出', true); return; }
            downloadGeoJSON(cfGeoJSON(), '我的自建要素.geojson');
            toast('已下载「我的自建要素.geojson」（' + customFeatures.length + ' 个），可直接在 QGIS / GeoJSON.io 打开');
        });
        // ---- v127：导出配置面板（按图层 / 地类勾选 + 自定义文件名；借鉴 QGIS Save Features As 与 Leaflet 图层树三态惯例）----
        var expPanel = document.getElementById('export-panel');
        var expState = { builtin: {}, cfPairs: {}, includeHidden: true };

        function expBuiltinItems() {
            return builtinAliveKeys().map(function (k) {
                return { key: k, name: LAYER_CONFIG[k].name, color: LAYER_CONFIG[k].color, count: (layerState[k].data || []).length, visible: layerState[k].visible !== false };
            });
        }
        function expCfGroups() {
            var bySrc = {};
            customFeatures.forEach(function (f) {
                var s = cfSource(f), k = cfKindOf(f), pk = cfPairKey(f);
                if (!bySrc[s]) bySrc[s] = { src: s, kinds: {} };
                if (!bySrc[s].kinds[k]) bySrc[s].kinds[k] = { kind: k, pairKey: pk, count: 0, visible: cfPairOn[pk] !== false };
                bySrc[s].kinds[k].count++;
            });
            return Object.keys(bySrc).map(function (s) {
                var g = bySrc[s];
                return { src: s, kinds: Object.keys(g.kinds).map(function (k) { return g.kinds[k]; }) };
            });
        }
        function expDefaultName() {
            var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
            return '常德WebGIS导出_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
        }
        function expSafeName(raw) {
            var s = String(raw == null ? '' : raw).trim();
            s = s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\.+$/g, '').trim();
            if (!s) s = expDefaultName();
            return s.slice(0, 60);
        }
        function expRenderBuiltin() {
            var box = document.getElementById('exp-builtin-list');
            if (!box) return;
            var items = expBuiltinItems();
            if (!items.length) { box.innerHTML = '<div class="exp-empty">内置图层已全部删除</div>'; return; }
            box.innerHTML = items.map(function (it) {
                var on = expState.builtin[it.key] !== false;
                var visTag = it.visible ? '' : ' <span class="exp-hide-tag">隐藏</span>';
                return '<label class="layer-item"><input type="checkbox" data-exp-builtin="' + esc(it.key) + '"' + (on ? ' checked' : '') + '>' +
                    '<span class="dot" style="background:' + it.color + '"></span>' +
                    '<span class="layer-name">' + esc(it.name) + visTag + '</span>' +
                    '<span class="count">' + it.count + '</span></label>';
            }).join('');
        }
        function expRenderCf() {
            var box = document.getElementById('exp-cf-tree');
            if (!box) return;
            var groups = expCfGroups();
            if (!groups.length) { box.innerHTML = '<div class="exp-empty">暂无我的图层要素——可先在打点面板绘制或导入 GeoJSON</div>'; return; }
            box.innerHTML = groups.map(function (g) {
                var pairKeys = g.kinds.map(function (k) { return k.pairKey; });
                var onCount = g.kinds.filter(function (k) { return expState.cfPairs[k.pairKey] !== false; }).length;
                var fileOn = onCount === g.kinds.length, fileSome = onCount > 0;
                var rows = g.kinds.map(function (k) {
                    var on = expState.cfPairs[k.pairKey] !== false;
                    var visTag = k.visible ? '' : ' <span class="exp-hide-tag">隐藏</span>';
                    return '<label class="layer-item exp-kind-sub"><input type="checkbox" data-exp-pair="' + esc(k.pairKey) + '"' + (on ? ' checked' : '') + '>' +
                        '<span class="dot" style="background:' + cfColor(k.kind) + '"></span>' +
                        '<span class="layer-name">' + esc(k.kind) + visTag + '</span>' +
                        '<span class="count">' + k.count + '</span></label>';
                }).join('');
                return '<div class="exp-file">' +
                    '<label class="layer-item"><input type="checkbox" data-exp-src="' + esc(g.src) + '"' + (fileOn ? ' checked' : '') + (!fileOn && fileSome ? ' data-indet="1"' : '') + '>' +
                    '<span class="layer-name">' + esc(g.src) + '</span>' +
                    '<span class="count">' + g.kinds.reduce(function (a, k) { return a + k.count; }, 0) + '</span></label>' +
                    '<div class="exp-file-subs">' + rows + '</div></div>';
            }).join('');
        }
        // 按当前勾选 + 含隐藏层开关，统计实际会导出的要素数，并刷新组头三态 / 按钮禁用
        function expRefresh() {
            var bItems = expBuiltinItems();
            var bKeys = bItems.filter(function (it) { return expState.builtin[it.key] !== false; }).map(function (it) { return it.key; });
            var cGroups = expCfGroups();
            var cPairs = [];
            cGroups.forEach(function (g) { g.kinds.forEach(function (k) { if (expState.cfPairs[k.pairKey] !== false) cPairs.push(k.pairKey); }); });
            var b = collectBuiltinFeatures(bKeys, expState.includeHidden);
            var c = collectCustomFeatures(cPairs, expState.includeHidden);
            var total = b.length + c.length;
            var cnt = document.getElementById('export-count');
            if (cnt) cnt.innerHTML = '已选 <b>' + total + '</b> 个要素（内置 ' + b.length + ' · 我的 ' + c.length + '）';
            var doBtn = document.getElementById('export-do');
            if (doBtn) doBtn.disabled = total === 0;
            // 内置组头三态
            var bHead = document.getElementById('exp-builtin-all');
            if (bHead) {
                bHead.disabled = !bItems.length;
                bHead.checked = bItems.length > 0 && bKeys.length === bItems.length;
                bHead.indeterminate = !bHead.checked && bKeys.length > 0;
            }
            // 我的组头三态
            var allPairs = [];
            cGroups.forEach(function (g) { g.kinds.forEach(function (k) { allPairs.push(k.pairKey); }); });
            var cHead = document.getElementById('exp-cf-all');
            if (cHead) {
                cHead.disabled = !allPairs.length;
                cHead.checked = allPairs.length > 0 && cPairs.length === allPairs.length;
                cHead.indeterminate = !cHead.checked && cPairs.length > 0;
            }
            // 文件行半选态
            var tree = document.getElementById('exp-cf-tree');
            if (tree) tree.querySelectorAll('[data-exp-src]').forEach(function (cb) {
                var src = cb.getAttribute('data-exp-src');
                var subs = tree.querySelectorAll('[data-exp-pair]');
                var keys = [], on = 0;
                subs.forEach(function (s) {
                    var pk = s.getAttribute('data-exp-pair');
                    if (pk.indexOf(src + '\u0001') === 0) { keys.push(pk); if (expState.cfPairs[pk] !== false) on++; }
                });
                cb.checked = keys.length > 0 && on === keys.length;
                cb.indeterminate = !cb.checked && on > 0;
            });
        }
        function expCollectOpts() {
            var bKeys = expBuiltinItems().filter(function (it) { return expState.builtin[it.key] !== false; }).map(function (it) { return it.key; });
            var cPairs = [];
            expCfGroups().forEach(function (g) { g.kinds.forEach(function (k) { if (expState.cfPairs[k.pairKey] !== false) cPairs.push(k.pairKey); }); });
            return { builtinKeys: bKeys, cfPairs: cPairs, includeHidden: expState.includeHidden };
        }
        function openExportPanel() {
            // 重置勾选：全部存在层默认选中
            expState.builtin = {}; expBuiltinItems().forEach(function (it) { expState.builtin[it.key] = true; });
            expState.cfPairs = {}; expCfGroups().forEach(function (g) { g.kinds.forEach(function (k) { expState.cfPairs[k.pairKey] = true; }); });
            var nameInput = document.getElementById('export-filename');
            if (nameInput) nameInput.value = expDefaultName();
            expRenderBuiltin(); expRenderCf(); expRefresh();
            // 互斥：关掉其它浮起面板
            if (typeof closeFloatingPanels === 'function') closeFloatingPanels('export-panel');
            expPanel.classList.add('open');
            toggleSettingsBackdrop(true);
        }
        function closeExportPanel() {
            expPanel.classList.remove('open');
            toggleSettingsBackdrop(false);
        }
        var layerExportBtn = document.getElementById('btn-layer-export');
        if (layerExportBtn) layerExportBtn.addEventListener('click', openExportPanel);
        if (expPanel) {
            document.getElementById('export-close').addEventListener('click', closeExportPanel);
            document.getElementById('export-cancel').addEventListener('click', closeExportPanel);
            var hiddenToggle = document.getElementById('exp-include-hidden');
            function syncHiddenToggle() { if (hiddenToggle) { hiddenToggle.classList.toggle('on', expState.includeHidden); hiddenToggle.textContent = expState.includeHidden ? '开启' : '关闭'; } }
            if (hiddenToggle) hiddenToggle.addEventListener('click', function () { expState.includeHidden = !expState.includeHidden; syncHiddenToggle(); expRefresh(); });
            syncHiddenToggle();
            // 勾选委托：组头 / 文件行 / 地类行 / 内置行
            expPanel.addEventListener('change', function (e) {
                var cb = e.target;
                if (!cb || cb.type !== 'checkbox') return;
                if (cb.id === 'exp-builtin-all') {
                    expBuiltinItems().forEach(function (it) { expState.builtin[it.key] = cb.checked; });
                    expRenderBuiltin();
                } else if (cb.id === 'exp-cf-all') {
                    expCfGroups().forEach(function (g) { g.kinds.forEach(function (k) { expState.cfPairs[k.pairKey] = cb.checked; }); });
                    expRenderCf();
                } else if (cb.hasAttribute('data-exp-builtin')) {
                    expState.builtin[cb.getAttribute('data-exp-builtin')] = cb.checked;
                } else if (cb.hasAttribute('data-exp-src')) {
                    var src = cb.getAttribute('data-exp-src');
                    expCfGroups().forEach(function (g) {
                        if (g.src === src) g.kinds.forEach(function (k) { expState.cfPairs[k.pairKey] = cb.checked; });
                    });
                    expRenderCf();
                } else if (cb.hasAttribute('data-exp-pair')) {
                    expState.cfPairs[cb.getAttribute('data-exp-pair')] = cb.checked;
                }
                expRefresh();
            });
            var doBtn = document.getElementById('export-do');
            if (doBtn) doBtn.addEventListener('click', function () {
                var opts = expCollectOpts();
                var payload = buildExportGeoJSON(opts);
                if (!payload.features.length) { toast('请至少勾选一个图层或地类', true); return; }
                var fname = expSafeName(document.getElementById('export-filename').value) + '.geojson';
                downloadGeoJSON(payload, fname);
                toast('已导出 ' + payload.features.length + ' 个要素（内置 ' + payload.counts.builtin + ' · 我的 ' + payload.counts.custom + '）→ ' + fname);
                closeExportPanel();
            });
        }
        // 验收探针钩子
        window.__expPanel = {
            open: openExportPanel, close: closeExportPanel, refresh: expRefresh,
            collectOpts: expCollectOpts, safeName: expSafeName, build: buildExportGeoJSON,
            state: function () { return expState; },
            builtinItems: expBuiltinItems, cfGroups: expCfGroups
        };
        var cfImportBtn = document.getElementById('mark-import-all');
        var cfFileInput = document.getElementById('mark-file');
        if (cfImportBtn && cfFileInput) {
            cfImportBtn.addEventListener('click', function () { cfFileInput.click(); });
            cfFileInput.addEventListener('change', function () {
                var file = cfFileInput.files && cfFileInput.files[0];
                if (!file) return;
                // v116：读取阶段先给一条带文件名与体积的提示（笔记挑战 4「显示加载进度」）
                toast('正在读取「' + file.name + '」…（' + Math.max(1, Math.round(file.size / 1024)) + ' KB）');
                var reader = new FileReader();
                reader.onload = function () { importCfText(String(reader.result || ''), file.name); };
                reader.onerror = function () { toast('读取失败：「' + file.name + '」', true); };
                reader.readAsText(file, 'utf-8');
                cfFileInput.value = '';
            });
        }
        // v116：图层管理区的「导入」按钮复用同一个文件输入，导入完自动定位
        var layerImportBtn = document.getElementById('btn-layer-import');
        if (layerImportBtn && cfFileInput) {
            layerImportBtn.addEventListener('click', function () { cfFileInput.click(); });
        }
        document.getElementById('mark-clear-all').addEventListener('click', function () {
            if (!customFeatures.length) return;
            if (!window.confirm('确定清空全部 ' + customFeatures.length + ' 个自建要素？此操作不可恢复')) return;
            customFeatures = [];
            saveCustom();
            clearCfSel();
            renderCustom();
            syncCfCats();
            updateCounts();
            renderMarkList();
            refreshSearch();
            try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
            toast('已清空全部自建要素');
        });
        renderMarkList();
    }

    // ---------------- 8.7 Ctrl+Z 全局撤销 ----------------
    // 打点模式：撤销最后一个打点节点；测距/测面模式：撤销最后一个测量点
    document.addEventListener('keydown', function (e) {
        if (!(e.ctrlKey || e.metaKey) || String(e.key).toLowerCase() !== 'z') return;
        if (markMode && markPts.length) {
            e.preventDefault();
            markPts.pop();
            paintMarkDots();
            toast('已撤销一个打点节点（Ctrl+Z）');
            return;
        }
        if (measure.mode && measure.pts.length) {
            e.preventDefault();
            measure.pts.pop();
            var d = measure.dots.pop();
            if (d) map.removeLayer(d);
            if (measure.mode === 'dist') {
                var seg = measure.segs.pop();
                if (seg) map.removeLayer(seg);
                measure.total = 0;
                for (var k = 1; k < measure.pts.length; k++) {
                    measure.total += havMeters(measure.pts[k - 1][0], measure.pts[k - 1][1], measure.pts[k][0], measure.pts[k][1]);
                }
                showMeasure(measure.pts.length >= 2 ? '距离：' + fmtDist(measure.total) + '（双击结束）' : '单击地图添加测量点（双击结束）', false);
            } else {
                if (measure.line) { map.removeLayer(measure.line); measure.line = null; }
                if (measure.pts.length >= 2) {
                    measure.line = L.polyline(measure.pts, { color: '#059669', weight: 2.5, dashArray: '6 6' });
                    map.addLayer(measure.line);
                }
                showMeasure('已添加 ' + measure.pts.length + ' 个顶点（双击闭合求面积）', false);
            }
            toast('已撤销一个测量点（Ctrl+Z）');
        }
    });

    // ---------------- 9. 复位 / 全景适配 ----------------
    document.getElementById('btn-home').addEventListener('click', function () {
        map.setView(gcjMode ? INIT_CENTER : gcj2wgs(INIT_CENTER), INIT_ZOOM);
    });
    document.getElementById('btn-locate').addEventListener('click', function () {
        fitDataView();
        toast('已定位到当前可见数据全景');
    });
    function fitDataView() {
        var bounds = L.latLngBounds([]);
        var any = false;
        // v140：优先按当前地图上可见的图层范围定位（隐藏内置常德层只看外地导入层时，复位直达外地数据）
        GEO_KEYS.forEach(function (k) {
            if (!layerState[k].visible) return;
            (layerState[k].data || []).forEach(function (f) {
                var coords = f.geometry.coordinates;
                if (k === 'road') {
                    coords.forEach(function (c) { bounds.extend(toMapCoord(c)); any = true; });
                } else {
                    bounds.extend(toMapCoord(coords)); any = true;
                }
            });
        });
        customFeatures.forEach(function (f) {
            if (!cfRowVisible(f)) return;
            cfCoordList(f).forEach(function (c) { bounds.extend(toMapCoord(c)); any = true; });
        });
        if (!any) {
            GEO_KEYS.forEach(function (k) {
                (layerState[k].data || []).forEach(function (f) {
                    var coords = f.geometry.coordinates;
                    if (k === 'road') coords.forEach(function (c) { bounds.extend(toMapCoord(c)); any = true; });
                    else { bounds.extend(toMapCoord(coords)); any = true; }
                });
            });
            customFeatures.forEach(function (f) {
                cfCoordList(f).forEach(function (c) { bounds.extend(toMapCoord(c)); any = true; });
            });
        }
        if (any) map.fitBounds(bounds, { padding: [70, 70, 40, 70], maxZoom: 14 });
    }

    // ---------------- 10. 我的位置：全开源定位（v39） ----------------
    // 引擎：原生 navigator.geolocation 持续追踪（WGS-84 直接叠加，零坐标转换）
    //      + 国外开源 IP 定位降级（ipapi.co）+ OSM Nominatim 逆地理地址
    var geoMarker = null, geoCircle = null, geoWatchId = null, geoLastBest = null, geoLastAddrAt = 0, geoRenderedOnce = false;

    function locLevelText(acc) {
        if (acc <= 100) return { level: 'gps', src: '卫星/GPS' };
        if (acc <= 500) return { level: 'network', src: 'WiFi·基站' };
        return { level: 'ip', src: 'IP 网络' };
    }
    function reverseAddr(ll, cb) {
        if (Date.now() - geoLastAddrAt < 3000) return;
        geoLastAddrAt = Date.now();
        fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + ll.lat + '&lon=' + ll.lng + '&zoom=16&accept-language=zh-CN')
            .then(function (r) { return r.json(); })
            .then(function (d) {
                if (d && d.display_name) cb('OSM · ' + String(d.display_name).split(',').slice(0, 3).join(','));
            })
            .catch(function () { cb(''); });
    }
    function renderLoc(ll, acc, srcText, level, isFresh) {
        // v113：空值保护——geoLastBest 数据不完整时不渲染
        if (!ll || typeof ll.lat !== 'number' || typeof ll.lng !== 'number') return;
        // 底图为高德(GCJ-02)时，定位坐标(WGS-84)转换后再显示；逆地理始终用 WGS-84
        var wgsLL = ll;
        if (gcjMode) ll = L.latLng(wgs2gcj([ll.lat, ll.lng]));
        if (geoMarker) map.removeLayer(geoMarker);
        if (geoCircle) map.removeLayer(geoCircle);
        var icon = L.divIcon({ className: 'geo-dot-wrap', html: '<div class="geo-dot"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
        geoMarker = L.marker(ll, { icon: icon, zIndexOffset: 1000, title: '我的位置（' + srcText + '，精度约±' + Math.round(acc) + ' 米）' });
        map.addLayer(geoMarker);
        geoCircle = L.circle(ll, { radius: Math.max(acc, 20), color: '#1677ff', weight: 1, opacity: 0.4, fillColor: '#1677ff', fillOpacity: 0.12 });
        map.addLayer(geoCircle);
        map.setView(ll, Math.max(map.getZoom(), 16));
        var poor = (level === 'ip') ? '；IP 级定位（运营商节点，误差较大），建议到室外并授予"精确位置"权限' : '';
        if (isFresh) toast('已定位（' + srcText + '，精度约±' + Math.round(acc) + ' 米）' + poor);
        reverseAddr(wgsLL, function (addr) {
            if (addr && geoMarker) geoMarker.setTitle('我的位置（' + srcText + '，精度约±' + Math.round(acc) + ' 米）· ' + addr);
        });
    }
    function doAutoLocate(btn) {
        try {
            var ua = navigator.userAgent || '';
            if (/MiuiBrowser|UCBrowser|Quark|baiduboxapp|Coolpad|DingTalk|MicroMessenger/i.test(ua)) {
                toast('检测到系统/国产浏览器，定位能力受限。建议用手机 Chrome 打开本页后重试', true);
            }
        } catch (e) { /* 忽略 */ }
        toast('正在定位（开源引擎：GPS / WiFi·基站）…');
        var gotNative = false, settled = false, ipDone = false;
        var frames = [];
        var t0 = Date.now();

        function renderBest(isFresh) {
            var best = null;
            for (var i = 0; i < frames.length; i++) if (!best || frames[i].acc < best.acc) best = frames[i];
            if (!best) return;
            var s = locLevelText(best.acc);
            var n = frames.length;
            var fixed = n >= 3 &&
                frames[n - 1].lng === frames[n - 2].lng && frames[n - 2].lng === frames[n - 3].lng &&
                frames[n - 1].lat === frames[n - 2].lat && frames[n - 2].lat === frames[n - 3].lat &&
                best.acc > 200;
            if (fixed) { s.level = 'ip'; s.src = 'IP 固定点'; }
            var fresh = !geoRenderedOnce;
            geoRenderedOnce = true;
            renderLoc(L.latLng(best.lat, best.lng), best.acc, s.src, s.level, fresh);
        }
        function startNative() {
            if (geoWatchId !== null) { navigator.geolocation.clearWatch(geoWatchId); geoWatchId = null; }
            if (!navigator.geolocation) { ipLocate(); return; }
            geoWatchId = navigator.geolocation.watchPosition(
                function (pos) {
                    gotNative = true;
                    var acc = pos.coords.accuracy || 9999;
                    frames.push({ lng: pos.coords.longitude, lat: pos.coords.latitude, acc: acc, t: Date.now() });
                    if (frames.length > 40) frames.splice(0, frames.length - 40);
                    var best = null;
                    for (var i = 0; i < frames.length; i++) if (!best || frames[i].acc < best.acc) best = frames[i];
                    if (!best) return;
                    if (!geoLastBest || best.acc <= geoLastBest.acc * 3) {
                        geoLastBest = { lat: best.lat, lng: best.lng, acc: best.acc, src: locLevelText(best.acc).src };
                        renderBest(false);
                    }
                    if (Date.now() - t0 > 12000 && !settled) { settled = true; btn.disabled = false; }
                },
                function () { if (!gotNative && !ipDone) ipLocate(); },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
            );
            setTimeout(function () { if (!gotNative && !ipDone && !settled) ipLocate(); }, 8000);
        }
        function ipLocate() {
            if (ipDone || settled) return;
            ipDone = true;
            fetch('https://ipapi.co/json/')
                .then(function (r) { return r.json(); })
                .then(function (d) {
                    if (d && typeof d.latitude === 'number' && typeof d.longitude === 'number') {
                        frames.push({ lng: d.longitude, lat: d.latitude, acc: 3000, t: Date.now() });
                        if (!geoLastBest || geoLastBest.acc > 3000) { geoLastBest = { lat: d.latitude, lng: d.longitude, acc: 3000, src: 'IP 网络' }; renderBest(true); }
                        if (!settled) { settled = true; btn.disabled = false; }
                    } else { throw new Error('bad payload'); }
                })
                .catch(function () {
                    if (!settled) {
                        settled = true; btn.disabled = false;
                        toast('定位失败：浏览器未授予精确位置权限，且开源 IP 定位不可达。请在浏览器地址栏旁点击"位置"图标授权后重试', true);
                    }
                });
        }
        startNative();
    }
    document.getElementById('btn-geoloc').addEventListener('click', function () { doAutoLocate(this); });

    // ---------------- 11. 图例 / 材质包飘落系统（桂花/绿叶/玫瑰 + 节律调节） ----------------
    document.getElementById('btn-legend').addEventListener('click', function () {
        var p = document.getElementById('legend-panel');
        p.hidden = !p.hidden;
    });
    var PACKS = {
        pure: { name: '纯白之境', accent: '#171717', accentDark: '#0a0a0a', accentSoft: '#f5f5f5', pclass: 'pure' },
        paper: { name: '纸笺', accent: '#7d6a4f', accentDark: '#4b4133', accentSoft: '#f3eee2', pclass: 'paper' }
    };
    var themeState = { pack: 'pure', rhythm: 5, on: false };
    function loadTheme() {
        try {
            var t = JSON.parse(localStorage.getItem('cd_theme') || 'null');
            if (t && t.pack) {
                // v146：原桃花/桂花/绿叶/玫瑰/综合旧存档平滑迁移至「纯白之境」
                themeState.pack = PACKS[t.pack] ? t.pack : 'pure';
            }
            if (t && t.rhythm !== undefined && t.rhythm >= 1 && t.rhythm <= 10) { themeState.rhythm = t.rhythm; }
            if (t && t.on !== undefined) { themeState.on = !!t.on; }
        } catch (e) { }
    }
    function saveTheme() { try { localStorage.setItem('cd_theme', JSON.stringify(themeState)); } catch (e) { } }
    // v116 修：主题必须在「设置面板初始化」之前读档——设置面板初始化时会写回默认 rhythm，
    // 如果等到启动段才 loadTheme，新写入的默认值（peach / 5）会先把用户存档覆盖掉，
    // 表现为「选了纸笺，刷新又回到桃花」。这里读一次，启动段不再重复读。
    loadTheme();
    function rebuildPetals() {
        var wrap = document.getElementById('petal-wrap');
        if (!wrap) return;
        var p = PACKS[themeState.pack];
        var r = themeState.rhythm;              // 1-10：越大越密越快
        var count = 4 + r;                     // v115：8~26 → 6~14，减少叠加合成层
        var durBase = 15 - r * 0.8;             // 14.2 ~ 7s
        var swayBase = 20 + r * 7;              // 27 ~ 90px
        // 粒子池复用：数量不足补、多余移除；已有粒子只换外观类（保留下落动画状态，平滑变形状，不再整池重建闪跳）
        while (wrap.children.length < count) {
            var d = document.createElement('i');
            var l = Math.random() * 100, s = 0.55 + Math.random() * 0.75;
            var dur = durBase * (0.7 + Math.random() * 0.6), delay = Math.random() * 12;
            var sway = swayBase * (0.6 + Math.random() * 0.8), rot = Math.random() * 360;
            var w = 7 + Math.random() * 9, h = 7 + Math.random() * 9;
            d.style.cssText = 'left:' + l.toFixed(1) + '%;--dur:' + dur.toFixed(2) + 's;--delay:-' + delay.toFixed(2) + 's;--sway:' + sway.toFixed(0) + 'px;--rot:' + rot.toFixed(0) + 'deg;width:' + w.toFixed(0) + 'px;height:' + h.toFixed(0) + 'px;transform:scale(' + s.toFixed(2) + ');';
            wrap.appendChild(d);
        }
        while (wrap.children.length > count) { wrap.removeChild(wrap.lastChild); }
        for (var i = 0; i < wrap.children.length; i++) {
            wrap.children[i].className = 'petal ' + p.pclass;
        }
    }
    // 材质包切换时同步地图图层颜色（POI 圆点/道路线随材质包与夜间模式换色）
    function themeCSSVar(name) {
        return getComputedStyle(document.body).getPropertyValue(name).trim() || '#888';
    }
    function repaintThemeColors() {
        LAYER_CONFIG.school.color = themeCSSVar('--school');
        LAYER_CONFIG.hospital.color = themeCSSVar('--hospital');
        LAYER_CONFIG.scenic.color = themeCSSVar('--scenic');
        LAYER_CONFIG.road.color = themeCSSVar('--road');
        ['school', 'hospital', 'scenic'].forEach(function (key) {
            ['clusters', 'plains'].forEach(function (bucket) {
                var g = pointsLayer[bucket][key];
                if (!g) return;
                g.eachLayer(function (l) {
                    if (l.setStyle) { l.setStyle({ color: LAYER_CONFIG[key].color, fillColor: LAYER_CONFIG[key].color }); return; }
                    // v115：点位已换成 SVG 形状标记（divIcon），换肤时必须重建 icon，否则夜间仍是白天的色
                    if (l.setIcon && l.options && l.options.icon && l.options.icon.options &&
                        String(l.options.icon.options.className).indexOf('poi-node-wrap') >= 0) {
                        l.setIcon(L.divIcon({
                            className: 'poi-node-wrap',
                            html: '<div class="poi-node poi-' + key + '">' + poiIconHtml(key) + '</div>',
                            iconSize: [24, 26], iconAnchor: [12, 26]
                        }));
                    }
                });
            });
        });
        // 道路线：白描边层不动，主线换色（SVG path 在 theme-anim 下有 stroke 过渡，平滑换色不闪）
        if (linesLayer) {
            linesLayer.eachLayer(function (l) {
                if (l.setStyle && l.options && l.options.color && l.options.color !== '#ffffff') {
                    l.setStyle({ color: LAYER_CONFIG.road.color });
                }
            });
        }
    }
    // 顶部 logo 图案随材质包（最左符号：桃花瓣/桂花十字花/叶形/玫瑰尖瓣/星形）
    var LOGO_SHAPES = {
        pure: '<polygon points="12 2.5 2.5 7.5 12 12.5 21.5 7.5 12 2.5"/><path d="M2.5 12.5 L12 17.5 L21.5 12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.5 17 L12 22 L21.5 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".65"/>',
        paper: '<rect x="3.9" y="3.1" width="16.2" height="17.8" rx="1.3"/><rect x="6.7" y="7" width="10.6" height="1.4" rx=".4" fill="#fff" opacity=".9"/><rect x="6.7" y="10.5" width="10.6" height="1.4" rx=".4" fill="#fff" opacity=".9"/><rect x="6.7" y="14" width="6.4" height="1.4" rx=".4" fill="#fff" opacity=".9"/>'
    };
    function applyLogoShape(packKey) {
        var logo = document.querySelector('.blossom-logo');
        if (!logo || !LOGO_SHAPES[packKey]) return;
        logo.innerHTML = '<g fill="currentColor">' + LOGO_SHAPES[packKey] + '</g>';
    }
    var morphTimer = null;
    function applyPack(packKey, keepAutoSel) {
        if (!PACKS[packKey]) packKey = 'pure';
        var p = PACKS[packKey];
        themeState.pack = packKey;
        document.body.classList.add('theme-morphing');
        clearTimeout(morphTimer);
        morphTimer = setTimeout(function () { document.body.classList.remove('theme-morphing'); }, 480);
        // body 级主题类：v151 聚焦 纯白之境(pure) / 纸笺(paper) 双主题
        document.body.classList.remove('theme-pure', 'theme-paper', 'theme-night');
        document.body.classList.add('theme-' + packKey);
        var root = document.documentElement;
        root.style.setProperty('--accent', p.accent);
        root.style.setProperty('--accent-dark', p.accentDark);
        root.style.setProperty('--accent-soft', p.accentSoft);
        document.querySelectorAll('.pack-item').forEach(function (b) {
            var isAuto = b.getAttribute('data-pack') === 'auto';
            // 综合轮播中只亮「综合」按钮；手动选择时只亮当前包（避免同时亮多个）
            b.classList.toggle('sel', keepAutoSel ? isAuto : (b.getAttribute('data-pack') === packKey));
        });
        applyLogoShape(packKey);
        repaintThemeColors();
        // v126：自建/导入要素随材质包重绘——四类取刷新后的主题变量色，兜底类型读 --cf-* 变量；
        // 否则切包后地图上的点线面与侧栏圆点仍是旧主题快照（根因：此前 applyPack 只刷内置层）。
        if (typeof renderCustom === 'function') renderCustom();
        if (typeof syncCfCats === 'function') syncCfCats();
        if (typeof window.__refreshGlassVars === 'function') window.__refreshGlassVars();
        try { if (window.__attrTable && window.__attrTable.syncTheme) window.__attrTable.syncTheme(); } catch (e) { }
        try { if (window.__spatial && window.__spatial.syncTheme) window.__spatial.syncTheme(); } catch (e) { }
        try { if (window.__vizChart && window.__vizChart.syncTheme) window.__vizChart.syncTheme(); } catch (e) { }
        try { if (window.__zoneSum && window.__zoneSum.syncTheme) window.__zoneSum.syncTheme(); } catch (e) { }
        rebuildPetals();
        saveTheme();
    }
    function syncSetToggles() {
        var pOn = document.getElementById('petal-wrap').classList.contains('on');
        var st = document.getElementById('set-petal');
        if (st) { st.textContent = pOn ? '开启' : '关闭'; st.classList.toggle('on', pOn); }
        var cOn = document.getElementById('chk-cluster').checked;
        var sc = document.getElementById('set-cluster');
        if (sc) { sc.textContent = cOn ? '开启' : '关闭'; sc.classList.toggle('on', cOn); }
    }
    function togglePetals() {
        var w = document.getElementById('petal-wrap');
        themeState.on = w.classList.toggle('on');
        syncSetToggles();
        saveTheme();
    }

    // ---------------- 12. 移动端抽屉 ----------------
    var sidebarEl = document.querySelector('.sidebar');
    var backdropEl = document.getElementById('sidebar-backdrop');
    function closeDrawer() {
        if (sidebarEl) sidebarEl.classList.remove('open');
        if (backdropEl) backdropEl.classList.remove('show');
    }
    // v78：Esc 关闭抽屉（mobile-ux-optimizer Drawer 模式规范）
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeDrawer();
    });
    // v78：手机端抽屉打开时锁定背景滚动，关闭恢复
    var drawerObs = new MutationObserver(function () {
        var open = sidebarEl && sidebarEl.classList.contains('open');
        document.body.style.overflow = open ? 'hidden' : '';
    });
    if (sidebarEl) drawerObs.observe(sidebarEl, { attributes: true, attributeFilter: ['class'] });
    var menuBtn = document.getElementById('btn-menu');
    // 全端强制显示菜单按钮（桌面折叠侧边栏 / 手机打开抽屉）
    if (menuBtn) menuBtn.style.display = 'flex';
    // 折叠动画结束后防抖重绘地图（连续折叠/展开只触发一次）
    var sizeDebounce = null;
    function resizeMapDebounced() {
        clearTimeout(sizeDebounce);
        sizeDebounce = setTimeout(function () {
            if (typeof map !== 'undefined' && map) map.invalidateSize();
        }, 430);
    }
    function toggleDrawer() {
        var isPhone = window.matchMedia && window.matchMedia('(max-width:768px)').matches;
        if (isPhone) {
            var open = sidebarEl ? sidebarEl.classList.toggle('open') : false;
            if (backdropEl) backdropEl.classList.toggle('show', open);
        } else if (sidebarEl) {
            // 桌面端：折叠 / 展开侧边栏（等 width 动画结束再 invalidateSize，避免地图顿跳）
            sidebarEl.classList.toggle('hidden');
            resizeMapDebounced();
        }
    }
    // v78：手机端底部导航 / 抽屉快捷区——点击代理到悬浮球原按钮（复用全部功能，桌面悬浮球不受影响）
    [['m-geoloc', 'btn-geoloc'], ['m-distance', 'btn-distance'], ['m-area', 'btn-area'],
     ['m-clear', 'btn-clear'], ['m-basemap', 'btn-basemap'], ['m-legend', 'btn-legend'], ['m-settings', 'btn-settings']]
        .forEach(function (pair) {
            var m = document.getElementById(pair[0]), o = document.getElementById(pair[1]);
            if (m && o) m.addEventListener('click', function (e) { e.stopPropagation(); o.click(); });
        });
    [['q-locate', 'btn-locate'], ['q-home', 'btn-home'], ['q-mark', 'btn-mark'], ['q-attr', 'btn-attr-table'], ['q-spatial', 'btn-spatial-buf'], ['q-layout', 'btn-layout-open'], ['q-records', 'btn-records']]
        .forEach(function (pair) {
            var m = document.getElementById(pair[0]), o = document.getElementById(pair[1]);
            if (m && o) m.addEventListener('click', function (e) { e.stopPropagation(); closeDrawer(); o.click(); });
        });
    if (menuBtn) {
        // click 监听作为次级兜底；capture 兜底正常时会 stopPropagation，这里不会重复触发
        menuBtn.addEventListener('click', function (e) {
            if (e.menuHandled) return;
            e.menuHandled = true;
            toggleDrawer();
        });
        // touchstart 兜底：部分移动浏览器 click 合成事件被触摸滚动/屏蔽层吞掉时仍可靠触发
        menuBtn.addEventListener('touchstart', function (e) {
            e.preventDefault();
            if (e.menuHandled) return;
            e.menuHandled = true;
            toggleDrawer();
        }, { passive: false });
    }
    if (backdropEl) backdropEl.addEventListener('click', closeDrawer);
    // document 级捕获兜底：某些 iframe / WebView 环境点击事件在冒泡阶段被吞，
    // 捕获阶段（先于 target 触发）直接判定点击目标是否落在菜单按钮内，100% 可靠
    document.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('#btn-menu')) {
            e.stopPropagation();
            if (e.menuHandled) return;
            e.menuHandled = true;
            toggleDrawer();
        }
    }, true);
    var layerListEl = document.getElementById('layer-list');
    if (layerListEl) layerListEl.addEventListener('click', closeDrawer);
    if (searchResultEl) searchResultEl.addEventListener('click', closeDrawer);

    // ---------------- 13. 设置面板（玻璃调节，Apple glass-liquid） ----------------
    var settingsPanel = document.getElementById('settings-panel');
    var btnSettings = document.getElementById('btn-settings');
    var setBlur = document.getElementById('set-blur');
    var setAlpha = document.getElementById('set-alpha');
    var setSat = document.getElementById('set-sat');
    // v130：不再强行清空 backdropFilter 造成开启闪烁，保留安全空函数兼容既有调用
    function forceBackdropResample() {}
    // v113：面板可拖动——Pointer Events + 拖动阈值 + rAF 节流直接更新 left/top（v130 不再切换 translate3d→'' 避免松手清晰度跳变，手机端居中态禁止拖拽）
    function makeDraggable(panel, storageKey) {
        if (!panel) return;
        var header = panel.querySelector('h4, .panel-title, .bm-title, .settings-title, .legend-title, .rp-head') || panel;
        var startX, startY, startLeft, startTop, dragging = false, moved = false;
        var rafId = null;
        var isPhoneQuery = function () { return window.matchMedia && window.matchMedia('(max-width:768px)').matches; };
        header.style.cursor = isPhoneQuery() ? '' : 'move';

        header.addEventListener('pointerdown', function (e) {
            if (isPhoneQuery()) return;
            if (e.target.closest('button, input, select, a, .settings-close, .panel-close, .bm-close, .close, .rp-close, .rp-actions')) return;
            dragging = true;
            moved = false;
            startX = e.clientX; startY = e.clientY;
            var r = panel.getBoundingClientRect();
            var mapR = document.getElementById('map').getBoundingClientRect();
            startLeft = r.left - mapR.left;
            startTop = r.top - mapR.top;
            try { header.setPointerCapture(e.pointerId); } catch (err) {}
            e.preventDefault();
        });

        function onMove(e) {
            if (!dragging) return;
            var dx = e.clientX - startX, dy = e.clientY - startY;
            // 拖动阈值：5px 内不触发
            if (!moved && Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
            moved = true;
            header.style.cursor = 'grabbing';
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(function () {
                var mapR = document.getElementById('map').getBoundingClientRect();
                var newLeft = Math.max(0, Math.min(mapR.width - panel.offsetWidth, startLeft + dx));
                var newTop = Math.max(0, Math.min(mapR.height - panel.offsetHeight, startTop + dy));
                panel.style.left = newLeft + 'px';
                panel.style.top = newTop + 'px';
                panel.style.right = 'auto';
            });
        }

        function endDrag(e) {
            if (!dragging) return;
            dragging = false;
            header.style.cursor = isPhoneQuery() ? '' : 'move';
            if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
            if (moved) {
                var dx = e.clientX - startX, dy = e.clientY - startY;
                var mapR = document.getElementById('map').getBoundingClientRect();
                var newLeft = Math.max(0, Math.min(mapR.width - panel.offsetWidth, startLeft + dx));
                var newTop = Math.max(0, Math.min(mapR.height - panel.offsetHeight, startTop + dy));
                panel.style.left = newLeft + 'px';
                panel.style.top = newTop + 'px';
                panel.style.right = 'auto';
                try { localStorage.setItem(storageKey, JSON.stringify({ left: newLeft + 'px', top: newTop + 'px' })); } catch (e2) {}
            }
        }
        document.addEventListener('pointermove', onMove, true);
        document.addEventListener('pointerup', endDrag, true);
        document.addEventListener('pointercancel', endDrag, true);

        // 恢复位置——v112：检查是否在可视区域内，越界则不恢复；手机端保留居中不恢复桌面坐标
        if (!isPhoneQuery()) {
            try {
                var saved = localStorage.getItem(storageKey);
                if (saved) {
                    var pos = JSON.parse(saved);
                    if (pos.left && pos.top) {
                        var mapR = document.getElementById('map').getBoundingClientRect();
                        var panelW = panel.offsetWidth || 280;
                        var panelH = panel.offsetHeight || 200;
                        var left = parseInt(pos.left) || 0;
                        var top = parseInt(pos.top) || 0;
                        if (left >= 0 && left + panelW <= mapR.width && top >= 0 && top + panelH <= mapR.height) {
                            panel.style.left = pos.left;
                            panel.style.top = pos.top;
                            panel.style.right = 'auto';
                        }
                    }
                }
            } catch (e) {}
        }
    }
    makeDraggable(settingsPanel, 'cd_panel_settings');
    makeDraggable(basemapPanel, 'cd_panel_basemap');
    makeDraggable(markPanel, 'cd_panel_mark');
    // v129：补齐导出 / 图例 / 测量记录三个浮起卡片的标题栏拖拽（此前仅前三面板可拖），位置同样持久化
    makeDraggable(document.getElementById('export-panel'), 'cd_panel_export');
    makeDraggable(document.getElementById('legend-panel'), 'cd_panel_legend');
    makeDraggable(document.getElementById('records-panel'), 'cd_panel_records');
    makeDraggable(document.getElementById('spatial-panel'), 'cd_panel_spatial');
    function applyGlass() {
        var blur = setBlur.value, alpha = setAlpha.value, sat = setSat ? setSat.value : 150;
        // 可读性边界保护：低模糊度时自动提升背景不透明度，避免文字无法识别
        if (blur < 3 && alpha < 60) alpha = 60;
        // v106 美学地板：alpha 映射下限 0.18（最透仍可辨），夜间提升至 0.55 保文字可读；与 initGlassSystem writeVars 同构，杜绝双写不一致
        var night = document.body.classList.contains('theme-night');
        var aFloor = night ? 55 : 18;
        var aVal = Math.max(aFloor, alpha) / 100;
        document.documentElement.style.setProperty('--glass-blur', blur + 'px');
        document.documentElement.style.setProperty('--glass-alpha', aVal.toFixed(2));
        document.documentElement.style.setProperty('--glass-sat', (sat / 100).toFixed(2));
        document.getElementById('set-blur-val').textContent = blur + 'px';
        document.getElementById('set-alpha-val').textContent = alpha + '%';
        if (setSat && document.getElementById('set-sat-val')) document.getElementById('set-sat-val').textContent = sat + '%';
        try { localStorage.setItem('cd_glass', JSON.stringify({ blur: blur, alpha: alpha, sat: sat })); } catch (e) { }
    }
    // 高频操作节流：滑杆拖动用 rAF 合并，避免频繁样式写入
    function bindThrottledRange(el, fn) {
        if (!el) return;
        var ticking = false;
        el.addEventListener('input', function () {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(function () {
                ticking = false;
                fn();
            });
        });
    }
    // 果冻感：调节滑块时设置面板弹性回弹（手机端跳过，避免毛玻璃+动画卡顿）
    var isMobileDevice = window.matchMedia && window.matchMedia('(max-width:768px)').matches;
    var settingsBackdrop = document.getElementById('settings-backdrop');
    function toggleSettingsBackdrop(show) {
        if (!settingsBackdrop || !isMobileDevice) return;
        settingsBackdrop.hidden = !show;
        settingsBackdrop.classList.toggle('show', show);
    }
    function closeFloatingPanels(exceptId) {
        if (exceptId !== 'settings-panel' && settingsPanel) {
            settingsPanel.classList.remove('open');
            if (btnSettings) btnSettings.classList.remove('active');
        }
        if (exceptId !== 'basemap-panel' && basemapPanel) basemapPanel.classList.remove('open');
        if (exceptId !== 'mark-panel' && markPanel && markPanel.classList.contains('open')) {
            markPanel.classList.remove('open');
            if (markMode) exitMark();
            if (APP_MODE === 'mark') APP_MODE = (cfSelId != null ? 'select' : 'idle');
        }
        var expP = document.getElementById('export-panel');
        if (exceptId !== 'export-panel' && expP) expP.classList.remove('open');
        var recP = document.getElementById('records-panel');
        if (exceptId !== 'records-panel' && recP && !recP.hidden) {
            recP.hidden = true;
            if (window._recordsClearEcho) window._recordsClearEcho();
        }
        var spP = document.getElementById('spatial-panel');
        if (exceptId !== 'spatial-panel' && spP && !spP.hidden) {
            if (window.__spatial && window.__spatial.close) window.__spatial.close();
            else spP.hidden = true;
        }
        if (!exceptId) toggleSettingsBackdrop(false);
    }
    if (settingsBackdrop) settingsBackdrop.addEventListener('click', function () {
        closeFloatingPanels();
    });
    function jellyPulse() {}
    if (btnSettings && settingsPanel) {
        btnSettings.addEventListener('click', function () {
            var willOpen = !settingsPanel.classList.contains('open');
            if (willOpen) closeFloatingPanels('settings-panel');
            settingsPanel.classList.toggle('open', willOpen);
            btnSettings.classList.toggle('active', willOpen);
            toggleSettingsBackdrop(willOpen);
        });
        document.getElementById('settings-close').addEventListener('click', function () {
            settingsPanel.classList.remove('open');
            btnSettings.classList.remove('active');
            toggleSettingsBackdrop(false);
            try { hideMeasureCard(); } catch (e) { }
        });
        // v106：高级滑杆 input 统一由 initGlassSystem（applyAdv/applySat）驱动——此前 set-blur/set-alpha/set-sat 在此与 applyAdv 双绑定，
        // 同一滑杆一次拖动写两次 --glass-alpha（clamp 逻辑不同），是「透明度短暂跳变、不稳定」的根因；现移除旧绑定，仅保留滑杆值与 UI 文案同步
        setBlur.addEventListener('input', function () { var el = document.getElementById('set-blur-val'); if (el) el.textContent = setBlur.value + 'px'; });
        setAlpha.addEventListener('input', function () { var el = document.getElementById('set-alpha-val'); if (el) el.textContent = setAlpha.value + '%'; });
        if (setSat) setSat.addEventListener('input', function () { var el = document.getElementById('set-sat-val'); if (el) el.textContent = setSat.value + '%'; });
        // 材质包切换
        // v151：暴露 applyPack 供内嵌 GeoJSON 浏览器工作台直接切换主题
        window.__applyThemePack = function (pk, silent) {
            if (pk && PACKS[pk]) {
                applyPack(pk);
                if (!silent) toast('已切换「' + PACKS[pk].name + '」主题材质包');
            }
        };
        document.querySelectorAll('.pack-item').forEach(function (b) {
            b.addEventListener('click', function () {
                var pk = b.getAttribute('data-pack');
                if (pk && PACKS[pk]) {
                    applyPack(pk);
                    toast('已切换「' + PACKS[pk].name + '」主题材质包');
                }
            });
        });
        // 飘落节律滑块
        var setRhythm = document.getElementById('set-rhythm');
        if (setRhythm) {
            setRhythm.value = themeState.rhythm;
            var rhythmVal = document.getElementById('set-rhythm-val');
            function paintRhythm() {
                var v = parseInt(setRhythm.value, 10);
                themeState.rhythm = v;
                rhythmVal.textContent = v <= 3 ? '舒缓' : v <= 7 ? '适中' : '热烈';
                rebuildPetals();
                saveTheme();
            }
            setRhythm.addEventListener('input', paintRhythm);
            paintRhythm();
        }
        document.getElementById('set-petal').addEventListener('click', function () {
            var before = document.getElementById('petal-wrap').classList.contains('on');
            togglePetals();
            toast(before ? '飘落特效已关闭' : '「' + PACKS[themeState.pack].name + '」飘落特效已开启');
        });
        document.getElementById('set-cluster').addEventListener('click', function () {
            var c = document.getElementById('chk-cluster');
            c.checked = !c.checked;
            c.dispatchEvent(new Event('change', { bubbles: true }));
            syncSetToggles();
            toast(c.checked ? '聚合气泡已开启' : '聚合气泡已关闭');
        });
        document.getElementById('set-reset').addEventListener('click', function () {
            // v115：单一入口——主滑杆回到默认 35%（去偏透档），高级滑杆、CSS 变量、cd_glass72 一次性对齐
            if (window.applyGlassPreset) { window.applyGlassPreset(35); }
            if (setSat) { setSat.value = 150; var sv = document.getElementById('set-sat-val'); if (sv) sv.textContent = '150%'; }
            applyPack('peach');
            if (setRhythm) { setRhythm.value = 5; setRhythm.dispatchEvent(new Event('input', { bubbles: true })); }
            toast('已恢复默认（35% 偏透 + 桃花材质包）');
        });
    }

    // ---------------- 13.5 更新日志（点击顶部版本号打开） ----------------
    var CHANGELOG = [
        {
            v: 'v153', t: '原汁原味恢复 LeiBox WebGL2 玻璃波浪色散震荡、贴边可折叠侧栏、双端切换按钮原地对齐与测试包离线兜底',
            pts: [
                '恢复 LeiBox 官方 WebGL2 玻璃波浪色散震荡引擎（vendor/leibox-liquid-glass.js）专用于「常德 WebGIS ↔ GeoJSON 浏览器」两大工具切换，开启 quick 加速节拍 + 悬停 warmSweep 预热',
                '彻底取消工作台悬浮卡片设计：左侧控制栏改为贴左贴底直通可折叠停靠栏（支持一键收起/展开全屏看图），右下坐标栏同步贴边停靠',
                '双界面切换按钮统一锁定于顶部栏最右侧（原地零位移来回切换）；测试包新增内存内置数据实时转换兜底，任何断服/离线环境下点击均 100% 秒响应'
            ]
        },
        {
            v: 'v152', t: '修复全站滑动胶囊 3px 位置偏移并新增克制触底反弹阻尼机制',
            pts: [
                '根治 4 处滑动胶囊（顶栏底图/主题、悬浮球 3-Tab、设置面板材质包）因缺少 top:0/left:0 导致的双倍 padding 偏移，改用 getBoundingClientRect 亚像素精确对齐并在字体就绪后自动二次校准',
                '新增克制触底反弹机制：滑向中间项采用极克制微弹性曲线，滑至最左/最右端自动切为零越界阻尼曲线并伴随轻微壁撞回弹（scale 0.97/1.02），绝不冲出外框'
            ]
        },
        {
            v: 'v151', t: '全面清除废旧静态资源与历史死代码（净瘦身 ~2.45 MB）',
            pts: [
                '删除 0 引用的 vendor/leibox-liquid-glass.js（155 KB）及旧版 Inter / Noto Sans SC 字体（2.3 MB），首屏加载更轻快',
                'AST 级精准清除 style.css 中已移除的夜间/桃花/桂花/绿叶/玫瑰旧主题样式与 .fab-group 死规则，并清理 main.js 中的历史主题死分支与空转 IIFE'
            ]
        },
        {
            v: 'v150', t: '修复悬浮球拖拽判定与 /docs 崩溃、LeiBox 真球面透镜玻璃球、DawnUI 弹性组件、移除夜间模式与顶栏置顶',
            pts: [
                '悬浮球彻底根治：移除错误 position:fixed 恢复相对于 #map 精准拖拽；由 Canvas 动态生成标准球面凸透镜法线梯度置换图注入 #fab-liquid-orb，实现真正的清透水滴弧形光学折射与边缘色散',
                '交互与组件升级：仅在「常德 WebGIS ↔ GeoJSON 浏览器」两大工具切换时触发 GPU 无极液态过渡，材质包切换保持轻快瞬时；接入 LeiBox GlassTabs 弹性滑动指示胶囊与 DawnUI 物理阻尼滑块/开关；纯白之境卡片玻璃进一步通透化',
                '体验与稳定性收口：果断删除夜间模式，聚焦「纯白之境 × 纸笺」双精品主题；GeoJSON 浏览器顶部导航栏置顶通栏不留空隙；重写 /docs 为零外网 CDN 依赖的内置交互式 OpenAPI 文档页彻底根治白屏崩溃'
            ]
        },
        {
            v: 'v149', t: 'GPU 原生无极斜向液态过渡（消除前半段卡顿）+ 夜间模式深度视觉重塑',
            pts: [
                '无极丝滑过渡：升级为浏览器原生 GPU 合成通道 document.startViewTransition() + 斜向液态微光波浪（cubic-bezier(0.16,1,0.3,1)），彻底消除 CPU 同步截图造成的前半段卡顿，前半段极速响应、后半段丝滑收尾；工作台内部切换轻快无冗余重绘',
                '夜间模式重塑：底图升级为深邃黑曜石暗色滤镜，彻底解决灰白雾蒙感；全量提亮左侧栏与右下角坐标/缩放文字对比度；选中态改为柔和暗色液态高光胶囊；左侧栏改为自适应紧凑高度且清空图层后自动隐藏摘要空壳'
            ]
        },
        {
            v: 'v148', t: '悬浮球真·苹果液态玻璃球、过渡前半段预热消卡顿、图4全按钮响应根治、中文文件名支持与全站汉化',
            pts: [
                '悬浮球升级为真·Apple Liquid Glass 液态玻璃球：高通透水膜底 + 专属球面凸透镜 SVG 折射滤镜 + 顶部月牙镜面反光 + 底部焦散光晕 + 极微弱青粉菲涅尔边缘色散与悬停果冻弹性',
                '过渡动画前半段提速优化：悬停入口按钮时调用 LeiBox warmSweep 提前预热 WebGL2 管线，并将工作台地图初始化与波浪首帧解耦，前后半段全程 60fps 丝滑无卡顿',
                '根治 GeoJSON 浏览器全部按钮交互：主题按钮直接以当前按钮为起点触发过渡；颜色选择器支持 input+change 0ms 即时乐观变色；上传与示例包支持 Python 后端优先 + 无后端本地降级解析，100% 保留并兼容中文文件名与 UTF-8/GB18030/GBK 编码',
                '全站专业汉化：Point/LineString/Polygon/MultiPolygon 统一汉化为 点/线/面/多面，摘要与弹窗常见属性字段汉化（名称/地址/类型/行政区/备注等），并修复顶栏版本号悬停位移'
            ]
        },
        {
            v: 'v147', t: '零平替接入 LeiBox 真实全局字体与官方 WebGL2 液态玻璃引擎，一体化融合 Python GeoJSON 地图浏览器',
            pts: [
                '全局 100% 接入 LeiBox 官网真实字体：自托管 GeistSans（Geist_Variable.woff2）与 GeistMono（GeistMono_Variable.woff2），叠加小米开源 MiSans 4.0，全站所有控件、标题、地图、弹窗、工作台统一零平替渲染',
                '真实集成 LeiBox 官方液态玻璃引擎（vendor/leibox-liquid-glass.js，编译自 leibox.pantoria.cn/r/liquid-glass-sweep.json 原生 WebGL2 着色器与 sweepPage 波浪过渡），「纯白之境」色板 100% 对齐 LeiBox 纯白极简单色体系（#ffffff / #171717 / #f5f5f5 / #e5e5e5）',
                '项目合二为一：将《Python 程序设计》GeoJSON 地图浏览器（FastAPI + GeoPandas + Shapely + PyProj）直接整合进统一项目，顶栏点击「GeoJSON 浏览器」触发 LeiBox 官方液态波浪过渡无缝进入'
            ]
        },
        {
            v: 'v146', t: '材质包大刀阔斧重构：「纯白之境」（Apple 液态玻璃 + DawnUI/Leibox 极简纯白）+ 夜间 + 纸笺三足鼎立',
            pts: [
                '材质包精简合并：移除原桃花 / 桂花 / 绿叶 / 玫瑰 / 综合轮播，仅保留「纯白之境」「纸笺」「夜间」三套高辨识度主题；老用户本地存档自动平滑迁移至「纯白之境」',
                '引入 Apple Liquid Glass 苹果液态玻璃材质：融合开源 SVG 光学微折射滤镜、22px/190% 高饱和液态磨砂、多层内高光亮边、纯白水晶悬浮球及光标追踪动态镜面高光（Specular Sheen），搭配弹簧阻尼主题过渡动效与按压缩放反馈'
            ]
        },
        {
            v: 'v145', t: '内置武陵区/鼎城区及常德全域真实行政边界、专题出图支持多区域联合裁剪与直接导入边界、悬浮球 3 Tab 瘦身优化',
            pts: [
                '内置真实行政区划边界（data/admin_changde.geojson）：新增「常德市中心城区行政边界（武陵区 · 鼎城区）」与「常德市全域行政区划（9 区县）」两套真实 GCJ-02 行政边界，区域汇总与专题出图均可直接选用，不再局限于 6 个几何示范片区',
                '专题出图按区域显示全面灵活化：目标区域从单选下拉升级为多选勾选列表（支持单选武陵区/鼎城区、或同时勾选多区联合 Mask 淡化 / Clip 纯白裁剪，600 DPI 高清导出同步生效），并在出图面板内置「+ 导入边界」入口，可直接导入任意外部行政区划 GeoJSON',
                '悬浮球布局瘦身优化：展开态由 20 钮瀑布流重构为「视图(6) / 分析(6) / 工具(8)」3 分类胶囊 Tab 紧凑工具舱，展开高度直降约 60%，零功能丢失且完整适配玻璃/夜间/纸笺三材质'
            ]
        },
        {
            v: 'v144', t: '全面安全加固、GIS 算法升级与专题出图「复制图片」根治',
            pts: [
                '专题出图复制图片根治：改用同步点击栈内 ClipboardItem(Promise<Blob>) 授权机制彻底解决浏览器手势过期导致的复制失败；600 DPI 超大剪贴板受限时自动降档 300 DPI 重试；弹窗内新增即时状态条，同时将全局 Toast 提升至 body 顶层（z-index:2200）避免被全屏工作台遮挡；新增移动端 Canvas 最大像素安全降档保护',
                'P0/P1 安全加固：补全 esc() 单引号转义并修复 bindTooltip / roadPopupHtml 多处 DOM XSS；全部 6 个 CDN 外链补齐真实 SHA-384 SRI 完整性校验；CSV 导出增加公式注入防护；移除 viewport 缩放禁用以符合无障碍规范',
                'GIS 专业度与稳定性升级：wgs2gcj / gcj2wgs 增加境外保护并升级为 4 次迭代精确反解；外部 GeoJSON 导入放开 MultiPolygon / MultiLineString / MultiPoint / GeometryCollection 支持；区域汇总与专题出图分级设色升级为自然断点（Fisher-Jenks）；localStorage 5MB 配额溢出时显式提醒；清理发布目录重复与过期文件'
            ]
        },
        {
            v: 'v143', t: '专题出图新增真 600 DPI 无损图片导出（写入 PNG pHYs 元数据）、选择性输出与一键复制到剪贴板',
            pts: [
                '真 600 DPI 印刷级矢量原生合成引擎：支持 600 DPI（A4 横向 7016×4961 px）/ 300 DPI / 150 DPI 离屏矢量高清重绘，并向 PNG 二进制头写入标准 pHYs 物理像素密度块（23622 px/m = 真 600 DPI），插进 Word / Photoshop / 投稿系统直接识别为 600 DPI；导出后立即释放大画布显存防卡死',
                '选择性输出与免打印一键复制：支持「整页 A4 专题图」「仅主地图框（无白边纯净插图）」「按需勾选元素（临时过滤不改画布）」三种范围，支持 PNG（可选透明背景）/ JPEG / WebP 下载及一键写入系统剪贴板直接 Ctrl+V 粘贴；在线瓦片合规开启 CORS 检测，遇到未开放 CORS 的瓦片源自动安全降级为纯净矢量底图并提示'
            ]
        },
        {
            v: 'v142', t: '新增第 19 节「独立地图布局与 A4 专题地图出图工作台」+ 全部 7 项自主优化挑战',
            pts: [
                '独立 5 区地图布局工作台（顶部工具栏 / 左侧制图设置 / 中间毫米级 A4 纸张 / 右侧元素管理 / 元素属性面板），悬浮球「数据与工具」组对称扩容至 20 钮（新增「专题出图」「A4预览」）；布局地图完全独立运行，退出后零损耗恢复原 WebGIS 视图与第 1~18 节全部功能',
                '3 种制图范围（当前视野 / 自定义矩形框选 / 指定 Polygon·MultiPolygon 含孔洞面要素）+ 3 种区域外显示（完整地图 / Mask 淡化 / Clip 区域外纯白裁剪），采用实时投影 evenodd 几何遮罩无损显示裁剪，绝不修改原始 GeoJSON',
                '全套自由排版制图元素（地图框双模式编辑/激活、标题、动态专题图例、真实纬度比例尺、指北针、数据来源、普通文本、图框）与全部 7 项挑战（对齐参考线、5mm 网格吸附、3 款指北针、图例单/双/横排、单/双线图框、元素锁定、简洁/学术双模板）+ 严格单页 A4 打印预览与 PDF 输出'
            ]
        },
        {
            v: 'v141', t: '修复「清除分析」残留区域汇总图层 + 全面升级 6 套材质包分级设色美学与图例色阶条',
            pts: [
                '根治「清除分析」残留：面板底部 `#sp-clear` 与悬浮球 `#btn-spatial-clear` 统一联动清除按位置选择、缓冲区、区域汇总图层与结果表、属性表临时距离列/高亮、图表联选状态及打开的 Popup，一键彻底归零',
                '全面升级 6 套材质包区域分级设色方案：纸笺主题升级国画青绿山水（竹青→苍绿→石绿→深黛青）冷暖互补告别暗沉泥棕；桃花/桂花/绿叶/玫瑰/夜间各配专属清透 5 档制图色阶（0 值极浅透明虚线边框不糊底图），右侧汇总表同步新增动态分级色阶图例条'
            ]
        },
        {
            v: 'v140', t: '全站去硬编码重构：任意地区导入数据自适应引擎（动态空间网格汇总 + 活跃图层智能感知）',
            pts: [
                '区域汇总彻底解除常德硬编码：新增「按当前点范围自动生成 3×3 / 2×2 空间网格」通用分区引擎，并支持弹窗内一键「+ 导入区域面 GeoJSON」；打开弹窗时自动感知当前可见点图层，若所选点位于常德以外（如长沙/武汉等任意城市）且尚未导入当地面图层，自动切到当地动态空间网格并聚焦视图，绝不再用常德边界去套外地数据',
                '全站去硬编码自适应：属性表、位置选择、缓冲区目标图层在内置常德层隐藏时自动切换至用户正在查看的导入图层；专题可视化目标下拉动态同步每个导入点文件；「复位」按钮优先聚焦当前可见数据范围；属性表/统计图/区域汇总导出文件名均动态跟随当前数据源命名，彻底移除写死的「常德_」前缀'
            ]
        },
        {
            v: 'v139', t: '新增第 18 节「按区域汇总设施要素」+ 进阶「选择面要素」+ 分级设色/排序表/Popup迷你柱状图（挑战 1~4）',
            pts: [
                '按区域汇总设施要素：悬浮球「分析」组新增「区域汇总」与「清除分析」（18 钮 2×9 全对称），右侧分析面板升级 5-Tab；弹窗动态列出所有原始点图层（多选，自动排除线/面/聚合/热力/临时图层）与 Polygon/MultiPolygon 面图层（支持导入区县 GeoJSON + 内置 6 个常德示范片区含零值测试区）及属性名称字段',
                '严格点面空间连接引擎：采用真实多边形边界与内孔洞/MultiPolygon 射线判定（杜绝外包盒近似），点落多区域优先内部、边界并列只计入靠前区域防重复统计，零值区域 100% 保留显示 0，且完全不受聚合/热力/缩放视图状态干扰',
                '分级设色与全链路联动（挑战 1~4 + 进阶 3）：地图按区域总数分级设色并标注数量，点击区域弹出带迷你柱状图的 Popup 且支持一键「按位置选择查看该区设施」交叉核查；汇总表支持点击表头多列排序、点击行定位高亮及导出 CSV；「按位置选择」同步新增「选择面要素」模式，支持直接点选已有面或区域面进行统计分析'
            ]
        },
        {
            v: 'v138', t: '修复全部隐藏与自建/导入图层统计同步、悬浮球展开层级遮挡、热力图缩放卡顿及重置参数失效',
            pts: [
                '根治「全部隐藏 / 全选」与导入图层不同步：`initAttrTable.syncLive` 与「全部隐藏/全选」统一同步刷新热力图与统计图表，全部隐藏后内置层、导入/自建层、热力图与统计图全部实时归零，不再残留旧统计',
                '根治悬浮球与右侧空间分析面板重叠遮挡导致的“看似卡死”：提升 `#map .toolbar.fab-open` 至 `z-index: 1320`，确保展开悬浮球始终位于所有浮起面板之上可自由点选',
                '根治热力图缩放/拖动卡顿：`SimpleHeatLayer` 升级为 1/3 降采样离屏渲染（GPU 硬件双线性平滑放大，像素循环量骤降 9 倍）+ `requestAnimationFrame` 合帧防抖 + `zoomstart` 平滑淡出，单帧重绘耗时降至 < 5ms',
                '修复热力图「重置参数」按钮点击无反应：修正重置顺序，先将默认参数（26px / 18px / 82% / 经典热力）写回滑块与下拉框，再即时重绘热力图'
            ]
        },
        {
            v: 'v137', t: '专题可视化（点聚合分级 / 热力图 / 标注开关）+ 三维度统计图表与地图/属性表双向联动（第 17 节 + 挑战 1~4 + 5 项超越优化）',
            pts: [
                '右侧空间与专题分析面板升级为 4-Tab 统一整合（位置选择 / 缓冲区 / 专题图 / 统计图），桌面悬浮球对称扩容至 16 钮（2×8 无落单）',
                '专题可视化三态严格互斥（普通点 / 聚合点 / 热力图），支持按全部/学校/医院/景点/自建点筛选；聚合点升级 4 档分级符号并新增悬浮构成预览；独立 Canvas 热力图层支持经典/Viridis/主题 3 套科学色带、半径/模糊度/不透明度实时滑块、渐变色阶图例条与缩放半径补偿；新增毫秒级无重绘「地图标注总开关」',
                '统计图表优先使用 ECharts（离线自动无缝降级为交互式原生 SVG），支持「按类型 / 按区域 / 按距离段」三维度与柱状图/饼图切换、全 6 套材质包动态主题化及一键导出高清 PNG；点击图表类别仅在当前查询结果范围内联动地图高亮与属性表选中，严格满足 图表选中数 = 地图高亮数 = 属性表选中数，并支持一键定位、导出该类与清除图表筛选'
            ]
        },
        {
            v: 'v136', t: '新增空间分析：按位置选择（矩形/圆/多边形）+ 缓冲区与周边查询（第 16 节 + 挑战 1~3）',
            pts: [
                '按位置选择：支持在地图拖拽矩形、拖拽圆形（真实球面距离）、点击绘制任意多边形（射线法 + 边界容差精准判定，杜绝凹多边形外包盒误选），选择结果自动高亮并联动底部属性表；支持目标图层切换与数据变动自动重算',
                '缓冲区与周边查询：支持地图点击设中心、点击已有设施自动吸附、单点/多中心叠加、或直接复用属性表当前选中行作为中心点；内置 100m / 500m / 1km / 2km 快捷半径与 m/km 切换，改半径即时重绘并刷新结果；属性表自动附加临时「距离」列并按数值由近到远排序，支持 v134 自定义导出携带距离字段',
                '统计卡片与全系统衔接：分析面板可拖拽、可折叠、全 6 套材质包与液态玻璃同步；统计卡实时展示半径、命中数、可点击直达定位的最近设施与最远设施；空间分析临时图层与业务数据/本地存储/全局导出完全隔离，并与测距/测面/打点/编辑严格模式互斥'
            ]
        },
        {
            v: 'v135', t: '悬浮球展开/收起过渡动画重构（纯 GPU 双阶段缩放淡入淡出 + 清除纸笺方补丁残影）',
            pts: [
                '根治收起瞬间「拉扁长胶囊」残影：移除 `.toolbar` 上导致每帧重排的 `width/height/border-radius` 过渡（此前 `height:auto` 0ms 坍缩为 56px 而 `width` 200ms 慢缩形成 224×56 扁香肠），改为按停靠边自适应 `transform-origin` 的纯 GPU `transform + opacity` 两阶段动画（展开 `fabPanelIn` 180ms；收起先完整淡出收回 130ms 再正圆球回弹归位 150ms），支持快速连点零卡死',
                '根治纸笺主题折叠态「左方右圆」米白方补丁：锁定 `#fab:not(.fab-open) #fab-trigger` 在所有材质包下均保持纯透明无边框，不再被纸笺 `.toolbar button` 通用规则覆盖'
            ]
        },
        {
            v: 'v134', t: '属性表自定义导出弹窗 + Shift / Ctrl / Ctrl+A / 方向键专业多选体系',
            pts: [
                '「导出选中」升级为交互式自定义配置弹窗：支持自定义文件名（非法字符自动清洗）、导出格式切换（GeoJSON 含几何 / CSV UTF-8 BOM 表格）、坐标系转换（GCJ-02 原坐标 / WGS-84 实时纠偏适配 QGIS/OSM）以及按需勾选导出字段',
                '属性表引入专业多选与快捷键体系：支持普通单击定位（防误删仅显示选中集）、Shift 跨行范围连选、Ctrl / ⌘ 单行反选追加、Ctrl+A / ⌘+A 一键全选当前结果、↑ / ↓ 方向键上下移动（配合 Shift 连续扩选）、Enter 定位开卡及两段式 Esc（先清选中再关抽屉）；表格行开启 user-select:none 彻底告别 Shift 划蓝文本干扰'
            ]
        },
        {
            v: 'v133', t: '属性表四周贴边无缝衔接 + 根治鼠标滚轮无法向下滑动（阻断 Leaflet 拦截）',
            pts: [
                '根治属性表无法用鼠标滚轮向下滑动：`initPanelGuard` 接入 `L.DomEvent.disableScrollPropagation` 并阻断 `wheel` / `mousewheel` / `DOMMouseScroll` 事件向底图冒泡，避免 Leaflet 拦截 `preventDefault()` 并误缩放地图；`.attr-table-wrap` 巩固 `flex: 1 1 0%` 弹性滚动区高度',
                '属性表四周无缝贴边衔接：桌面端左右底改为 `0` 贴紧左侧边栏右界与地图右侧/底边（玻璃与夜间保留顶部 14px 圆角、纸笺贴边 0 圆角 1px 墨线顶边）；移动端左右 `0` 贴边并与底部导航 `#mobile-nav` 紧邻衔接'
            ]
        },
        {
            v: 'v132', t: '属性表衍生能力闭环 + 虚拟滚动与闭态零重绘 + 全材质/玻璃四维同步',
            pts: [
                '衍生功能完善：属性表新增「定位选中」（自动 fitBounds 并避让底部抽屉）、「导出选中」（当前筛选结果导出为 GCJ-02 标准 GeoJSON）、查询值输入框智能候选（<datalist> 按当前字段频次推荐），以及地图点位与表格行反向滚动聚焦高亮',
                '性能衔接：引入 33px 固定行高轻量虚拟滚动窗口（千行以下滚动区恒定仅挂载可见切片行）；属性表关闭态切换材质或轮播实现零 DOM 重绘（仅记录 dirty 与选中清理）；开态切换材质原地更新圆点与高亮色不重建表格；行选态增量切换、高度拖拽走 rAF 节流',
                '全材质与玻璃滑杆联动：彻底消除属性表残留硬编码梅红，改用 --accent / --accent-soft + color-mix() 同步桃花/桂花/绿叶/玫瑰四包；#attr-panel 接入玻璃透明度/模糊/高光/阴影四维变量，高对比夜间实底与纸笺直角宋体墨棕同步完善'
            ]
        },
        {
            v: 'v131', t: '第 15 节属性表与按属性选择 + 挑战 1-4 + 悬浮球 12 钮全对称布局',
            pts: [
                '属性表（课程第 15 节）：支持各内置图层、导入/自建图层（按文件/地类）以及「公共设施总表」（学校/医院/景点 + 自建点，初始 558 条）查看；表格点击行自动定位并散开聚合弹出详情卡',
                '按属性选择（AND 多条件）：支持字段（名称/类型/细类/区域/地址/备注/来源）× 运算符（等于/包含/不等于）多条件与组合，中英文同义类型自动匹配（医院↔hospital 等）；选中记录在地图用独立高亮层实时圈显（聚合状态下同样可见），支持「仅显示选中」与「清除选择」',
                '四项进阶挑战全部落地：① 顶部拖动手柄拖拽调整属性表高度（自动上抬底部控件并持久记忆）；② 标题栏一键折叠最小化；③ 点击任意表头升序/降序中文自然排序；④ 列显隐控制弹窗自由开关字段',
                '实时联动与对称桌面交互：绘制、编辑、导入、删点、删层、显隐、底图纠偏及主题切换后属性表行与高亮自动重绘对齐；保留桌面悬浮球 + 手机底部导航布局，悬浮球收紧为 3 组 × 4 钮（12 钮零落单）全对称网格'
            ]
        },
        {
            v: 'v130', t: '根治玻璃点击/拖动透明度清晰度跳变 + 全局材质动效收敛 + 12 处功能逻辑自洽修复',
            pts: [
                '非纸笺材质设置面板点击/拖动透明度清晰度跳变根治：① 移除 v92 挂在玻璃面板上的 3 层 filter:drop-shadow 与遗留侧栏 SVG 位移滤镜，消除 filter + backdrop-filter 离屏纹理冲突；② 全站移除 transition: backdrop-filter 与 forceBackdropResample 强清重采样；③ 交互期降载不再用 * 清零全屏磨砂（改只暂停装饰粒子/呼吸动画）；④ 拖拽改为直接更新 left/top，告别松手 GPU 层切换跳变',
                '全局材质与动效收敛：统一白天四包浮起卡片玻璃底座与顶部轻盈高光；全站去除 3D 歪斜与果冻回弹动画，收紧为 160–200ms 短过渡；修复悬浮球涟漪环双偏移偏心 26px 与九层 box-shadow 重绘，保留桌面悬浮球 + 手机底部导航双轨布局',
                '功能逻辑自洽修复（含第 14 节一致性）：① 修复搜索结果点击内置 POI 只定位不弹详情卡（补走 openPwCard）；② 统一自建要素跨底图坐标系（绘制经 fromMapLatLng 规范存 GCJ-02，切 OSM/卫星时同步重绘对齐）；③ 重导入自动比对内置与自建要素指纹，重复数据跳过并明确提示；④ 清理无效界面字号滑杆、修复高级玻璃滑杆刷新被重置与日夜地板同步、补齐浮起面板互斥与 Esc 关闭'
            ]
        },
        {
            v: 'v129', t: '浮起卡片玻璃对齐 ippure + 面板标题栏可拖拽 + 修复点击/拖地图时磨砂跳变',
            pts: [
                '浮起卡片玻璃对齐 ippure 主卡：面板乳白底色系数提至 1.0、边框细化为 1px 半透白，外柔影改为近距 0 1px 3px + 远距 0 10px 30px 双层浮起投影；磨砂模糊基线 8→10px；玻璃四维滑杆（强度/饱和/高光/阴影）联动保持不变',
                '面板拖拽补齐：导出图层、图例、测量记录三个浮起卡片接入既有拖拽机制——按住标题栏即可把卡片拖到地图任意位置，位置持久化到本地；把手 move 光标、触摸 touch-action:none 防地图/页面滚动抢占；关闭钮与动作按钮不触发拖拽',
                '修复「点设置卡片 / 拖动地图时面板透明度、模糊感跳变」：① 移除点击面板即临时剥离磨砂的 anim-nobf 触发，点击全程玻璃恒定；② 地图交互期（拖动/缩放）全局降载豁免浮起卡片——拖地图期间面板保留自身磨砂，不再瞬间变透或变实；常驻标题栏/侧栏/悬浮球/花瓣装饰仍按 v123 减负保帧率',
                '纸笺（宣纸）包补齐导出/记录面板的纸底直角墨棕分支；夜间实底深字与纸笺风格未受影响；左侧常驻图层栏质感保持恒定'
            ]
        },
        {
            v: 'v128', t: '导出配置面板（选图层/地类/命名）+ 借鉴 ippure 透明通栏导航与字体层级',
            pts: [
                '导出配置面板：图层管理「导出」打开可交互配置——内置图层 + 我的图层（文件→地类两级）勾选树，组头三态全选/半选/全不选；按地类筛选导出，自定义文件名（非法字符清洗、空名回默认、自动补 .geojson），含隐藏层开关，底部实时计数（内置/我的分列）；借鉴 QGIS「Save Features As」与 Leaflet 图层树三态惯例',
                '导航栏透明化（参考 ippure.com）：白天四包标题栏去掉主题色渐变重磨砂与顶部高光/纹理，改为浅白半透通栏 + 深色文字 + 细分割线；菜单钮、版本号标签、日志关闭钮统一为浅灰底 + 细边框 + 11px 圆角；logo 与强调点取各包主题 accent 色',
                '字体与字阶对齐 ippure：字体栈调整为 Inter / PingFang SC / Noto Sans SC 顺序；标题 16px/600、作者与副标题次级灰；更新日志抽屉头同步浅底深字',
                '夜间模式标题栏保持近实色深底亮字，版本号标签补深底亮边亮字；纸笺（宣纸）包按约定保持原有直角宋体墨棕风格，未改动；浮起面板玻璃体系与左侧常驻图层栏质感不变'
            ]
        },
        {
            v: 'v126', t: '导出覆盖内置+我的图层 + 分组三态全选/全隐 + 自建点材质随主题完整联动',
            pts: [
                '导出范围自洽化：图层管理面板新增「导出」，汇总内置未删采集层 + 自建/导入要素为一个 GeoJSON，properties.source 标注「内置 / 文件名」，counts 分别计数；隐藏层仍导出，已整层删除的层不含；打点面板原「导出」保留，仅导我的图层',
                '全选 / 全部隐藏扩到全部存在图层：跳过已删除的空内置层；内置组、我的图层组各加三态组头勾选框（全勾 / 横线半选 / 全不选），点组头批量切换整组；全局按钮按当前勾选态动态禁用（全勾时禁全选、全隐时禁全隐、无存在层时禁用），导入 / 删除 / 清空后自动刷新',
                '自建/导入点材质完整跟随主题：切材质包后重绘自建层与侧栏列表，学校/医院/景点/道路四类取刷新后的主题变量色；兜底类型（设施点/公交站/公园/自定区域）纳入 --cf-* 主题变量，白天/夜间/纸笺三套配色，设施点改青蓝避开学校蓝，不再写死原色',
                '根因修复：此前切材质包只重绘内置层，自建/导入的点线面与侧栏圆点停留在旧主题快照；兜底类型颜色写死 hex，夜间/纸笺下也不随包变化'
            ]
        },
        {
            v: 'v125', t: '流畅性加固（Canvas 渲染 + 去玻璃嵌套）+ 列表地图双向联动 + 提示一致性',
            pts: [
                '矢量线 / 面 / 圆标记默认切到 Canvas 后端渲染（Leaflet 官方 FAQ 建议）：不再每条线、每个圆占一个 SVG 节点，多点矢量场景减少 DOM 节点数；内置设施点仍是图标 DOM 标记，弹窗与标签不受影响',
                '列表 ↔ 地图双向联动：搜索结果行悬停时地图上对应点临时放大描边；在地图上点开某点，若搜索列表可见同名项会滚动定位并高亮；聚合态下先散开 / 放大到该点再开详情卡（此前聚合包裹时直接开弹窗无效）',
                '视觉令牌收敛：提取圆角 / 字阶令牌（大卡 12、行与中组件 9、小标签 8；标题 14 / 正文 13 / 辅助 11），面板标题 14.5px 对齐到 14px，两处 13px 圆角对齐到 12px；不改既有材质色板，纸笺仍为 2px 直角',
                '提示一致性修复：错误提示的样式类名此前 JS 写 err、CSS 找 error，导致报错 toast 一直没变红；现已对齐，并补齐夜间（浅红字 + 暗红底）与纸笺（墨红字 + 细红边）的错误态；两处空态字号统一到辅助级',
                '消除玻璃套玻璃：标题栏整块磨砂内部的菜单钮、版本标签不再二次 blur，复用父级已磨砂背景；全量补上「减少动态效果」系统偏好的动画降级（脉冲 / 花瓣 / 弹卡 / 淡入在该偏好下近乎瞬时）',
                '大数据预留：自建要素超过 60 个时，常驻地名标签自动降级为悬停提示，避免每条常驻一个标签 DOM 撑爆覆盖层；批量重绘仍是先清旧标签与图层再一次性重建'
            ]
        },
        {
            v: 'v124', t: '纸笺详情卡归位 + 内置点多选（不弹卡、可预览）',
            pts: [
                '纸笺材质下的设施点详情卡补齐：纸底 + 直角 2px + 宋体 + 墨棕字，标题左侧竖线压成墨棕细线，关闭钮改直角描边方钮——此前 .pw-box 只有「白天玻璃 / 夜间深色」两条分支，纸笺从未被覆盖',
                '内置设施点支持 Shift / Ctrl / ⌘ 点选多选（原来只有自建要素能多选，内置点走 Leaflet 默认弹窗，卡片必弹且无法追加）',
                '多选态下点击不再弹卡：卡片只在你单击单个点时才开，避免半屏被挡住；手机上没法按 Shift，已进入多选后普通点击同样按追加/取消处理',
                '多选有实时预览：未选中的点淡到 34% 并降饱和，选中的保持原样并置顶；底部出现「已选 N 个点 · 学校 3 · 医院 2」选择条，带「删除选中」「取消」',
                'Esc 清空、Delete / Backspace 删除选中（与自建要素同一套快捷键），批量删除一次确认、逐条记进 cd_poi_gone，仍可一键恢复',
                '内置点多选与自建要素多选互斥：进一边会清掉另一边，底部只留一条选择条，不再两条叠在一起'
            ]
        },
        {
            v: 'v123', t: '极致流畅：玻璃族背景模糊收敛 + 交互期降载',
            pts: [
                '定位「除纸笺外其他材质包都卡」的真因：玻璃族全屏 31 个背景模糊元素、覆盖约 78 万像素（占满屏六成），纸笺只有 5 个约 1 万像素——同一个拖动动作，玻璃族要逐帧重采样六成屏幕，纸笺几乎不采样，这就是两者手感差一档的来源',
                '背景模糊半径全面收敛：设置面板 20→10px、详情面板 18→10px、浮动卡片 26→11px、移动端 18→8px，滑杆厚段上限 30→16px；模糊层数不变，但每层成本随半径平方下降，观感仍是一块玻璃不是一块塑料',
                '地图交互期（拖动/缩放开始 → 停手 240ms）全局关闭背景模糊：运动中人眼辨不出磨砂，停手那一刻玻璃质感原样回来；实测交互态三种材质全部 60fps（优化前桃花静止 2.9fps、纸笺 8.5fps、夜间 7.9fps）',
                '折射减一层：侧栏与设置面板本体的整块 SVG 位移滤镜（feTurbulence + feDisplacementMap，每帧整块离屏重算）撤掉，只留高光位移层——面板边缘的液态折光还在，但不再为整块内容付滤镜账',
                '道路标签气泡去掉浮层模糊（自身实底已够清晰）；夜间瓦片的亮度滤镜改为交互期临时关闭，静止时照旧暗化',
                '飘落层的 will-change 从常驻改为「飘落开启时」才申请，关闭飘落不再白占 25 个合成层'
            ]
        },
        {
            v: 'v122', t: '图层管理重构成文件级图层树 + 地物点多选与快捷键',
            pts: [
                '导入图层不再归并成「我的·学校」这类自建分类：图层管理改为「导入文件 → 地类」两级，文件行直接显示文件名（如「长沙地物点示例」），地类子行缩进挂在文件下面',
                '文件行勾选框 = 该文件全部地类的批量开关，部分隐藏时进入半选态；地类子行只管自己的「文件|地类」这一对，显隐只有这一个真源，不再出现文件勾着而子类全关的矛盾态',
                '两级各带一个 ×：删文件 = 移除该文件下全部地物点，删地类 = 只移除该文件下的这一类；删完图层行、搜索下拉、图例与点数同步清理',
                '「我的图层」标题右侧给出总账（N 个文件 · M 个要素），每行继续标地区归属，长沙数据导入后文件行与三个地类子行一律标「外地」',
                'Shift 点击地图要素 = 追加 / 取消多选；Ctrl（⌘）+A 全选当前可见要素（超过 300 个先提示收起分类），Esc 清空，Delete / Backspace 删除选中，输入框聚焦时不响应',
                '多选有实时预览：未选中要素淡到 45% 退成背景，选中项保持原样跳出来；地图底部出现选择条，实时报「已选 N 个」与地类分布（学校 4 · 医院 2 · 景点 3），旁边就是「删除选中」「取消」',
                '批量删除一次确认、逐条过编辑权限校验，被锁要素计数提示而不是顺手删掉；内置图层与导入图层加了分组标题（内置图层 · 常德 / 我的图层），两组不再交叉',
                '文件行勾选框接入与内置图层同一套控件皮肤（玻璃圆角 4、纸笺直角 1），纸包与夜间各自适配，消掉浏览器默认复选框的毛边'
            ]
        },
        {
            v: 'v121', t: '更新日志弹层按材质分道 + 条目排版重做',
            pts: [
                '纸笺材质下的日志头不再沿用桃花粉渐变：改纸底 + 墨棕细线 + 宋体标题，与侧栏面板、纸片按钮同一套语言',
                '纸笺下关闭按钮改 24×24 直角细描边方钮（原来是白色半透玻璃圆钮，hover 还在旋转），hover 只换纸底色不旋转',
                '纸笺下版本号标签由粉红胶囊改为墨棕描边方片（直角 2px、白底、宋体），与纸包其他标签同族；玻璃包仍保留胶囊',
                '条目正文去掉「· 」文本前缀，改为小圆点 + 悬挂缩进，换行后的文字与首行左缘对齐，长条目不再顶格散开',
                '行内圆角与外壳圆角对齐同族（纸 3/2、玻璃 22/12），hover 取消放大位移，只提亮底色 —— 不再出现「外壳直角、内部大圆角」的椅子现象',
                '滚动条改为 6px 细轨（纸包墨棕 26%、玻璃中性色），不贴内边距边缘，滚动轨道透明；底部统计行加分隔线与纸包宋体字距'
            ]
        },
        {
            v: 'v120', t: '长沙跨区域数据导入实测 + 「XX医院」同义词补齐',
            pts: [
                '用长沙 9 个地物点（湖南大学 / 中南大学 / 湘雅医院 / 岳麓山 等）走完整文件导入链路实测：读取提示 → FileReader → 类型归并 → 图层行动态生成 → 自动定位到数据范围，全流程一次通过',
                '补齐「医院」包含匹配：三甲医院 / 人民医院 / 口腔医院 等归入「医院」这一行，导入 9 个长沙要素由 4 类收敛为 3 类（学校 4 / 医院 2 / 景点 3）',
                '地区归属在真实跨区域数据上得到确认：9 个点全部落在常德市域框外，分类行一律标「外地」，与标题「图层管理·常德」并存不冲突',
                '图层开关与删类在异地数据上复验：取消「学校」地图标签 9→5、勾回 9；点 × 删「医院」后行消失、地图少 1 点、「我的·医院」同步从搜索下拉移除；搜「岳麓山」命中「我的景点」',
                '自建要素配色对齐内置图层：导入归并出的学校 / 医院 / 景点 / 道路直接取 --school / --hospital / --scenic / --road，侧栏三行圆点与地图点位不再统一落进紫色兜底色（原来三行同色，同是学校却两个颜色）'
            ]
        },
        {
            v: 'v119', t: '悬浮球展开面板重做 + 导入图层类型归并与地区归属 + 面板流畅性收紧',
            pts: [
                '展开面板从 180px / 84px 按钮 / 11px 字重排为 224px / 98×42 按钮 / 11.5px 单行，字号与尺寸同步放大，「我的位置」「清除测量」不再折行',
                '按钮圆角 8、面板圆角 16（2:1 同族），不用无关圆角值，消掉原来的"方块拼贴"感',
                '新增分组标题「视图 / 测量 / 要素」横跨两列，字距 .16em + 细线分隔，11 个功能钮有了结构层次',
                '三材质分别适配：玻璃面板 blur 降到 10px 换流畅；纸笺改纸面 + 直角 + 无 blur；夜间转实色深底并关闭 blur',
                '展开/收起过渡由 0.22s 弹簧收紧为 0.18s 无回弹曲线，减少整块重排的拖沓感',
                '导入外部数据先归一同义类型（高校/大学/学院→学校，卫生院/诊所→医院，景区/风景名胜→景点，公路/主干道→道路），图层列表不再被同义类型撑散',
                '图层管理标题显示本站归属「常德」；导入生成的分类行按坐标判定标出「常德 / 常德+外 / 外地」徽标，行名去掉「我的·」前缀与「导入」小标签，名称不再被挤成省略号',
                '「图例」拉成两列通栏收口，消掉双列布局里必然落单的半行空白；折叠态同步隐藏分组标题，玻璃球里不再露出「视图 / 测量 / 要素」'
            ]
        },
        {
            v: 'v118', t: '删除单个地物点：点位信息卡内「删除此点」+ 坐标指纹记忆 + 一键恢复已删点位',
            pts: [
                '点击任意学校 / 医院 / 景点点位，信息卡底部新增「删除此点」——只删这一个要素，所属图层的其它点照旧显示',
                '被删点位按坐标指纹记进 cd_poi_gone，刷新后不再出现；视野计数与搜索结果同时更新，图层本身保留',
                '图层管理区下方新增「恢复已删点位（n）」，一次找回全部单点删除；与整层删除互不干扰（整层删除优先）',
                '删除前二次确认，文案写明只删这一个点、图层保留、可一键还原；删除后关闭弹窗并提示点位名称',
                '图层列表折叠时恢复按钮随列表一起收起'
            ]
        },
        {
            v: 'v117', t: '第 13 节收尾：图层列表可拖拽排序 + 折叠 + 删除后搜索/图例同步 + 导入复活已删图层 + 导入进度提示',
            pts: [
                '图层排序可拖拽（挑战 2）：内置图层行与「我的·」动态行都能按住拖动，松手即记住顺序（cd_layer_order / cd_cf_order），刷新后按记忆顺序排列',
                '图层列表可折叠（挑战 5）：图层管理标题右侧新增 ▾ / ▸ 折叠按钮，收起后只留标题，状态存 cd_layer_fold，刷新保持',
                '删除整层后搜索类型与图例同步消失：被删类型的 option 置灰隐藏、图例行隐藏，恢复后一并还原（笔记验收 7）',
                '再次导入已删类型会自动把该内置图层复活（从缓存数据重建、勾选框打勾、恢复按钮随之收起），不必手动恢复（笔记验收 8）',
                '导入类型不再受白名单限制：按 GeoJSON 里自带的 kind 字段直接成层（任意业务类型都能生成图层行）',
                '导入读取阶段先提示「正在读取 文件名 …（KB）」，读取失败给红字提示（挑战 4 的加载进度）',
                '整层删除的确认文案改为「将删除该图层及其全部要素（共 n 个）」，并说明会一并清掉视野计数、搜索结果与图例'
            ]
        },
        {
            v: 'v115', t: '显示系统改造：玻璃锚点重定 + 恢复默认单一入口 + 点位形状语义化 + Inter 自托管 + 夜间底图暗化',
            pts: [
                '玻璃锚点：轻薄端不再被硬抬 alpha（旧逻辑 blur<3 就把 alpha 抬到 60，越薄越不透），薄段改为低模糊高边光',
                '「恢复默认设置」收成单一入口 applyGlassPreset(35)：滑杆读数、CSS 变量、cd_glass72 存档一次对齐，不再「滑杆不动质感变」',
                '侧栏改固定令牌 --sb-*，不随玻璃滑杆漂移；面板四层边缘（左上受光/右下压暗/冷折射暗边/柔投影）+ 22° 镜面扫光',
                '地物点改 SVG 形状语义化：学校方块+书页、医院方块+十字、景点四瓣花；聚合气泡改玻璃胶囊',
                '字体：西文自托管 Inter + 中文自托管 Noto Sans SC（首版只换 Inter，它仅覆盖拉丁字母、满屏中文全部回落系统字体，这就是「一点变化都没有」的真因）；标题 13→14.5px、说明 12→12.5px、全站字距 .012em、字重收敛 400/500/600',
                '夜间底图实测压暗 46%：瓦片级滤镜 + 深色容器混色，点位与面板保持原亮度']
        },
        { v: 'v36', t: '道路数据重构', pts: ['14 条主干道线要素重建（路口锚点 + 步行描线）', '弯道圆弧平滑、34/34 交叉口拓扑校验通过', '去抖动、无锯齿，拒绝横冲直撞的折线'] },
        { v: 'v38', t: '定位技术开源化', pts: ['告别单一闭源方案，转向 OSM 开源体系', '定位精度问题开启根治之路'] },
        { v: 'v39', t: '全开源迁移', pts: ['Leaflet + OSM 底图，坐标动态转换', '不再受制于单一地图源'] },
        { v: 'v40', t: 'UI 全面升级', pts: ['玻璃质感界面 + 动态图例', '图层要素显示重构'] },
        { v: 'v41', t: '底图多源 + Liquid Glass', pts: ['高德 / OSM 双源平滑切换', '毛玻璃材质重写'] },
        { v: 'v42', t: '显示精修', pts: ['道路显示优化、玻璃原色还原', '气泡分类着色'] },
        { v: 'v43', t: '双坐标体系', pts: ['高德 + OSM 综合底图，坐标动态换算', '两套坐标系共存互转'] },
        { v: 'v45', t: '坐标彻底修复', pts: ['GCJ-02 统一口径，点位 1 米级准确', '多端显示不再错位'] },
        { v: 'v46', t: '底图稳定', pts: ['平滑切换 + 缩放上限 18', '不再进入空白世界'] },
        { v: 'v47', t: '玻璃滑块', pts: ['玻璃质感滑动调节', '透明度 / 模糊 / 饱和自由掌控'] },
        { v: 'v48', t: '打点系统 + 底图锁定', pts: ['手选底图不再自动跳变', '街道打点替代绘制'] },
        { v: 'v49', t: '点库同名替代', pts: ['用户打点道路优先显示', '跨设备数据同步'] },
        { v: 'v50', t: '打点工具完善', pts: ['Ctrl+Z 撤销 / 拖动 / 编辑', '工具链完整化'] },
        { v: 'v51', t: '草稿清理', pts: ['完成自动清空草稿', '交互手感优化'] },
        { v: 'v52', t: '点击隔离', pts: ['打点 / 测距误触修复', '浮层事件全隔离'] },
        { v: 'v53', t: '柳叶大道入库', pts: ['用户绘制 4.152km 同名替代', '多端适配规范确立'] },
        { v: 'v54', t: '材质包系统上线', pts: ['桂花 / 绿叶 / 玫瑰首套材质', '飘落节律调节 + 工具栏重构'] },
        { v: 'v55', t: '主题化 + 桃花包', pts: ['手机崩溃紧急修复', 'body 级主题联动 + 桃花默认包'] },
        { v: 'v56', t: '夜间模式 + 自我审核', pts: ['夜间材质包（地图同变暗）', '自我审核 skill + 桂花四瓣花'] },
        { v: 'v57', t: '材质联动深化', pts: ['夜间文字修复、符号随包变色', '综合轮播上线'] },
        { v: 'v58', t: '区分度与丝滑', pts: ['设施四色区分度回归', '粒子池化 + 0.7s 平滑过渡'] },
        { v: 'v59', t: '视觉语言统一', pts: ['logo 形状随材质、图例联动', '玻璃面板深色适配'] },
        { v: 'v60', t: '版本更新日志 + 灵动倾斜', pts: ['点击版本号打开更新日志（回顾全部版本）', '高透光泽玻璃卡片 + 果冻动画 + 随材质包', '工具栏按钮 3D 倾斜 + 顶部高光扫过'] },
        { v: 'v61', t: '胶囊质感 + 布局修复', pts: ['版本号改回椭圆玻璃胶囊（渐变 + 内高光 + 毛玻璃）', '修复 CSS 结构问题导致的地图 / 工具栏不显示'] },
        { v: 'v62', t: '地图回归 + 日志完善', pts: ['修复多余花括号导致的布局崩溃，地图 / 工具栏恢复显示', '更新日志收录 v60 / v61 版本'] },
        { v: 'v63', t: '手机端体验优化', pts: ['标题栏名字与版本号不再重叠', '缩放键移到右下角贴底、比例尺底部居中', '菜单按钮可见性与点击稳定性加固'] },
        { v: 'v64', t: '菜单按钮彻底修复', pts: ['修复 v63 推送时 CSS/JS 版本号漏升导致旧缓存', '菜单按钮四层加固：display!important + z-index + JS 强制显示 + pointerdown 兜底'] },
        { v: 'v65', t: '全端菜单按钮', pts: ['所有屏幕显示汉堡菜单按钮', '桌面端点击折叠 / 展开侧边栏，地图自动占满'] },
        { v: 'v66', t: '操作手感全面优化', pts: ['缩小限制放宽到全球（minZoom 9→3）', '桌面折叠改为平滑宽度动画，不再生硬', '缩放键防抖 320ms，手机端不再卡顿连跳', '菜单按钮 document 捕获级兜底，任何环境点击必触发', '手机端比例尺改绝对定位固定在底部中间，不再消失'] },
        { v: 'v67', t: '悬浮球工具栏 + 测量修复', pts: ['右侧工具栏改为果冻质感悬浮球，点击扇形展开 + 弹性动画', '按钮点击果冻回弹 + 高光扫过，夜间深色果冻适配', '测距/测面修复：双击结束不再多加点，手机端新增「完成测量」按钮', '标题栏层级提升（z-index 2000）防被遮挡', '菜单按钮新增 touchstart 兜底，真实手机触摸必触发', '比例尺移到左下角（不再被缩放键遮挡）'] },
        { v: 'v68', t: '右侧常驻功能区（不折叠）', pts: ['回退悬浮球折叠设计：右侧改为常驻竖排玻璃面板，10 个功能按钮一屏全显', '按钮为矩形横排（图标 + 文字），hover 高光扫过 + 点击果冻回弹', '桌面端 88px 宽面板，手机端自动收窄为图标窄条（不占地图）', '夜间模式深色玻璃面板适配'] },
        { v: 'v69', t: 'Apple 式高透重构', pts: ['右侧功能区改为 56px 纯图标果冻胶囊面板（杜绝文字截断），按钮 44px 图标 20px', '按钮 hover / 触摸一次弹性跳跃（上移 7px 回弹）+ 按压果冻压缩，transform 硬件加速', '侧边栏玻璃拟态（毛玻璃 + 高光边缘 + 柔和阴影），折叠动画结束后防抖重绘地图', '菜单按钮热区扩至 48×48 与标题栏居中对齐', '比例尺重构为 Apple 玻璃组件（桌面 150px / 手机 100px，米公里自动切换）', '测量卡片改高透玻璃（白底深字 + 细描边），完成按钮柔和绿色，清除按钮中性灰', '全局低饱和玻璃语言：面板 / 缩放键统一高透圆角，夜间模式全套深色玻璃'] },
        { v: 'v70', t: '悬浮球 + 玻璃液体调节', pts: ['右侧功能区升级为 Apple 悬浮球：点击展开果冻列表，按钮依次弹性弹出；再点/点外收起；手机端保持常驻窄条', '悬浮球与放大缩小键分离：缩放键独立玻璃胶囊，移到悬浮球下方保持间距', '按钮 hover 上浮 9px 回弹 + 按鼠标靠近方向左右倾斜 2-5° + 液态光泽扫过 + 按压压缩', 'hover 显示玻璃 tooltip 文字标签（定位/复位/测距/测面等），离开消失', '侧边栏三个面板统一关闭按钮（圆形 ×，hover 放大旋转 + 压缩反馈），可逐一面板关闭并一键恢复', '测量结果卡片非常驻：清除/切换工具/关闭即自动隐藏，关闭按钮 ×', '设置新增 glassliquid 调节：液态光泽 / 阴影强度 / 反射高光滑杆，全面板实时预览', '测量完成保留双击 + 绿色完成按钮双触发'] },
        { v: 'v71', t: '悬浮球拖拽 + 全量液态玻璃', pts: ['悬浮球支持长按拖拽（桌面鼠标 / 手机手指），松手果冻吸附最近边缘，位置持久化记忆', '智能自适应展开方向：停靠左/右边缘竖向展开，停靠上/下边缘横向展开，自动避让缩放控件', '外部收起防误触：展开动画未完成不收起 + 200ms 延时 + 面板附近点击不收起，面板内新增收起按钮', '移动端窄条可点击展开详情：图标旁同步显示精简文字标签，不再纯图标盲操作', '全 UI 液态玻璃统一层：磨砂基底 + 内高光 + 细描边 + 外阴影全由 CSS 变量管控', '设置面板滑杆重构：磨砂模糊度 / 面板透明度 / 边框高光强度 / 阴影柔和度，滑杆 rAF 节流', '可读性边界保护：低模糊度自动提升背景不透明度，避免文字不可读', '新增液态折射增强开关：SVG 位移滤镜仅作用于侧边栏与设置面板，桌面默认开、移动端自动关', '清除测量全链路清零 + 切换底图/关闭面板/关闭设置自动隐藏测量卡', '移动端动效降幅：弹性上浮 4px、按压 0.97，渐进增强保性能'] },
        { v: 'v72', t: '玻璃单轴调节 + 交互误触修复', pts: ['玻璃质感改为 Apple 式单轴主滑杆：0-100% 预设联动磨砂模糊 / 面板透明 / 边框高光 / 阴影柔和 4 维变量，轻薄半透→中等通透→厚重磨砂连续渐变，调节差异显著', '高级设置折叠区：默认收起，展开可微调 4 项细分参数，与主滑杆双向联动（拖主滑杆同步高级值，微调高级参数自动反推主滑杆强度）', '液态折射增强落地：SVG 位移滤镜 + 错位折射层叠加，开启前后视觉差异明确，仅作用于侧边栏与设置面板', '全玻璃组件统一复用同一套 CSS 变量，单滑杆调节全量同步，杜绝质感脱节', '面板点击穿透修复：设置 / 底图 / 测量等玻璃弹层点击空白不再触发地图点位选择', '取消悬浮球「点击外部自动关闭」：仅面板收起按钮 / 再次点击球体收起，彻底解决误收起', '设置面板仅通过右上角 × / 再点设置按钮关闭，不随悬浮球收起自动关闭', '竖向停靠展开升级：按钮改胶囊长条「图标+文字」直显，48px 触控高，缩放组独立物理分离', '横向停靠保持纯图标 + hover tooltip，拖拽吸附与持久化保留'] },
        { v: 'v73', t: '定向修复：弹窗关闭 / 折射偏转 / 悬浮球中点吸附', pts: ['更新日志关闭按钮修复：click + touchstart 双端直接绑定（不再依赖冒泡委托），弹出层 z-index 提升至全局顶级 2000，关闭 0.25s 平滑淡出 + 轻微缩放，无残留无遗留', '液态折射偏转修复：设置面板滤镜从面板本体移到 .settings-inner 外包盒并预留 8px 滤镜安全边距，滤镜仅作用视觉层不影响定位盒模型，开启折射面板位置不漂移、文字不错位', '悬浮球吸附规则重写：松手吸附最近边「中点」，四角区域按距离判定就近竖边/横边后吸该边中点；吸附果冻 0.3s，拖拽中透明度 70% 暂停滤镜仅位置跟随', '折叠方向严格双轨：竖向停靠折叠按钮置顶、向下竖向展开（图标+文字长胶囊）收起向上；横向停靠折叠按钮固定最左、向右横向展开纯图标，收起向左；过渡方向与停靠边严格平行', '竖向展开顶部内边距 12px 折叠按钮完全置顶，层级提升不被遮挡；展开尺寸边界：竖向 ≤ 视口 80%（超出自适应滚动），横向 ≤ 视口 60%', '吸附边界避让：停靠上下边时自动避开左下比例尺与右下缩放组，互不重叠', '测量卡片显示逻辑严格化：进入测量模式仅轻量 toast 提示，卡片仅在激活工具且已有绘制内容时显示；清除/切换/退出全链路隐藏', '测量卡片渲染层提升（translateZ），消除边缘斑块模糊，质感对齐全局玻璃标准'] },
        { v: 'v74', t: '日志关闭根治 + 高级设置折叠修复 + 横向全量展开', pts: ['更新日志叉号关闭根治：发现 removing 动画防抖残留会导致快速重开后再点叉号被误拦，openChangelog 现会清除残留；关闭按钮升级 click + touchstart + pointerdown 三通道直接绑定；面板拦截名单移除 cl-card，杜绝一切事件干扰', '高级设置折叠修复：展开/收起改为 hidden 与 open 类完全同步（去掉原无条件 add 类与 280ms 延时收起），杜绝展开后自动折叠与按钮状态错乱，折叠状态持久化保留', '悬浮球横向停靠升级：横向展开改为 flex-wrap 自动换行，一次性完整展示全部功能按钮，移除滚动条与拖动条遮挡，超宽自动两行排布；竖向展开保持长胶囊直显不变', '吸附/折叠方向/避让规则与 v73 保持一致，三通道绑定不影响正常关闭动效 0.25s 淡出缩放'] },
        { v: 'v75', t: '地图穿透终极守卫 + 日志关闭流畅化', pts: ['地图穿透终极修复：Leaflet 地图点击监听（测量加点 / 打点）增加 UI 命中守卫——事件来源落在任何玻璃面板/卡片/弹窗（设置/底图/打点/图例/测量卡/更新日志/悬浮球/缩放组/POI 弹窗）时一律忽略，不再依赖冒泡拦截顺序，杜绝卡片点击刺透到地图', '更新日志 cl-card 恢复面板拦截名单（叉号三通道直绑不受影响），卡内点击不冒泡到地图', '日志关闭卡顿优化：关闭动画期间移除全屏 backdrop-filter 模糊（动画结束自动恢复），消除大屏 blur 重排卡顿'] },
        { v: 'v76', t: '测量斑块清理 + 悬浮球拖拽手感重构', pts: ['测量卡片显示严格化：未激活工具时完全不显示；点击测距/测面瞬间显示操作提示卡（实时数值随绘制更新，6s 自动消退不常驻）；清除测量同步清图形+隐藏卡+重置状态，无斑块残留', '悬浮球吸附回归沿边投影：取消"强制中点吸附"导致的拖拽后位置跳变，球停哪吸哪，仅做安全范围 clamp', '竖向停靠吸附上限收紧（视口高 - 展开面板高 - 边距）：保证竖向展开后功能栏完整显示在视口内，不被底部截断、无遮挡滚动条', '横向展开固定一排（nowrap）：桌面 44px 完整一排；移动端 36px 紧凑排布，超宽隐藏式横向滚动（滚动条不可见），杜绝两行换行与可见滚动条', '吸附避让规则保留：横向停靠避开左下比例尺与右下缩放组；展开方向/折叠方向与停靠边严格平行'] },
        { v: 'v77', t: '双击卡片放大根治 + 全站性能提速 + 悬浮球/缩放组布局修正', pts: ['双击卡片放大根治：所有玻璃面板/卡片（设置/底图/打点/图例/测量卡/更新日志/提示）新增 dblclick 拦截，双击它们不再触发 Leaflet 地图双击缩放；viewport 禁用用户缩放（maximum-scale=1, user-scalable=no），手机端双击页面也不放大', '全站卡顿修复：更新日志遮罩移除全屏 backdrop-filter（纯 rgba 暗化遮罩，日志卡自身保留小面积玻璃模糊），打开/关闭日志不再触发全屏 blur 重排；侧边栏面板恢复按钮打开前统一清除关闭动画残留类，快速多次开合不再动画叠加卡顿', '悬浮球横向展开态禁用拖拽（停靠上/下边缘时）——该状态用于浏览功能列表，拖动不再把悬浮球吸走；竖向展开与折叠态仍可长按拖动', '悬浮球初始位置改为右上角（off 56px），anchor 持久化键升级 cd_fab_anchor77，旧位置作废强制复位右上', '缩放按钮组移至右下角（桌面/手机统一），按钮适当缩小（桌面 38px / 手机 34px），与右上悬浮球完全分离不重叠', '手机横向展开固定一排完整展示（31px 紧凑按钮全功能容纳在 96vw 内，无需滚动）'] },
        { v: 'v78', t: '移动端从0适应性配置（底部导航 + 信息密度分级 + dvh + 触控审计）', pts: ['手机端功能入口重构：右侧 46px 常驻窄条改为全宽玻璃底部导航条（我的位置/测距/测面/清除/底图/图例/设置 7 项，44px 触控高、图标+文字、safe-area 避让、底部玻璃胶囊外壳），右侧地图彻底清爽；缩放组上移至导航上方；手机端悬浮球隐藏', '信息密度分级（dense-data）：手机默认只显示聚合气泡，地名标签在地图放大 ≥13 级浮现、道路标签 ≥14 级浮现，三重文字叠压问题根治；桌面端不受影响', '页面壳层（page-layout）：顶部 title 精简为「常德公共服务WebGIS」；地图容器高度 100dvh 优先 + 100vh 兜底，浏览器地址栏收起/展开不再导致地图跳变；全局 touch-action: manipulation 消除触摸点击延迟', '抽屉侧边栏补齐：Esc 键关闭、打开时锁定背景滚动；抽屉底部新增快捷功能区（定位常德/复位/打点），手机端全功能保留', '学习成果落地：本版按 responsive-design（先分类 dense-data+page-layout 再写 CSS）、mobile-ux-optimizer（底部导航/dvh/44px/safe-area）、layout-system（内容驱动断点）、apple-hig-expert（触控≥44pt 审计）五组 skill 原则执行'] },
        { v: 'v79', t: '测量结果卡彻底常驻化 + 手机端层级修复 + title 保真', pts: ['底部测量结果卡彻底改对：双击结束测量后结果卡持续显示（总距离/面积），只在点击「清除测量」、退出测量模式、切换测距↔测面、切换底图时隐藏——不再 6s 自动消失；操作提示类文案（单击添加测量点/已添加 N 个顶点/双击结束）改为 3s 短显不常驻，界面干净', '手机端抽屉层级修复：侧边栏抽屉 z-index 提升至 1260（底部导航 1250 之上），打开抽屉时全屏接管、底部快捷区不再被导航遮挡；遮罩 1255、菜单按钮 1270，点按永不穿透', '手机端 title 保真：作者名「- 佘磊」手机端隐藏，标题文字加大 13.5px 且始终完整可见，不再消失/截断', '手机端测量结果卡上移（底部导航上方 72px），不被导航遮挡'] },
        { v: 'v80', t: '测量卡叉号根治 + 悬浮球双排最终方案（果冻展开/触发球收缩/折叠态拖拽）', pts: ['底部测量结果卡「×」彻底修复：关闭按钮三通道直绑（pointerdown + click + touchstart，按下立即清除并退出测量），面板守卫对测量卡放行 pointerdown/mousedown（仅拦 click/dblclick 防地图穿透），杜绝点击无效', '悬浮球双排最终方案：点击折叠触发球 → 果冻弹性过渡展开双排功能栏（2 列网格、图标+文字直显、交错弹性出现），不再区分横/竖向展开形态，停靠边仅决定位置避让', '再次点击触发球 → 丝滑收缩回 56px 圆球（原「收起」键已优化掉，面板内无冗余按键）', '拖动规则：折叠态长按可拖、沿边果冻吸附、位置持久化；展开态（双排浏览时）一律禁拖，不再误吸走'] },
        { v: 'v81', t: '测量卡不再常驻（点地图即消失）+ 悬浮球展开加固 + 双排面板收紧', pts: ['底部测量结果卡彻底不常驻：测量完成后结果卡短暂显示，非测量模式下点击地图任意处立即消失（看完即走）；空内容绝不渲染卡片——杜绝只剩关闭按钮的「× 空壳」残留', '悬浮球展开可靠性加固：折叠/展开统一为单一事件委托（折叠态任意点击含触发球即展开；展开态点触发球或空白处收缩、点功能按钮正常执行），杜绝双绑定时序歧义', '双排面板收紧尺寸（180px 宽 / 84×40 按钮 / 更小内边距），展开后更轻盈，减少对地图的遮挡影响'] },
        { v: 'v82', t: '悬浮球展开真根因修复（CSS 优先级压制）+ 触发球置顶', pts: ['悬浮球「展开不了 / 展开影响地图」真根因：折叠态隐藏功能按钮的规则（#fab > button:not(#fab-trigger)）优先级高于展开态显示规则，导致点击展开后功能按钮仍被隐藏、只剩透明空壳面板盖在地图上——已改为「仅折叠态隐藏」（#fab:not(.fab-open)），展开后双排 2×5 功能按钮完整可见，空壳遮挡消失', '折叠触发球移至功能面板首行（grid 第一行置顶），点击任意位置果冻展开/收缩，视觉层级正确', '测量结果卡渲染复验：卡片主体与数值文字清晰可见（白底 0.78 不透明 + 玻璃模糊），不再出现「只剩关闭按钮的空壳」', '双排面板 180px 收紧、84×40 按钮、触发球置顶 32px，展开形态经桌面 1280 视口截图验证完整无缺'] },
        { v: 'v83', t: '测量卡「×」彻底移除（无空壳可残留）+ 悬浮球改球面图案展开', pts: ['底部测量结果卡的「×」关闭按钮已彻底删除——再没有任何「红框空壳 ×」残留的可能；结果卡只在测量进行中 / 双击结束显示结果时出现，点地图任意处 / 清除测量 / 退出测量模式即自动消失', '悬浮球展开改「球面图案」：点击折叠球 → 果冻弹性膨胀为 252px 圆形玻璃球，10 个功能按钮以圆形小钮（图标+文字）直接铺在球面，顶部「功能」触发球作收缩开关；再次点击收缩回 56px 圆球', '球面高光：圆球内顶部高光 + 底部阴影渐变，液态玻璃质感统一；停靠边不改变形态，展开态禁拖，折叠态长按拖拽吸附与位置持久化保留'] },
        { v: 'v84', t: '悬浮球回退：展开改回双排矩形，折叠球面加刻度环图案', pts: ['收到「这个好丑啊」反馈——v83 的 252px 大圆球展开被圆边裁切按钮（如「清除测」缺字）、排列拥挤，已整体回退', '展开形态回退为 v82 双排矩形（180px、2 列 × 5 行、按钮 84×40 图文完整无裁切、触发球置顶）', '「悬浮球表面的图案」落地在折叠态：56px 圆球表面新增同心刻度环 + 顶部液态高光图案（伪元素实现，零 JS、零性能开销），点击展开后图案层隐藏不影响浏览', '测量卡无「×」保持（v83 已移除，杜绝空壳）；拖拽吸附 / 位置持久化 / 展开禁拖全部保留'] },
        { v: 'v85', t: '修复「清除测量后底部仍显示测量数据」——hidden 属性被 display 覆盖的根因修复', pts: ['根因定位：测量结果卡 CSS 显式声明 display:flex，优先级高于浏览器对 HTML hidden 属性的默认隐藏（[hidden]{display:none}）——所以 JS 执行 el.hidden=true 后卡片依然显示，清除测量、退出测量、点地图隐藏全部失效，且历次「空壳卡片残留」同源', '修复：新增统一兜底规则 #map .measure-result[hidden]{display:none!important}（更新日志卡片 .cl-card 同为 display:flex，一并兜底）——hidden 存在即强制隐藏，压过一切作者 display 声明', '影响面：清除测量 / 退出测量模式 / 点地图任意处 / 底图切换 / 关闭面板时，底部测量卡即刻消失，无残留、无空壳'] },
        { v: 'v86', t: '悬浮球罗盘图案 + 全卡片双击防穿透 + 测量历史记录（导出/导入/回显）', pts: ['悬浮球折叠态球面图案重新设计：罗盘刻度样式（中心定位点 + 双环 + 放射刻度线 + 顶部液态高光），纯 CSS 渐变实现，视觉清晰、零性能开销', '防穿透：地图双击监听新增 UI 命中守卫——双击任何玻璃面板/卡片（设置/底图/图例/打点/测量记录/更新日志/测量卡）不再触发地图双击缩放或测量结束/多边形闭合；测量记录面板加入全部穿透拦截名单（mousedown/pointerdown/click/dblclick）', '新增「测量记录」功能按钮与面板：完成测距/测面（双击结束或完成按钮）自动归档进历史，localStorage 持久化；面板支持导出全部记录为 JSON 文件、从 JSON 文件导入、清空、单条删除', '点击任意测量记录 → 地图回显对应点线面（顶点圆点 + 距离虚线/面积填充多边形）并自动适配视野，底部玻璃卡显示数值；记录坐标统一存 WGS-84 标准，切换底图后回显不偏移；清除测量同步清掉回显', '记录面板玻璃质感与动画：与设置/底图面板共用同一套 CSS 变量（玻璃强度滑杆实时联动），列表项果冻滑入动画，夜间模式与材质包自动适配'] },
        { v: 'v87', t: '悬浮球球面图案改为高对比罗盘刻度（清晰可见）', pts: ['收到「悬浮球貌似没有图案」反馈——v86 图案为白色刻度叠在淡白球底上，对比度不足且依赖 mask 裁剪，实际观感近乎空白', '重设计：白球底上叠加深紫（品牌色）罗盘刻度——8 个刻度点（上下左右主点 + 对角次点）+ 双细环 + 顶部白色液态高光，中心留空给触发球图标', '纯 CSS 多点径向渐变实现，移除 mask / conic-gradient 依赖，全浏览器（含 file:// 离线）兼容；图案清晰、与 Apple 液态玻璃风格统一'] },
        { v: 'v88', t: '悬浮球图案再修复：真根因 = ::before 被旧三点图标 mask 裁掉，改画在球背景', pts: ['v87 实机仍无图案。二次排查找到真正根因：`.toolbar::before`（v73 遗留的三点折叠图标）自带 mask 裁成三点形状，v87 的 `#fab::before` 罗盘背景渐变叠加在该 mask 上，被裁切到几乎不可见——此前 DOM 断言只检查了 backgroundImage 含 radial-gradient（True），未检查 mask 生效，被表象误导', '彻底修复：罗盘图案不再用 ::before，改为多层背景渐变直接合成在折叠球表面（`#fab:not(.fab-open)` 背景上）——内粗环（18-22px）+ 外细环（24-26px）+ 8 个刻度点（主点 3px、次点 2.5px）+ 顶部白色液态高光 + 半透明白玻璃底，中心 18px 留空给触发球图标；同时显式 `#fab:not(.fab-open)::before { display: none }` 隐藏旧三点图标', '图案更大更粗、对比更强，且绕开伪元素与 mask 的一切层级/裁切问题；展开态（.fab-open）有自己的背景与布局，完全不受影响'] },
        { v: 'v89', t: '悬浮球图案改为 Apple 液态玻璃球 + 中央精致准星（协调优雅）', pts: ['收到「图案好丑跟网站风格不协调」反馈——v88 深紫粗环罗盘在浅色玻璃球上过于突兀，与 Apple 液态玻璃语言冲突', '重设计：折叠球面 = Apple 液态玻璃球——半透明白玻璃基底 + 左上弧形主高光 + 下缘内反射 + 极淡品牌紫辉光，层次细腻、轻盈克制；表面图案改为中央 30px 精致准星 SVG（细线外圈 + 四向刻度 + 中心点），地图定位感强、与 WebGIS 主题协调', '折叠态隐藏六点小图标与「功能」文字、显示准星；展开态恢复「六点 + 功能」胶囊，两态互不干扰；图案即内嵌 SVG 图标本体，永远可见、无伪元素/mask 风险'] },
        { v: 'v90', t: '悬浮球图案终版：材质包纯色液态玻璃球 + 展开面板双击防穿透 + 顶部收起按钮重设计', pts: ['收到「图案还是不满意，建议设计成符合当前材质包的纯色玻璃质感小球」反馈——v89 白底紫准星与材质包体系割裂。终版：折叠球面 = 材质包强调色 var(--accent) 纯色立体球（左上→右下球体渐变 + 左上弧形主高光 + 下缘内反射 + 中心白色玻璃环），随材质包切换自动变色（桃花梅红/桂花金黄/绿叶绿/玫瑰粉/夜间蓝紫），玻璃强度滑杆实时联动高光/阴影/透明度，立体光泽感、与 Apple 液态玻璃语言完全同源', '双击防穿透补齐：悬浮球展开面板加入 dblclick 源头拦截（stopPropagation），双击面板内任何按钮/空隙不再冒泡到 Leaflet 容器触发地图双击缩放；配合既有 uiHit（.toolbar 已在名单）双保险', '展开态顶部折叠按钮重设计：弃用旧「六点+功能」畸变行，改为清晰的「双上箭头收起图标 + 收起」玻璃胶囊行（内高光 + 材质包主色图标），收起语义明确、无拉伸畸变；折叠态球面不再依赖内嵌 SVG（纯色球 + CSS 玻璃环）'] },
        { v: 'v91', t: '悬浮球玻璃质感重写：真·液态玻璃（去塑料感，四维滑杆全联动 + 颜色把控）', pts: ['收到「玻璃质感表现力差、塑料感、不能随质感调节变化」反馈——v90 球面为完全不透明纯色 + 仅 sheen/shadow 参与联动，在夜间尤显「深色灯罩 + 白色灯泡」的塑料感。根因：无透明度、无磨砂、无光学层次', '重写为真玻璃光学结构：① 材质包同色系半透明基底（透明度随 --glass-alpha，透过玻璃隐约见底图）；② 四层光学高光（中心柔光斑 + 左上主高光弧 + 左上小光点 + 下缘内反射弧）亮度随 --glass-sheen；③ backdrop 磨砂透光随 --glass-blur（滑杆动 → 球面透光/磨砂同步变）；④ 双描边 + 内投影 + 外柔光随 sheen/shadow——主滑杆 0-100% 四维全联动，调节差异显著', '颜色把控：球体渐变仅用材质包同色系（亮 accent → accent → 深 accent），白色只用于高光层，杜绝纯黑/纯白生硬对比；中心玻璃环改细柔版（1.2px + 中低透明度），夜间不再是「灯泡」', '夜间适配：暗底上球面磨砂透光更强（blur 系数 .24 + 饱和 165%），透出夜色 + 更通透的蓝紫玻璃'] },
        { v: 'v92', t: '夜间模式文字可读性专项 + 敷贴式玻璃光晕层（纯 CSS 增量）', pts: ['夜间可读性专项：全局变量提亮（正文 #eef2ff / 辅助文字 #b6c2e0 / 边框 #3d4c74）+ 语义色提亮（学校蓝/医院红/景点绿/道路橙明度提升，图层分类/图例/POI 辨识度不降）+ 全组件文字 1px 同色系深色微投影（磨砂模糊不发虚发灰，不破坏玻璃通透感）', '控件与分隔线适配：搜索框/下拉/输入描边提亮 #4a5a88，滑杆与复选框 accent-color 跟随主题蓝紫，面板标题/记录头/图例/设置/更新日志/信息卡分隔线统一提亮；placeholder/计数徽标/包选择卡等全部提亮一档', '背景通透度适配：夜间玻璃面板底色加深（rgba(19,26,48, calc(min(.97, alpha*1.02)))，保留磨砂质感同时防地图过亮透出干扰文字，参数纳入玻璃调节体系随主滑杆同步', '敷贴式玻璃光晕层：全部玻璃组件（侧边栏/悬浮球/设置/底图/打点/图例/记录/测量卡/toast/更新日志/标题栏/弹窗）统一 drop-shadow 三层弥散外发光 + 柔外投影，跟随圆角形状、不冲突 box-shadow 与伪元素；光晕强度经全局变量 --glass-halo 暴露并随主滑杆 sheen/shadow 联动，强度越高光晕越明显', '分级适配：桌面完整光晕，移动端自动降级仅保留轻微光晕（max-width:768px），保障地图渲染帧率；纯 CSS 增量，零 JS、零 DOM、零布局改动，不施加于地图容器/瓦片/POI'] },
        { v: 'v93', t: '三修：夜间字体再提亮 + 瓦片反色闪亮根治 + 卡片动画减负', pts: ['收到「还是看不清字体 / 点击卡片过渡动画卡顿 / 夜间缩放颜色突然变亮」三项反馈——根因定位：① L49 `transition: filter .7s ease`：夜间瓦片反色带 0.7s 渐变，放大/缩小时新瓦片加入后 filter 从 none 渐变到 invert，浅色原图以半过滤状态闪现即「突然变亮」——直接移除渐变，zoom 全程无原色闪现', '② 卡片动画卡顿：面板/弹窗 open-close 动画带 backdrop-filter + v92 光晕 drop-shadow，transform 动画逐帧重算 backdrop 合成 → 卡顿——新增 .anim-nobf 动画减负机制（JS 捕获点击 → 面板临时 340ms 去 blur/光晕，动画退化为纯 transform/opacity 合成，结束自动恢复玻璃质感）', '③ 夜间字体再提亮：正文 #f5f8ff / 辅助文字 #c9d5f5 + 双层同色系深色微投影（0 1px 2px .65 + 0 0 2px .4），磨砂背景边缘更清晰；夜间侧边栏磨砂系数降为 .6（文字更实）；小字号辅助文字（提示/计数/说明/placeholder）单列提亮'] },
        { v: 'v94', t: '流畅优先三改：夜间遮罩替代瓦片反色 + 悬浮球真透光 + 夜间文字换表现', pts: ['收到「还是看不清 / 整体卡顿 / 悬浮球不透光」——① 整体卡顿主源定位：夜间模式对每张瓦片逐帧 invert+hue-rotate filter 合成，拖动/缩放/切底图时几十张瓦片持续重算，GPU 负载远高于动画本身。根治：移除瓦片 filter，改为 tile-pane 伪元素深色遮罩（rgba(10,16,38,.62)，pointer-events none，z-index 只盖瓦片），夜间拖动缩放零 filter 成本，地图观感 = 暗色底 + 亮要素，比反色更自然', '② 悬浮球真透光：v91 球基底 color-mix 只混 accent+白+黑（实际完全不透明，磨砂形同虚设）——这就是「塑料感/不透光」的真相。v94 基底掺 transparent，不透明度随 --glass-alpha 在 42%-74% 区间（默认约 56-71%），透过玻璃真实见底图 + 更强磨砂（blur×.3，夜间 ×.36）+ 四层光学高光', '③ 夜间文字换表现形式（不再依赖提亮）：面板底色更实（rgba(15,20,40, alpha×1.1)）+ 正文纯白 #f8faff + font-weight 500、标题 600——用「更实底 + 加粗纯白字」对冲磨砂透出地图纹理造成的视觉噪声，摆脱反复提亮仍看不清的死循环', '④ 悬浮球展开动画减负：取消按钮 stagger 错位（统一同弹），过渡缩短至 0.22s，点击更跟手；anim-nobf 名单纳入 .toolbar，展开动画期间同样去 blur/光晕纯合成'] },
        { v: 'v95', t: '夜间可读性终极方案：玻璃面板转 Apple 深色实底卡片（结构性解决看不清）', pts: ['收到「夜间字体还是看不清，有没有更好的办法」——三轮提亮（v92 #eef2ff / v93 #f5f8ff / v94 纯白加粗）后仍不满意，判断根因是玻璃拟态固有缺陷：backdrop-filter 磨砂 + 半透明底色，地图纹理（浅色路名/色块/道路线）透过面板与文字混杂，亮度再高也是「亮字+噪底」，不是对比度问题', '结构性方案：夜间所有承载文字的面板（侧边栏/悬浮球展开/设置/底图/打点/图例/记录/测量卡/更新日志/标题栏/信息卡/toast）统一转近实色深底卡片——backdrop-filter 全部关闭（地图零透过、文字零干扰，同时夜间 backdrop 合成开销清零进一步减卡顿）、背景 #121a2e 近实色、保留圆角/细描边/柔和阴影/内高光保持精致卡片观感，对齐 Apple Dark 模式「玻璃只在浅色」的官方做法', '信息卡特修：实色底 #0f1628 + 行距 1.75 + 分隔线提亮；悬浮球展开面板按钮实色深底 + 亮字；折叠悬浮球保留 v94 真透明玻璃（用户明确要透光球），展开面板转实色'] },
        { v: 'v96', t: '收敛过度渲染 + 精准提亮低对比辅助文字 + 夜间底图切换修复', pts: ['收到「看不清的是字体颜色和底色重合的颜色，其他能看见的文字别再过度渲染了；夜间地图不能切换」——① 过度渲染收敛：移除 v93 双层 text-shadow（重影感）与 v94 全局 font-weight:500（生硬感），正文回常规字重，仅标题保留层级加粗，已清楚的文字恢复朴素', '② 精准提亮「与底色重合」的文字：定位为 11-12px 辅助小字（提示/说明/计数/placeholder/图例标签/记录空态/滑杆数值等），统一提到 #dbe6ff（对实色底对比度 ≈ 14:1），不加粗、无发光，只解决低对比', '③ 夜间底图切换修复：排查确认切换逻辑本身正常，根因是 v94 夜间遮罩 rgba(10,16,38,.62) 把所有底图都暗化到接近，切换后观感几乎无变化导致「以为切不动」。遮罩降至 .45——保留夜间暗化观感，但底图差异清晰可见，切换有感知'] },
        { v: 'v97', t: '夜间暗化恢复 + 「白底白字」彻底根治', pts: ['收到「地图没有切换到夜间模式（突然丢失）+ 夜间材质包下避免白底白字：悬浮球收起按钮/设置若干按钮/医院等设施详情卡」——① 地图暗化丢失：v97 曾把夜间遮罩试降到 .28（透明度过低，暗化观感几乎消失被误判为夜间失效），恢复 .45——夜间地图保持明显暗化、区别于白天，同时瓦片地名仍可读', '② 白底白字根治：排查发现 .set-toggle（高级设置展开/收缩）、部分面板按钮、收起按钮等控件基础样式是白底（background:#fff），文字却随夜间全局规则变白 → 白底白字不可见。v97 统一兜底：悬浮球收起按钮（#fab-trigger）、设置面板全部按钮、底图/打点/图例/记录/日志按钮、标题栏菜单钮、搜索项、图层操作钮夜间一律深底（rgba(30,41,82,.96)）+ 亮字（#f8faff）；active/sel 保持主题色（#6366f1 白字）；信息卡实色深底强化 + 标题纯白 + 行亮字 + 标签提亮 + 类型徽标主题色——夜间不再存在任何白底白字', '③ 用户明确「不是字号的问题」——本轮不再动字号'] },
        { v: 'v98', t: '设施点详情卡（.pw-box）统一优化：白天玻璃化 + 夜间深色实底', pts: ['收到「图层设施点的详情卡片忘记优化了，所有设施点都要优化」——排查发现设施点/道路/用户标注详情卡用的是 .pw-box（bindPopup pointPopupHtml/roadPopupHtml/userRoadPopupHtml 生成），v95-v97 的夜间实色规则覆盖的是 .iw-card，从未命中 .pw-box——所以夜间仍是 Leaflet 默认白底卡片（石灰社区卫生室截图实证白底）', 'v98 统一：白天 .leaflet-popup-content-wrapper 对齐全局玻璃（半透明白 + 磨砂 + 尖角同步），夜间转 Apple 深色实底卡片（外层 popup 与尖角 #0f1628、标题纯白加粗、行亮字 #dbe7ff、标签提亮 #a5b4fc、描边/内高光/深阴影）——所有设施点（学校/医院/景点/诊所）、道路、用户标注详情卡全覆盖，不再有白底详情卡'] },
        { v: 'v99', t: '材质包→地图底图联动着色（tile-pane 主题色叠加）', pts: ['收到「地图还是其他材质的样子」——切换材质包只有 UI 变色、地图底图完全不变（此前仅夜间有 .45 深色遮罩）。v99 给每套材质包定义 --map-tint：桃花 rgba(216,93,140,.16) / 桂花 rgba(214,128,26,.14) / 绿叶 rgba(34,130,80,.13) / 玫瑰 rgba(210,32,92,.14) 低透明主题色，夜间沿用 .45 深色遮罩，综合透明', '实现：tile-pane 单层伪元素 background:var(--map-tint)——纯 CSS 一次合成、pointer-events none、z-index 10 只盖瓦片（POI/聚合/标注在上层不受影响）、零逐帧开销、切换 0.5s 平滑过渡；夜间特化规则（特异性更高）仍保证 .45 深色优先——切换材质包时地图底图可见地随主题染色'] },
        { v: 'v100', t: '夜间真深色底图（高覆盖深色遮罩 .8）+ 设施点悬停标签深底亮字', pts: ['收到「夜间的时候地图底色还没更换 + 鼠标经过图层设施点显示的标签白底白字」——① 底色：实测排查全部分案——免费暗色瓦片源（Carto Dark / Esri Dark Gray / OpenFreeMap）2026 已全部 API key 化或停服（API KEY REQUIRED / Map data not yet available / 404）；高德 wprd0{s}+night=1 参数实测无效（下载瓦片 PIL 实测 avg-rgb 228,222,209 仍是亮色）；高德暗色样式只能走 JS API 矢量渲染（mapStyle，需 AMap 地图实例，与 Leaflet 瓦片体系不兼容）。v100 最终采用高覆盖深色遮罩方案：夜间 --map-tint 提升至 rgba(8,12,32,.8)——底图整体呈现深色底（视觉=底色真正更换），POI 圆点/道路线/标注在遮罩上层保持原色清晰可读；纯 CSS 单层合成一次、零逐帧开销、拖动缩放零 filter 成本', '② 悬停标签：.poi-tip 白天玻璃白底、夜间文字随全局规则变亮 → 白底白字看不清（v97 兜底漏了 tooltip）。v100 夜间 .leaflet-tooltip/.poi-tip 统一深底 rgba(15,22,40,.96)+亮字 #f8faff+描边 #334155+深阴影，箭头三角四向同步深色——设施点/道路悬停标签夜间全部深底亮字，无白底白字'] },
        { v: 'v101', t: 'v100-fix 最终修复：夜间真深色底图(深遮罩.8)+单文件重复清理+反色filter残留清除', pts: ['收到「用高德的啊 + 暗色瓦片没显示」——① 实测高德 wprd0{s}+night=1 参数无效（下载瓦片 PIL 实测 avg-rgb 228,222,209 仍亮色）；免费暗色源（Carto/Esri/OpenFreeMap）2026 已全部 key 化/停服；高德暗色仅 JS API 矢量渲染可做。v101 最终采用高覆盖深色遮罩 rgba(8,12,32,.8)：夜间底图整体呈现深色底（视觉=底色真正更换），POI/道路/标注在上层保持原色清晰；纯 CSS 单层合成零性能开销', '② 根因级修复：main.js 曾被重复拼接 4 份完整副本（8560 行，重复执行互相覆盖导致夜间样式失效+卡顿），v101 重建为单份 2143 行；同时移除 v94 瓦片反色 filter 残留（卡顿主源）。③ 悬停标签深底亮字（v100 已做，保留）'] },
        { v: 'v102', t: '悬浮球「细胞形态+液态折射」动态化：细胞膜呼吸浮动+边缘色散+细胞核布朗漂移+色散光晕', pts: ['三层细胞级液态结构落地：外层细胞膜 = border-radius 低频呼吸浮动（0.45Hz/2.2s 周期，±2px 幅度）+ 多层冷暖半透描边错位色散（棱镜感）；中层细胞质 = 沿用 backdrop 磨砂透光玻璃；内层细胞核 = 珍珠白高光核心（15px，左上聚光渐变）+ 蓝紫/粉双色散光晕 + 12s 缓慢布朗漂移（±5px 安全区，不触碰按钮图标）', '参数可调：--cell-breathe（膜呼吸周期 2.2s）/ --cell-drift（核漂移周期 12s）/ --cell-disperse（色散强度 .5）三组 CSS 变量，色散随玻璃质感滑杆（--glass-sheen/--glass-shadow）联动，夜间蓝紫散色更通透；装饰层由 main.js 注入（.fab-cell-core/.fab-cell-glow，pointer-events:none）', '性能与分级：纯 transform/border-radius/box-shadow/opacity 合成层动画、零重排；拖拽/展开/收起（.fab-dragging/.fab-open/.fab-closing）全停动画仅留基础玻璃；移动端（≤768px）关闭全部连续形变与漂移、隐藏装饰层；prefers-reduced-motion 自动降级——桌面端完整细胞液态效果，移动端零额外开销'] },
        { v: 'v103', t: '悬浮球专项修正：轮廓恒正圆 + 移除中心色块 + 细胞核气泡化 + 基底透光折射', pts: ['收到「都不圆了 / 细胞核没采用原来的 / 没折射透光感 / 去掉中间色块」四项反馈——① 不圆根因：v102 膜呼吸动画改 border-radius 各角非对称值（22/18/24/19），动画中帧视觉变形。v103 废弃角变化，改纯 scale(1↔1.02) 微呼吸 + 边缘色散光晕同步呼吸，几何永远正圆、轮廓不破形', '② 中间色块根因：v90 遗留的「中心白色玻璃环」（#fab:not(.fab-open)::before 15px 白环）与 v102 细胞核叠成两个核——v103 移除该环（display:none），细胞核成为唯一核心；③ 细胞核由实心珍珠白点重做为透明液态折射气泡（聚光高光点+半透渐变+1px 细折射环+底部微内阴影+蓝紫/粉双色散光晕），像液体中悬浮的气泡/晶核', '④ 折射透光：折叠球基底由完全不透明材质包纯色改为 color-mix 掺 transparent 的半透明（透出底图）+ 顶部透光带折射光路层，边缘冷暖双色描边保留；夜间气泡蓝紫散色更通透。参数与降级不变：--cell-breathe/--cell-drift/--cell-disperse 三组可调，拖拽/展开/收起全停，移动端与 prefers-reduced-motion 自动降级'] },
        { v: 'v104', t: '悬浮球细胞膜呼吸感增强 + 涟漪波纹环（水面涟漪扩散，双层节奏）', pts: ['呼吸感增强：膜呼吸由 scale(1↔1.02) 提升至 scale(1↔1.03)，50% 帧叠加双色光晕脉冲（蓝紫外发光 14px + 白色泛光 24px 同步扩散收缩）——球体涨缩感更明显、更鲜活', '波纹感新增：利用空闲伪元素 #fab:not(.fab-open)::after 增加 52px 细纹涟漪环——从球缘以 cubic-bezier 缓动向外扩散（scale .88→1.55）并渐隐（opacity .55→0），模拟水面涟漪一圈圈荡开；周期 2.6s 与呼吸 2.2s 错相，形成「涨缩呼吸 + 环波扩散」双层节奏，视觉不机械', '适配与降级：涟漪环颜色随材质包（白描边+蓝紫/粉散色，夜间蓝紫），拖拽/展开/收起全停（动画 none+透明度 0），移动端与 prefers-reduced-motion 隐藏/停用——零重排纯合成层动画，不影响地图帧率'] },
        { v: 'v108', t: '点击卡片透明度变化终修（移除 jelly 弹跳动画：scale 弹跳即「先更透后恢复」视觉源）', pts: ['现象再定位：v107 已根治背景冻结（切夜间深色正常、点击材质包背景恒定），但用户仍反馈「点击设置的卡片透明度变化」——高频采样发现 settings-panel 每次打开/点滑杆/恢复默认时 jellyPulse 播放 jelly-pop scale 弹跳（1→1.03→0.983→1）：面板放大瞬间边缘透出更多玻璃区域、磨砂采样区变化，视觉上正是「先更透明随后透明减少」', '修复：移除 jellyPulse() 全部三处调用（打开面板、恢复默认、高级滑杆 applyAdv 尾部）——面板打开/点击/拖动全程无形态抖动、无透明度视觉变化；jellyPulse 函数定义与 animationend 清理逻辑保留（防引用错误，动画类永不悬挂）', '保留 v107 的全部级联冻结修复（.jelly 自动移除 + 背景子属性化）——夜间深色面板与滑杆联动不受影响'] },
        { v: 'v106', t: '透明度跳变根修 + 玻璃调节美学重调（悬浮球全量接入透明度变量）', pts: ['「点击设置面板按钮时透明度短暂跳变」根因定案：set-blur/set-alpha/set-sat 高级滑杆被双 handler 重复绑定（旧 applyGlass 与 initGlassSystem 的 applyAdv/applySat 双写同一 CSS 变量、clamp 逻辑不同）——一次拖动写两次 --glass-alpha，变量抖动即「不稳定」。v106 移除旧绑定，高级滑杆统一由 applyAdv 单通道驱动，果冻反馈迁移保留，写入值与 applyGlass 同构', '「玻璃透明度调节不够有效」根因二：悬浮球整体硬编码背景（折叠 .58 / hover .66 / 展开 .66）与球体基底 color-mix（42/60/82%）完全不随 --glass-alpha——滑杆对悬浮球无效。v106 全部接入变量：toolbar 背景 .68/.72/.78 系数、球体基底掺入比例 30+24a / 44+32a / 68+26a 随滑杆实时联动', '调节幅度美学拓宽：主滑杆 alpha 锚点 70/85/97 → 50/80/96（低端可调出真通透玻璃）；高级滑杆下限 25 → 0，统一美学地板 0.18（最透仍可辨）、夜间地板 0.55（保文字可读）', 'hover 稳定性：展开态 hover 禁用位移与背景切换（fab-open:hover 背景/transform 均不变）；背景过渡 0.3s → 0.18s 快速到位无拖尾；夜间悬浮球 hover 保持深色玻璃（原全局白色半透明覆盖夜间深底 = 夜间 hover 白底跳变，已修）'] },
        { v: 'v105', t: '按课程笔记第10节验收迭代：卫星影像底图 + 测量单位自动转换', pts: ['底图切换新增第4源「卫星影像」（Esri World_Imagery，免费无Key长期稳定，实测瓦片可用）——底图面板加入口，切换时专题数据自动换算坐标系对齐，与高德矢量/栅格/OSM 共 4 源自由切换', '测量单位自动转换（课程验收任务四）：距离 <1000m 显示 m、≥1000m 自动切 km；面积 <1,000,000 m² 显示 m²、≥ 自动切 km²——全部保留两位小数，替代原来固定「公里/平方公里」3 位小数，小尺度测量读数更直观', '全部测量显示点统一接入：实时距离、双击总距离、完成按钮、面积、测量记录归档（recordsAdd）五处同步，历史记录数值为新格式'] },
    ];
    var clBackdrop = document.getElementById('cl-backdrop');
    var clList = document.getElementById('cl-list');
    var clCount = document.getElementById('cl-count');
    function renderChangelog() {
        if (!clList || !clCount) return;
        clList.innerHTML = CHANGELOG.map(function (c) {
            return '<div class="cl-row">' +
                '<span class="cl-ver">' + c.v + '</span>' +
                '<div class="cl-body"><div class="cl-row-title">' + c.t + '</div>' +
                '<div class="cl-row-points">' + c.pts.map(function (p) {
                    return '<div class="cl-pt"><i class="cl-pt-i"></i><span class="cl-pt-t">' + p + '</span></div>';
                }).join('') + '</div></div></div>';
        }).join('');
        clCount.textContent = CHANGELOG.length;
    }
    function openChangelog() {
        renderChangelog();
        clBackdrop.hidden = false;
        clBackdrop.classList.remove('removing'); // v74：清除上一次关闭动画残留，避免 closing 防抖误拦
        // 强制重排后加 .show，触发果冻弹入动画
        void clBackdrop.offsetWidth;
        clBackdrop.classList.add('show');
    }
    function closeChangelog() {
        if (!clBackdrop || clBackdrop.classList.contains('removing')) return;
        clBackdrop.classList.add('removing');
        clBackdrop.classList.remove('show');
        setTimeout(function () {
            clBackdrop.hidden = true;
            clBackdrop.classList.remove('removing');
        }, 260);
    }
    // v74：关闭按钮 click + touchstart + pointerdown 三通道直接绑定（pointerdown 最即时，杜绝任何拦截路径）
    var clCloseBtn = document.getElementById('cl-close');
    if (clCloseBtn) {
        clCloseBtn.addEventListener('click', function (e) { e.stopPropagation(); closeChangelog(); });
        clCloseBtn.addEventListener('touchstart', function (e) { e.stopPropagation(); e.preventDefault(); closeChangelog(); }, { passive: false });
        clCloseBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); closeChangelog(); });
    }
    var verTag = document.getElementById('ver-tag');
    if (verTag) verTag.addEventListener('click', openChangelog);
    if (clBackdrop) {
        clBackdrop.addEventListener('click', function (e) {
            if (e.target === clBackdrop) closeChangelog(); // v73：仅点击遮罩空白关闭
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && clBackdrop && !clBackdrop.hidden && clBackdrop.classList.contains('show')) closeChangelog();
        });
    }

    // ---------------- 13.6 悬浮球功能区（桌面折叠球 + 手机常驻窄条；支持长按拖拽吸附、方向自适应展开、防误触收起） ----------------
    (function initFab() {
        var fab = document.getElementById('fab');
        if (!fab) return;
        // v102：注入细胞形态装饰层（折叠态细胞核 + 色散光晕），纯视觉、pointer-events none、不影响按钮与拖拽热区
        if (!fab.querySelector('.fab-cell-core')) {
            var cellGlow = document.createElement('i');
            cellGlow.className = 'fab-cell-glow';
            var cellCore = document.createElement('i');
            cellCore.className = 'fab-cell-core';
            fab.insertBefore(cellGlow, fab.firstChild);
            fab.insertBefore(cellCore, fab.firstChild);
        }
        var btns = Array.prototype.slice.call(fab.querySelectorAll('button'));
        var mapEl = document.getElementById('map');
        var isMobile = window.matchMedia && window.matchMedia('(max-width:768px)').matches;
        var open = false, openedAt = 0, closeTimer = null, ballTimer = null;
        function layout(doOpen) {
            if (doOpen === open) return;
            open = doOpen;
            openedAt = Date.now();
            clearTimeout(closeTimer);
            clearTimeout(ballTimer);
            if (doOpen) {
                fab.classList.remove('fab-closing', 'fab-ball-in');
                fab.classList.add('fab-open');
            } else {
                // v135：两阶段优雅收起——先保持完整面板缩放淡出(130ms)，再切换正圆球回弹归位(150ms)，零压扁长胶囊残影
                fab.classList.add('fab-closing');
                closeTimer = setTimeout(function () {
                    fab.classList.remove('fab-open', 'fab-closing');
                    fab.classList.add('fab-ball-in');
                    ballTimer = setTimeout(function () {
                        fab.classList.remove('fab-ball-in');
                    }, 150);
                }, 130);
            }
        }
        // —— 长按拖拽 + 智能吸附（quickLiquid 弹簧物理概念：拖拽结束果冻回弹吸附最近边缘） ——
        // v77：anchor 键名升级为 cd_fab_anchor77（旧位置作废）→ 初始位置强制回到右上角
        function loadAnchor() {
            try {
                var s = localStorage.getItem('cd_fab_anchor77');
                if (s) return JSON.parse(s);
            } catch (e) { /* ignore */ }
            return { side: 'right', off: 56 }; // 默认右上角
        }
        function applyAnchor(a) {
            if (!a || !a.side) return;
            fab.setAttribute('data-anchor', a.side);
            var off = Math.max(6, a.off || 0);
            if (a.side === 'left') { fab.style.right = ''; fab.style.bottom = ''; fab.style.left = '10px'; fab.style.top = off + 'px'; }
            else if (a.side === 'right') { fab.style.left = ''; fab.style.bottom = ''; fab.style.right = '10px'; fab.style.top = off + 'px'; }
            else if (a.side === 'top') { fab.style.left = off + 'px'; fab.style.top = '10px'; fab.style.right = ''; fab.style.bottom = ''; }
            else { fab.style.left = off + 'px'; fab.style.bottom = '10px'; fab.style.right = ''; fab.style.top = ''; }
        }
        applyAnchor(loadAnchor());
        var drag = { on: false, sx: 0, sy: 0, sx0: 0, sy0: 0, moved: false };
        fab.addEventListener('pointerdown', function (e) {
            if (e.target.closest && e.target.closest('button')) return;
            // v80：展开态（双排功能栏）一律禁用拖拽——浏览功能时不误吸走；折叠态长按可拖、沿边吸附
            if (fab.classList.contains('fab-open') || fab.classList.contains('fab-closing')) return;
            drag.on = true; drag.moved = false;
            drag.sx = e.clientX; drag.sy = e.clientY;
            var r = fab.getBoundingClientRect(), mr = mapEl.getBoundingClientRect();
            drag.sx0 = r.left - mr.left; drag.sy0 = r.top - mr.top;
            fab.classList.add('fab-dragging');
            if (fab.setPointerCapture) { try { fab.setPointerCapture(e.pointerId); } catch (err) { } }
            e.preventDefault();
        }, { passive: false });
        fab.addEventListener('pointermove', function (e) {
            if (!drag.on) return;
            if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 6) drag.moved = true;
            var mr = mapEl.getBoundingClientRect();
            var x = drag.sx0 + (e.clientX - drag.sx), y = drag.sy0 + (e.clientY - drag.sy);
            fab.style.left = Math.max(4, Math.min(x, mr.width - 66)) + 'px';
            fab.style.top = Math.max(4, Math.min(y, mr.height - 66)) + 'px';
            fab.style.right = ''; fab.style.bottom = '';
            e.preventDefault();
        }, { passive: false });
        function endDrag(e) {
            if (!drag.on) return;
            drag.on = false;
            fab.classList.remove('fab-dragging');
            var mr = mapEl.getBoundingClientRect(), r = fab.getBoundingClientRect();
            var dL = r.left - mr.left, dR = mr.right - r.right, dT = r.top - mr.top, dB = mr.bottom - r.bottom;
            var min = Math.min(dL, dR, dT, dB);
            // v76：沿边投影吸附（球停哪吸哪，保留拖拽手感，不强制中点）
            // 竖向 clamp 上限 = 视口高 - 展开面板高 - 底部安全边距（确保竖向展开后功能栏完整显示、不被视口截断）
            var EXPAND_H = 410, a;
            if (min === dL) a = { side: 'left', off: clampOff(r.top - mr.top, mr.height - EXPAND_H - 8, 56) };
            else if (min === dR) a = { side: 'right', off: clampOff(r.top - mr.top, mr.height - EXPAND_H - 8, 56) };
            else if (min === dT) a = { side: 'top', off: clampOff(r.left - mr.left, mr.width - 110, 150) };
            else a = { side: 'bottom', off: clampOff(r.left - mr.left, mr.width - 110, 150) }; // 避让左下比例尺(150)与右下缩放组(110)
            applyAnchor(a);
            try { localStorage.setItem('cd_fab_anchor77', JSON.stringify(a)); } catch (err) { /* ignore */ }
        }
        function clampOff(v, max, min) { return Math.max(min, Math.min(v, Math.max(min, max))); }
        ['pointerup', 'pointercancel'].forEach(function (t) { fab.addEventListener(t, endDrag, { passive: true }); });
        // v111：resize 后 FAB 被侧边栏遮住时自动移到右边
        function ensureFabVisible() {
            var mr = mapEl.getBoundingClientRect(), r = fab.getBoundingClientRect();
            if (r.left < mr.left + 10 || r.right > mr.right - 10 || r.top < mr.top + 10 || r.bottom > mr.bottom - 10) {
                applyAnchor({ side: 'right', off: 56 });
                try { localStorage.setItem('cd_fab_anchor77', JSON.stringify({ side: 'right', off: 56 })); } catch (e) {}
            }
        }
        window.addEventListener('resize', function () { setTimeout(ensureFabVisible, 100); });
        // v113：页面加载时也检查 FAB 可见性
        setTimeout(ensureFabVisible, 500);
        // —— 展开/收起（v81 统一事件委托：折叠态任意点击含触发球即展开；展开态点触发球/空白收缩、点功能按钮执行功能） ——
        fab.addEventListener('click', function (e) {
            if (drag.moved) { drag.moved = false; return; } // 拖拽后的 click 不触发展开
            var t = e.target.closest && e.target.closest('button');
            if (t && t.id === 'fab-trigger') { layout(!open); return; }
            if (t) return; // 功能按钮：执行功能，不折叠
            layout(!open);
        });
        // 触屏果冻跳跃 + 方向倾斜（react-tilt-button 方向逻辑）
        btns.forEach(function (b) {
            if (b._fabTouch) return;
            b._fabTouch = true;
            b.addEventListener('touchstart', function () {
                b.classList.add('fab-pop');
            }, { passive: true });
            ['touchend', 'touchcancel', 'touchleave'].forEach(function (t) {
                b.addEventListener(t, function () {
                    b.classList.remove('fab-pop');
                    b.classList.remove('tilt-l', 'tilt-r');
                }, { passive: true });
            });
            b.addEventListener('mouseenter', function (ev) {
                var r = b.getBoundingClientRect();
                var fromLeft = ev.clientX < r.left + r.width / 2;
                b.classList.add(fromLeft ? 'tilt-l' : 'tilt-r');
            });
            b.addEventListener('mouseleave', function () {
                b.classList.remove('tilt-l', 'tilt-r');
            });
        });
    })();

    // ---------------- 13.7 面板关闭（图层管理/地点搜索/数据说明）与恢复 ----------------
    (function initPanelClose() {
        var closes = document.querySelectorAll('.panel-close');
        Array.prototype.forEach.call(closes, function (x) {
            if (x._pc) return;
            x._pc = true;
            x.addEventListener('click', function () {
                var panel = x.closest('.panel');
                if (!panel || panel.classList.contains('panel-removing')) return;
                panel.classList.add('panel-removing');
                try { hideMeasureCard(); } catch (e) { }
                setTimeout(function () {
                    panel.hidden = true;
                    panel.classList.remove('panel-removing');
                    var restore = document.getElementById('panel-restore');
                    if (restore) restore.hidden = false;
                }, 320);
            });
        });
        var restore = document.getElementById('panel-restore');
        if (restore) restore.addEventListener('click', function () {
            // v77：打开前统一清除关闭动画残留类，杜绝快速多次开合时的动画叠加卡顿
            document.querySelectorAll('.sidebar .panel.panel-removing').forEach(function (p) { p.classList.remove('panel-removing'); });
            document.querySelectorAll('.sidebar .panel').forEach(function (p) {
                p.hidden = false;
            });
            restore.hidden = true;
        });
    })();

    // ---------------- 13.8 玻璃质感调节体系（Apple 式单轴主滑杆 + 高级微调双向联动，参考 glasskit 参数体系） ----------------
    (function initGlassSystem() {
        var docEl = document.documentElement;
        var glass = document.getElementById('set-glass');
        var glassVal = document.getElementById('set-glass-val');
        var advArea = document.getElementById('adv-area');
        var advToggle = document.getElementById('set-adv-toggle');
        var adv = {
            blur: document.getElementById('set-blur'),
            alpha: document.getElementById('set-alpha'),
            sheen: document.getElementById('set-sheen'),
            shadow: document.getElementById('set-shadow')
        };
        var advVal = {
            blur: document.getElementById('set-blur-val'),
            alpha: document.getElementById('set-alpha-val'),
            sheen: document.getElementById('set-sheen-val'),
            shadow: document.getElementById('set-shadow-val')
        };
        var satEl = document.getElementById('set-sat');
        var satVal = document.getElementById('set-sat-val');
        // v115：锚点按「光学结构」重定——薄段不再靠白底遮，而是低模糊 + 高边光；厚段维持磨砂高反
        // P0 边光 1.15 高于 P50，形成「薄而亮」的玻璃薄片感（旧版 P0 sheen 0.2 是错的）
        var P0 = { blur: 2, alpha: 8, sheen: 1.15, shadow: 0.18 };
        var P50 = { blur: 10, alpha: 50, sheen: 0.85, shadow: 0.55 };
        var P100 = { blur: 16, alpha: 96, sheen: 1.5, shadow: 1.6 };
        function clamp(v, mn, mx) { return Math.max(mn, Math.min(v, mx)); }
        function presetAt(g) {
            var a = g < 50 ? { from: P0, to: P50, t: g / 50 } : { from: P50, to: P100, t: (g - 50) / 50 };
            // v109：非线性 t 曲线——低区间更敏感
            a.t = Math.pow(a.t, 1.3);
            return {
                blur: Math.round(a.from.blur + (a.to.blur - a.from.blur) * a.t),
                alpha: Math.round(a.from.alpha + (a.to.alpha - a.from.alpha) * a.t),
                sheen: +(a.from.sheen + (a.to.sheen - a.from.sheen) * a.t).toFixed(2),
                shadow: +(a.from.shadow + (a.to.shadow - a.from.shadow) * a.t).toFixed(2)
            };
        }
        function labelOf(v) { var x = Math.round(v); return x <= 2 ? '弱' : x <= 4 ? '偏弱' : x === 5 ? '中' : x <= 7 ? '偏强' : '强'; }
        function glassLabel(g) { return g <= 15 ? '轻薄' : g <= 40 ? '偏透' : g <= 70 ? '中' : g <= 88 ? '偏厚' : '厚重'; }
        var currentGlass = { blur: 7, alpha: 35, sheen: 0.93, shadow: 0.42 };
        function writeVars(v) {
            currentGlass = { blur: v.blur, alpha: v.alpha, sheen: v.sheen, shadow: v.shadow };
            docEl.style.setProperty('--glass-blur', v.blur + 'px');
            // v115：删掉「blur<3 就把 alpha 硬抬到 60%」——它是「切到轻薄反而不透」的根因之一
            // 白天 8% 只作可读性护栏，夜间 62% 保证深底浅字；其余全部交给滑杆本身
            var night = document.body.classList.contains('theme-night');
            var aFloor = night ? 62 : 8;
            var aVal = Math.max(v.alpha, aFloor);
            docEl.style.setProperty('--glass-alpha', (aVal / 100).toFixed(2));
            docEl.style.setProperty('--glass-sheen', v.sheen.toFixed(2));
            docEl.style.setProperty('--glass-shadow', v.shadow.toFixed(2));
            // v115 边缘透光强度：薄段 0.90 → 厚段 1.00，配合 style.css 的 Rim / Specular / Refraction 三层
            docEl.style.setProperty('--glass-edge', (0.9 + Math.min(aVal / 100, 1) * 0.1).toFixed(2));
        }
        window.__refreshGlassVars = function () { writeVars(currentGlass); };
        function saveState(s) { try { localStorage.setItem('cd_glass72', JSON.stringify(s)); } catch (e) { } }
        function syncGlassUI(g, v) {
            glass.value = g;
            adv.blur.value = v.blur; adv.alpha.value = v.alpha;
            adv.sheen.value = Math.round(clamp(v.sheen / 1.5 * 10, 0, 10));
            adv.shadow.value = Math.round(clamp(v.shadow / 1.6 * 10, 0, 10));
            advVal.blur.textContent = v.blur + 'px';
            advVal.alpha.textContent = v.alpha + '%';
            advVal.sheen.textContent = labelOf(v.sheen / 1.5 * 10);
            advVal.shadow.textContent = labelOf(v.shadow / 1.6 * 10);
            glassVal.textContent = glassLabel(g);
        }
        // 主滑杆 → 预设联动（同步高级滑杆 UI + 变量）
        function applyMain() {
            var g = clamp(parseFloat(glass.value), 0, 100);
            var v = presetAt(g);
            writeVars(v);
            syncGlassUI(g, v);
            applySat();
            saveState({ glass: g, blur: v.blur, alpha: v.alpha, sheen: v.sheen, shadow: v.shadow });
        }
        // v115：对外暴露唯一入口——「恢复默认」及任何外部重置必须走这里，杜绝滑杆与 CSS 变量脱钩
        window.applyGlassPreset = function (g) {
            glass.value = clamp(g, 0, 100);
            applyMain();
        };
        // 高级微调 → 写变量 + 反推主滑杆相对强度（v130 对齐 P0..P100 区间）
        function applyAdv() {
            var v = {
                blur: clamp(parseFloat(adv.blur.value), 0, 40),
                alpha: clamp(parseFloat(adv.alpha.value), 0, 100),
                sheen: +(clamp(parseFloat(adv.sheen.value), 0, 10) / 10 * 1.5).toFixed(2),
                shadow: +(clamp(parseFloat(adv.shadow.value), 0, 10) / 10 * 1.6).toFixed(2)
            };
            writeVars(v);
            var b = clamp((v.blur - P0.blur) / (P100.blur - P0.blur), 0, 1);
            var a = clamp((v.alpha - P0.alpha) / (P100.alpha - P0.alpha), 0, 1);
            var sn = clamp(v.sheen / P100.sheen, 0, 1);
            var sh = clamp((v.shadow - P0.shadow) / (P100.shadow - P0.shadow), 0, 1);
            var g = Math.round((b + a + sn + sh) / 4 * 100);
            glass.value = g;
            glassVal.textContent = glassLabel(g);
            advVal.blur.textContent = v.blur + 'px';
            advVal.alpha.textContent = v.alpha + '%';
            advVal.sheen.textContent = labelOf(parseFloat(adv.sheen.value));
            advVal.shadow.textContent = labelOf(parseFloat(adv.shadow.value));
            applySat();
            saveState({ glass: g, blur: v.blur, alpha: v.alpha, sheen: v.sheen, shadow: v.shadow });
        }
        function applySat() {
            var sat = satEl ? parseFloat(satEl.value) : 150;
            docEl.style.setProperty('--glass-sat', (sat / 100).toFixed(2));
            if (satVal) satVal.textContent = sat + '%';
            try { var g = JSON.parse(localStorage.getItem('cd_glass') || 'null'); if (!g) g = {}; g.sat = sat; localStorage.setItem('cd_glass', JSON.stringify(g)); } catch (e) { }
        }
        // 高级设置折叠区（v74：hidden 与 open 类完全同步，去掉无条件 add 与延时收起，杜绝展开后自动折叠/状态错乱）
        if (advArea && advToggle) {
            advToggle.addEventListener('click', function () {
                var on = advArea.classList.toggle('open');
                advArea.hidden = !on;
                advToggle.textContent = on ? '收起' : '展开';
                try { localStorage.setItem('cd_adv_open', on ? '1' : '0'); } catch (e) { }
            });
            try {
                if (localStorage.getItem('cd_adv_open') === '1') {
                    advArea.hidden = false;
                    advArea.classList.add('open');
                    advToggle.textContent = '收起';
                }
            } catch (e) { }
        }
        // 加载：新键优先，保留用户高级微调值不再被 applyMain() 冲掉
        function load() {
            try {
                var gSat = JSON.parse(localStorage.getItem('cd_glass') || 'null');
                if (satEl && gSat && gSat.sat !== undefined) satEl.value = gSat.sat;
            } catch (e) {}
            try {
                var s = JSON.parse(localStorage.getItem('cd_glass72') || 'null');
                if (s && s.glass !== undefined && s.blur !== undefined) {
                    var v = {
                        blur: clamp(parseFloat(s.blur), 0, 40),
                        alpha: clamp(parseFloat(s.alpha), 0, 100),
                        sheen: clamp(parseFloat(s.sheen != null ? s.sheen : 0.93), 0, 1.5),
                        shadow: clamp(parseFloat(s.shadow != null ? s.shadow : 0.42), 0, 1.6)
                    };
                    writeVars(v);
                    syncGlassUI(clamp(parseFloat(s.glass), 0, 100), v);
                    applySat();
                    return;
                }
            } catch (e) { }
            try {
                var g0 = JSON.parse(localStorage.getItem('cd_glass') || 'null');
                var gs = localStorage.getItem('cd_gl_set-sheen');
                var gsh = localStorage.getItem('cd_gl_set-shadow');
                if (g0 && g0.blur !== undefined) {
                    adv.blur.value = g0.blur; adv.alpha.value = g0.alpha;
                    if (satEl && g0.sat !== undefined) satEl.value = g0.sat;
                    if (gs !== null) adv.sheen.value = clamp(parseFloat(gs), 0, 10);
                    if (gsh !== null) adv.shadow.value = clamp(parseFloat(gsh), 0, 10);
                    applyAdv(); return;
                }
            } catch (e) { }
            applyMain();
        }
        load();
        glass.addEventListener('input', function () { applyMain(); });
        adv.blur.addEventListener('input', function () { applyAdv(); });
        adv.alpha.addEventListener('input', function () { applyAdv(); });
        adv.sheen.addEventListener('input', function () { applyAdv(); });
        adv.shadow.addEventListener('input', function () { applyAdv(); });
        if (satEl) satEl.addEventListener('input', function () { applySat(); });
        // 液态折射增强：桌面默认开、移动端自动关；SVG 位移滤镜 + 错位层仅作用于侧边栏与设置面板
        var refractBtn = document.getElementById('set-refract');
        if (refractBtn) {
            var refractDefault = !(window.matchMedia && window.matchMedia('(max-width:768px)').matches);
            var refractOn = refractDefault;
            try {
                var rv = localStorage.getItem('cd_refract');
                if (rv === '0' || rv === '1') refractOn = rv === '1';
            } catch (e) { }
            function paintRefract() {
                document.body.classList.toggle('refraction', refractOn);
                refractBtn.textContent = refractOn ? '开启' : '关闭';
            }
            paintRefract();
            refractBtn.addEventListener('click', function () {
                refractOn = !refractOn;
                paintRefract();
                try { localStorage.setItem('cd_refract', refractOn ? '1' : '0'); } catch (e) { }
            });
        }
    })();

    // ---------------- 13.9 面板点击穿透拦截（玻璃弹层点击/触摸不触发地图 / 不误关悬浮球） ----------------
    (function initPanelGuard() {
        ['settings-panel', 'basemap-panel', 'mark-panel', 'legend-panel', 'records-panel', 'export-panel', 'spatial-panel', 'attr-panel', 'cl-card', 'map-toast'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            if (typeof L !== 'undefined' && L.DomEvent && L.DomEvent.disableScrollPropagation) {
                L.DomEvent.disableScrollPropagation(el);
            }
            ['mousedown', 'pointerdown', 'pointermove', 'pointerup', 'click', 'dblclick', 'touchstart', 'touchmove', 'touchend'].forEach(function (t) {
                el.addEventListener(t, function (e) { e.stopPropagation(); }, false);
            });
            ['wheel', 'mousewheel', 'DOMMouseScroll'].forEach(function (t) {
                el.addEventListener(t, function (e) { e.stopPropagation(); }, { passive: true });
            });
        });
        ['click', 'dblclick'].forEach(function (t) {
            var el = document.getElementById('measure-result');
            if (el) el.addEventListener(t, function (e) { e.stopPropagation(); }, false);
        });
        var zc = document.getElementById('zoom-ctrl');
        if (zc) ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart'].forEach(function (t) {
            zc.addEventListener(t, function (e) { e.stopPropagation(); }, false);
        });
        var fab = document.getElementById('fab');
        if (fab) fab.addEventListener('mousedown', function (e) {
            if (e.target.closest && e.target.closest('button')) return;
            e.stopPropagation();
        }, false);
        // v90：悬浮球展开面板 dblclick 源头拦截——双击面板/按钮不再冒泡到 Leaflet 容器触发地图双击缩放
        if (fab) fab.addEventListener('dblclick', function (e) { e.stopPropagation(); }, false);
    })();


    // ---------------- 13.10 v114：自建要素渲染 / 选中 / 改形状 / 整体移动 / 删除 ----------------
    var customLayer = L.layerGroup().addTo(map);
    var cfSelId = null;
    // v122：显隐由 cfPairOn（文件|地类）接管，旧的全局 cfKindOn 已废弃（保留空对象只为极端老代码不炸）
    var cfKindOn = {};
    var cfEditing = null;
    // v114：要素自身被点中的时间戳。Leaflet 会先派发图层 click、再派发地图 click，
    // 用这个时间差区分「点中要素」与「点空白」，否则详情卡刚打开就被空白点击逻辑关掉
    var cfHitTs = 0;

    function round6(v) { return Math.round(v * 1e6) / 1e6; }
    function cfLatLngs(f) { return cfCoordList(f).map(function (c) { var pt = toMapCoord(c); return L.latLng(pt[0], pt[1]); }); }
    // 屏幕经纬度 → 入库坐标（与既有 geojson 一致：统一存 GCJ-02 底图坐标）
    function fromMapLatLng(ll) {
        var c = gcjMode ? [ll.lat, ll.lng] : wgs2gcj([ll.lat, ll.lng]);
        return [round6(c[1]), round6(c[0])];
    }
    function writeGeomFromLatLngs(f, lls) {
        var cs = lls.map(fromMapLatLng);
        if (f.geometry.type === 'Point') { f.geometry.coordinates = cs[0]; return; }
        if (f.geometry.type === 'LineString') { f.geometry.coordinates = cs; return; }
        var ring = cs.slice();
        if (ring.length >= 3 && (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1])) {
            ring.push([ring[0][0], ring[0][1]]);
        }
        f.geometry.coordinates = [ring];
    }
    function cfGeoLabel(t) { return t === 'Point' ? '点' : t === 'LineString' ? '线' : '面'; }

    function cfStyle(f, sel) {
        var col = cfColor(f.properties.kind);
        if (f.geometry.type === 'Point') {
            return { radius: sel ? 10 : 7.5, color: '#ffffff', weight: sel ? 3.5 : 2.5, fillColor: col, fillOpacity: 1 };
        }
        if (f.geometry.type === 'LineString') {
            return { color: col, weight: sel ? 6.5 : 4, opacity: .95, lineJoin: 'round', lineCap: 'round' };
        }
        return { color: col, weight: sel ? 3.5 : 2.5, fillColor: col, fillOpacity: sel ? .3 : .16, dashArray: '5 6' };
    }

    function renderCustom() {
        // v114l：permanent tooltip 的 DOM 不会随 clearLayers 一起消失——每次重绘（选中/取消/改属性/导入）
        // 都会再生成一份，旧的不清就会在地图上叠出重影标签。重绘前先把旧标签 DOM 抹掉。
        Array.prototype.forEach.call(document.querySelectorAll('.cf-tag'), function (n) {
            if (n.parentNode) n.parentNode.removeChild(n);
        });
        customLayer.clearLayers();
        customFeatures.forEach(function (f) {
            if (cfEditing && String(cfEditing.id) === String(f.id)) return;
            if (!cfRowVisible(f)) return;
            // v137：专题可视化为热力图，或目标仅看单一内置类型时，隐藏自建点避免重复要素（保留自建线/面）
            if (f.geometry && f.geometry.type === 'Point') {
                if (vizOverlayState.mode === 'heat') return;
                if (vizOverlayState.target !== 'all' && vizOverlayState.target !== 'custom') return;
            }
            // v114 加固：单条记录坐标畸形（例如 Polygon 少了外环那一层）时只跳过它，
            // 不能让一条坏数据把整个自建图层和选中/弹卡链路一起打挂
            try {
            var coords = cfCoordList(f);
            if (!coords.length) return;
            var lls = cfLatLngs(f);
            if (!lls.length || lls.some(function (l) { return !l || !isFinite(l.lat) || !isFinite(l.lng); })) return;
            var sel = cfSelHas(f.id);
            var dim = cfSelIds.length > 1 && !sel;   // 多选时未选中的退到背景，选中项自己跳出来
            var col = cfColor(f.properties.kind);
            // 选中光晕：白色描边衬底，任何底图上都能看出"被选中"
            if (sel && f.geometry.type === 'LineString') {
                customLayer.addLayer(L.polyline(lls, { color: '#ffffff', weight: 11, opacity: .9, lineJoin: 'round' }));
            } else if (sel && f.geometry.type === 'Polygon') {
                customLayer.addLayer(L.polygon(lls, { color: '#ffffff', weight: 9, opacity: .85, fillColor: '#ffffff', fillOpacity: .12 }));
            }
            var st = cfStyle(f, sel);
            if (dim) {
                st.dim = true;                       // 只做标记，供验收探针统计
                st.opacity = (st.opacity == null ? 1 : st.opacity) * .32;
                if (st.fillOpacity != null) st.fillOpacity *= .5;
            }
            var layer;
            if (f.geometry.type === 'Point') layer = L.circleMarker(lls[0], st);
            else if (f.geometry.type === 'LineString') {
                layer = L.polyline(lls, st);
                if (f.properties.kind === '道路') layer.setStyle({ dashArray: '9 6' });
            } else {
                layer = L.polygon(lls, st);
            }
            // v125 C3：要素量较大（>60）时常驻标签降级为 hover 提示——每条 permanent tooltip 都是
            // 一个常驻 DOM 节点，几百条同时挂着会撑爆 overlay 层；少量要素时仍保留常驻标签便于对照。
            var manyCf = customFeatures.length > 60;
            layer.bindTooltip(
                '<span class="cf-tip-name">' + esc(f.properties.name) + '</span>' +
                '<span class="cf-tip-meta">' + esc(f.properties.kind) + ' · ' + cfGeoLabel(f.geometry.type) + '</span>',
                { permanent: !manyCf, direction: f.geometry.type === 'Point' ? 'top' : 'center', offset: f.geometry.type === 'Point' ? [0, -10] : [0, 0], className: 'cf-tag', opacity: 1 }
            );
            layer.on('click', function (e) {
                if (e.originalEvent) L.DomEvent.stop(e.originalEvent);
                if (APP_MODE === 'spatial' && window.__spatial && window.__spatial.onFeatureClick) {
                    if (window.__spatial.onFeatureClick(f, (f.properties && f.properties.name) || '')) return;
                }
                if (markMode || measure.mode || cfEditing) return;
                cfHitTs = Date.now();
                // v122：Shift 点击 = 追加/取消该点（多选），普通点击 = 单选并打开详情卡
                var additive = !!(e.originalEvent && e.originalEvent.shiftKey);
                selectCf(f.id, false, additive);
            });
            layer.on('mouseover', function () { if (!sel) layer.setStyle({ weight: f.geometry.type === 'Point' ? 10 : (f.geometry.type === 'LineString' ? 6.5 : 4) }); });
            layer.on('mouseout', function () { layer.setStyle(st); });
            customLayer.addLayer(layer);
            } catch (eOne) {
                if (window.console && console.warn) console.warn('[cf] 跳过畸形要素', f && f.id, eOne);
            }
        });
        syncCfCounts();
    }

    // ------- v122：多选（Shift 点选追加 / Ctrl+A 全选可见 / Esc 清空 / Delete 删选中） -------
    var cfSelIds = [];                     // 多选集合（唯一真源）；cfSelId 仍表示"主选中"，兼容旧链路
    function cfSelHas(id) {
        for (var i = 0; i < cfSelIds.length; i++) if (String(cfSelIds[i]) === String(id)) return true;
        return false;
    }
    function cfSelIndexOf(id) {
        for (var i = 0; i < cfSelIds.length; i++) if (String(cfSelIds[i]) === String(id)) return i;
        return -1;
    }
    function updateCfSelBar() {
        var bar = document.getElementById('cf-selbar');
        if (!bar) return;
        if (!cfSelIds.length) { bar.hidden = true; bar.innerHTML = ''; return; }
        var byKind = {}, n = 0;
        cfSelIds.forEach(function (id) {
            var f = cfById(id);
            if (!f) return;
            var k = cfKindOf(f);
            byKind[k] = (byKind[k] || 0) + 1; n++;
        });
        var parts = Object.keys(byKind).map(function (k) { return k + ' ' + byKind[k]; });
        bar.hidden = false;
        bar.innerHTML = '<span class="cf-sel-n">已选 ' + n + ' 个</span>' +
            '<span class="cf-sel-kinds">' + esc(parts.join(' · ')) + '</span>' +
            '<button type="button" class="cf-sel-btn danger" data-cf-sel="del">删除选中</button>' +
            '<button type="button" class="cf-sel-btn" data-cf-sel="clear">取消</button>';
    }

    function selectCf(id, zoom, additive) {
        if (poiSel.ids.length) { poiSel.ids = []; poiSelPaint(); updatePoiSelBar(); }
        var f = cfById(id);
        if (!f) return;
        setAppMode('select');
        var card = document.getElementById('cf-card');
        if (additive) {
            // Shift：只增减集合，不弹详情卡，靠底部选择条与地图高亮做实时预览
            var i = cfSelIndexOf(f.id);
            if (i >= 0) cfSelIds.splice(i, 1); else cfSelIds.push(String(f.id));
            cfSelId = cfSelIds.length ? cfSelIds[cfSelIds.length - 1] : null;
            if (card && cfSelIds.length !== 1) card.classList.remove('open');
            renderCustom();
            updateCfSelBar();
            if (cfSelIds.length === 1) openCfCard(cfById(cfSelIds[0]));
            return;
        }
        cfPairOn[cfPairKey(f)] = true;      // 从列表点进来时，即使该类被隐藏也先恢复可见
        cfSelIds = [String(f.id)];
        cfSelId = f.id;
        renderCustom();
        openCfCard(f);
        updateCfSelBar();
        try { if (window.__attrTable && window.__attrTable.focusUid) window.__attrTable.focusUid('c:' + String(f.id)); } catch (e) { }
        if (zoom) {
            var lls = cfLatLngs(f);
            if (lls.length === 1) map.setView(lls[0], Math.max(map.getZoom(), 16));
            else map.fitBounds(L.latLngBounds(lls).pad(0.25));
        }
    }
    function clearCfSel() {
        if (cfEditing) stopCfEdit();
        cfSelId = null;
        cfSelIds = [];
        var card = document.getElementById('cf-card');
        if (card) card.classList.remove('open');
        if (APP_MODE === 'select') APP_MODE = 'idle';
        renderCustom();
        updateCfSelBar();
    }
    function showCfKind(kind, on) {
        if (!on) return;
        customFeatures.forEach(function (f) { if (cfKindOf(f) === kind) cfPairOn[cfPairKey(f)] = true; });
        renderCustom();
    }
    // 批量删除：一次确认，逐条走编辑权限校验（锁定的线要素不会被顺手删掉）
    function deleteCfIds(ids) {
        ids = (ids || []).filter(function (id) { return !!cfById(id); });
        if (!ids.length) return;
        var names = ids.map(function (id) { return cfById(id).properties.name; });
        var sample = names.slice(0, 4).join('、') + (names.length > 4 ? ' 等' : '');
        if (!window.confirm('删除选中的 ' + ids.length + ' 个要素？\n' + sample + '\n删除后图层计数、搜索与图例同步更新，不可恢复')) return;
        var blocked = 0;
        ids.forEach(function (id) {
            var f = cfById(id);
            if (!f || !editAllowed(f)) { blocked++; return; }
            customFeatures = customFeatures.filter(function (x) { return String(x.id) !== String(id); });
        });
        cfSelIds = cfSelIds.filter(function (id) { return !!cfById(id); });
        cfSelId = cfSelIds.length ? cfSelIds[cfSelIds.length - 1] : null;
        if (cfEditing) stopCfEdit();
        var card = document.getElementById('cf-card');
        if (card && !cfSelIds.length) card.classList.remove('open');
        if (!cfSelIds.length && (APP_MODE === 'select' || APP_MODE === 'edit' || APP_MODE === 'move')) APP_MODE = 'idle';
        saveCustom(); renderCustom(); syncCfCats(); updateCounts(); refreshSearch();
        try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
        updateCfSelBar();
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        if (blocked) toast('已删除 ' + (ids.length - blocked) + ' 个；' + blocked + ' 个被编辑权限锁定未删', true);
        else toast('已删除 ' + (ids.length - blocked) + ' 个要素');
    }
    function selectAllCfVisible() {
        var vis = customFeatures.filter(function (f) { return cfRowVisible(f); });
        if (!vis.length) { toast('当前没有可见的自建要素', true); return; }
        if (vis.length > 300) { toast('可见要素太多（' + vis.length + '），请先在大分类里取消勾选再全选', true); return; }
        setAppMode('select');
        cfSelIds = vis.map(function (f) { return String(f.id); });
        cfSelId = cfSelIds[cfSelIds.length - 1];
        var card = document.getElementById('cf-card');
        if (card && cfSelIds.length > 1) card.classList.remove('open');
        renderCustom(); updateCfSelBar();
        toast('已全选 ' + cfSelIds.length + ' 个要素' +
            (window.innerWidth <= 640 ? '' : '（Shift 点击可增减，Delete 删除）'));
    }
    // 选择条：实时预览选中数量与地类分布，并提供批量删除 / 取消
    (function initCfSelBar() {
        var host = document.getElementById('map');
        if (!host || document.getElementById('cf-selbar')) return;
        var bar = document.createElement('div');
        bar.id = 'cf-selbar';
        bar.className = 'cf-selbar';
        bar.hidden = true;
        bar.addEventListener('click', function (e) {
            var t = e.target;
            var act = (t && t.getAttribute) ? t.getAttribute('data-cf-sel') : null;
            if (act === 'del') deleteCfIds(cfSelIds.slice());
            else if (act === 'clear') clearCfSel();
        });
        host.appendChild(bar);
    })();
    document.addEventListener('keydown', function (e) {
        var t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
        if (e.key === 'Escape') {
            var lyStudio = document.getElementById('layout-studio');
            if (lyStudio && !lyStudio.hidden) {
                if (window.__layoutStudio && window.__layoutStudio.handleEsc) window.__layoutStudio.handleEsc();
                return;
            }
            var zmBg = document.getElementById('zone-modal-backdrop');
            if (zmBg && !zmBg.hidden) { zmBg.hidden = true; return; }
            if (APP_MODE === 'spatial' && window.__spatial && window.__spatial.isInteracting && window.__spatial.isInteracting()) {
                window.__spatial.stopInteraction();
                toast('已退出空间分析绘制/选点');
                return;
            }
            var legP = document.getElementById('legend-panel');
            if (legP && !legP.hidden) { legP.hidden = true; return; }
            var recP = document.getElementById('records-panel');
            var spP = document.getElementById('spatial-panel');
            if ((expPanel && expPanel.classList.contains('open')) ||
                (settingsPanel && settingsPanel.classList.contains('open')) ||
                (basemapPanel && basemapPanel.classList.contains('open')) ||
                (markPanel && markPanel.classList.contains('open')) ||
                (spP && !spP.hidden) ||
                (recP && !recP.hidden)) {
                closeFloatingPanels();
                return;
            }
            var expPop = document.getElementById('attr-export-pop');
            if (expPop && !expPop.hidden) { expPop.hidden = true; return; }
            var colsPop = document.getElementById('attr-cols-pop');
            if (colsPop && !colsPop.hidden) { colsPop.hidden = true; return; }
            var attrP = document.getElementById('attr-panel');
            if (attrP && !attrP.hidden) {
                var stAttr = (window.__attrTable && window.__attrTable.getState) ? window.__attrTable.getState() : null;
                if (stAttr && stAttr.selectedIds && stAttr.selectedIds.length) {
                    window.__attrTable.clearSel();
                } else if (window.__attrTable && window.__attrTable.close) {
                    window.__attrTable.close();
                }
                return;
            }
            if (cfEditing) { stopCfEdit(); toast('已退出编辑（改动已保存）'); return; }
            if (poiSel.ids.length) { clearPoiSel(); return; }
            if (cfSelIds.length) clearCfSel();
            return;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && poiSel.ids.length) {
            e.preventDefault();
            poiBatchDelete(poiSel.ids.slice());
            return;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && cfSelIds.length) {
            e.preventDefault();
            deleteCfIds(cfSelIds.slice());
            return;
        }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
            var attrPanelEl = document.getElementById('attr-panel');
            if (attrPanelEl && !attrPanelEl.hidden && !attrPanelEl.classList.contains('minimized') &&
                window.__attrTable && window.__attrTable.selectAllView) {
                e.preventDefault();
                window.__attrTable.selectAllView();
                return;
            }
            if (customFeatures.length) { e.preventDefault(); selectAllCfVisible(); }
        }
    });

    // v124：内置点多选条的两个按钮 + 批量删除
    function poiBatchDelete(ids) {
        if (!ids.length) return;
        if (!window.confirm('删除选中的 ' + ids.length + ' 个点位？\n\n只删这些点，图层与其它点不受影响；可在图层管理下方的「恢复已删点位」一键还原。')) return;
        poiBatchDel = true;
        ids.forEach(function (id) { var mk = POI_MK[id]; if (mk) deletePoi(mk.__pKey, id); });
        poiBatchDel = false;
        poiSel.ids = [];
        poiSelPaint();
        updatePoiSelBar();
        toast('已删除选中的 ' + ids.length + ' 个点位');
    }
    document.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-poi-sel]') : null;
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        var act = b.getAttribute('data-poi-sel');
        if (act === 'clear') { clearPoiSel(); return; }
        if (act === 'del') poiBatchDelete(poiSel.ids.slice());
    });

    // ---- v114 P1-I：模式互斥状态机（idle / measure / mark(绘制) / select / edit(顶点) / move(整体移动)）----
    // 所有入口统一走 setAppMode(next)：先把不属于 next 的模式全部收干净，再切过去。
    // 这样「绘制中切测距」「编辑中开面板」「测量中开详情卡」都不会留下草稿或点不动的按钮。
    var APP_MODE = 'idle';
    var appModeBusy = false;
    function setAppMode(next) {
        if (appModeBusy) return APP_MODE;
        appModeBusy = true;
        try {
            if (next !== 'measure' && (measure.mode || measure.pts.length || (measure.dots && measure.dots.length))) clearMeasure();
            if (next !== 'mark' && (markMode || markPts.length || markLayer || markLine)) exitMark();
            if (next !== 'spatial' && window.__spatial && window.__spatial.stopInteraction) window.__spatial.stopInteraction();
            if (next !== 'edit' && cfEditing) stopCfEdit();   // 顶点编辑与任何其他模式都不共存（含 move）
            if (next !== 'select' && next !== 'edit' && next !== 'move' && cfSelId !== null) clearCfSel();
            // 面板也归模式管：非 mark 模式一律收起自建要素面板，避免它和详情卡/测量卡叠在一起
            if (next !== 'mark') {
                var mpn = document.getElementById('mark-panel');
                if (mpn && mpn.classList.contains('open')) mpn.classList.remove('open');
            }
            APP_MODE = next;
        } catch (e) {
            if (window.console && console.warn) console.warn('[mode] 切换异常', next, e);
        }
        appModeBusy = false;
        try {
            if (next === 'edit' || next === 'move') map.dragging.disable();
            else map.dragging.enable();
        } catch (e2) { }
        return APP_MODE;
    }
    // 验收探针：不改变任何状态，只报当前模式与各分支残留
    window.__appMode = function () {
        return JSON.stringify({
            mode: APP_MODE,
            measure: measure.mode || null,
            measurePts: measure.pts.length,
            mark: markMode,
            markPts: markPts.length,
            editing: !!cfEditing,
            sel: cfSelId,
            selCount: cfSelIds.length,
            selBar: (function () { var b = document.getElementById('cf-selbar'); return b ? (b.hidden ? '' : b.textContent.replace(/\s+/g, ' ').trim()) : null; })(),
            cfRows: document.querySelectorAll('#cf-layer-box .cf-kind-sub').length,
            cfFiles: document.querySelectorAll('#cf-layer-box .cf-file-item').length,
            dim: (function () { var n = 0; customLayer.eachLayer(function (l) { if (l.options && l.options.dim) n++; }); return n; })(),
            handles: document.querySelectorAll('.cf-handle-icon').length,
            dragging: !!(map.dragging && map.dragging.enabled()),
            distBtn: document.getElementById('btn-distance') ? document.getElementById('btn-distance').classList.contains('active') : null,
            areaBtn: document.getElementById('btn-area') ? document.getElementById('btn-area').classList.contains('active') : null,
            markBtn: btnMark ? btnMark.classList.contains('active') : null
        });
    };

    function openCfCard(f) {
        var card = document.getElementById('cf-card');
        if (!card) return;
        document.getElementById('cf-name').value = f.properties.name || '';
        var cfKindEl = document.getElementById('cf-kind');
        var kindVal = f.properties.kind || '设施点';
        if (cfKindEl) {
            var hasOpt = Array.prototype.some.call(cfKindEl.options, function (o) { return o.value === kindVal; });
            if (!hasOpt) {
                var extraOpt = document.createElement('option');
                extraOpt.value = kindVal;
                extraOpt.textContent = kindVal;
                cfKindEl.appendChild(extraOpt);
            }
            cfKindEl.value = kindVal;
        }
        document.getElementById('cf-remark').value = f.properties.remark || '';
        var badge = document.getElementById('cf-badge');
        if (badge) badge.innerHTML = '<span class="cf-badge-dot" style="background:' + cfColor(f.properties.kind) + '"></span>' + esc(f.properties.kind) + ' · ' + cfGeoLabel(f.geometry.type) + ' · ' + cfCoordList(f).length + ' 节点';
        var hint = document.getElementById('cf-hint');
        if (hint) hint.textContent = '改属性点「保存属性」；拖动顶点改形状，或「整体移动」拖动整个要素，改动即时落库';
        // 窄屏：详情卡整宽铺在底部，会和左侧「自建要素」面板叠在一起，开卡时先把面板收起
        if (window.innerWidth <= 1024) {
            var mp = document.getElementById('mark-panel');
            if (mp && mp.classList.contains('open')) {
                mp.classList.remove('open');
                if (markMode) { exitMark(); toast('已退出绘制，查看要素详情'); }
            }
        }
        syncCardEditBtns(f);   // v114 P2-2：卡片打开即按当前编辑权限决定三个几何按钮能否点
        card.classList.add('open');
        if (typeof forceBackdropResample === 'function') forceBackdropResample(card);
    }

    function saveCfCard() {
        var f = cfById(cfSelId);
        if (!f) return;
        var name = (document.getElementById('cf-name').value || '').trim();
        if (!name) { toast('名称不能为空', true); return; }
        var kind = document.getElementById('cf-kind').value;
        var remark = (document.getElementById('cf-remark').value || '').trim();
        f.properties.name = name;
        f.properties.kind = kind;
        f.properties.remark = remark;
        f.ts = Date.now();
        saveCustom();
        renderCustom();
        syncCfCats();
        refreshSearch();
        // v114i 修：改名/改类型后左栏「我的自建要素」列表行仍是旧名称与旧类型（列表由 renderMarkList 生成，
        // 这里此前漏了刷新），补上后名称、类型徽标、节点数一并同步
        try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        openCfCard(f);
        toast('属性已保存：' + name + '（' + kind + '），图层 / 搜索 / 图例已同步');
    }

    function deleteCf(id) {
        var f = cfById(id);
        if (!f) return;
        if (!editAllowed(f)) { toast('删除已锁定：' + editOffTip(f.geometry.type).replace(/[（）]/g, ''), true); return; }
        if (!window.confirm('确定删除「' + f.properties.name + '」？删除后该要素也会从图层、搜索与图例中移除')) return;
        customFeatures = customFeatures.filter(function (x) { return String(x.id) !== String(id); });
        cfSelIds = cfSelIds.filter(function (sid) { return String(sid) !== String(id); });
        if (cfSelId !== null && String(cfSelId) === String(id)) cfSelId = cfSelIds.length ? cfSelIds[cfSelIds.length - 1] : null;
        if (cfEditing && String(cfEditing.id) === String(id)) stopCfEdit();
        saveCustom();
        var card = document.getElementById('cf-card');
        if (card && !cfSelIds.length) card.classList.remove('open');
        if (!cfSelIds.length && (APP_MODE === 'select' || APP_MODE === 'edit' || APP_MODE === 'move')) APP_MODE = 'idle';
        renderCustom();
        syncCfCats();
        updateCounts();
        refreshSearch();
        updateCfSelBar();
        try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        toast('已删除「' + f.properties.name + '」，搜索与图例同步移除');
    }

    // ---- 改形状：顶点拖拽（等价 OpenLayers Modify）----
    function redrawEditGhost(f) {
        var g = cfEditing.ghost;
        g.clearLayers();
        var col = cfColor(f.properties.kind);
        if (f.geometry.type === 'Point') {
            g.addLayer(L.circleMarker(cfEditing.lls[0], { radius: 10, color: '#ffffff', weight: 3, fillColor: col, fillOpacity: .95 }));
        } else if (f.geometry.type === 'LineString') {
            g.addLayer(L.polyline(cfEditing.lls, { color: col, weight: 4, opacity: .9, dashArray: '4 6', lineJoin: 'round' }));
        } else {
            g.addLayer(L.polygon(cfEditing.lls, { color: col, weight: 2.5, fillColor: col, fillOpacity: .2, dashArray: '4 6' }));
        }
    }
    // 顶点拖拽落库（drag 事件与 document mouseup 双通道，防止个别浏览器只给 drag 不给 dragend）
    function commitShapeEdit(f) {
        if (!cfEditing) return;
        writeGeomFromLatLngs(f, cfEditing.lls);
        f.ts = Date.now();
        saveCustom();
        redrawEditGhost(f);
        try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
    }
    function buildHandles(f) {
        var h = cfEditing.handles;
        h.clearLayers();
        var lls = cfEditing.lls;
        var idxs = [];
        if (f.geometry.type === 'Polygon') {
            for (var i = 0; i < lls.length - 1; i++) idxs.push(i);
        } else {
            for (var j = 0; j < lls.length; j++) idxs.push(j);
        }
        idxs.forEach(function (i) {
            var m = L.marker(lls[i], {
                draggable: true, keyboard: false,
                icon: L.divIcon({ className: 'cf-handle-icon', html: '<div class="cf-handle"></div>', iconSize: [20, 20], iconAnchor: [10, 10] })
            });
            m.on('drag', function (e) {
                cfEditing.lls[i] = e.target.getLatLng();
                if (f.geometry.type === 'Polygon' && i === 0) cfEditing.lls[cfEditing.lls.length - 1] = e.target.getLatLng();
                cfEditing.moved = true;
                redrawEditGhost(f);
            });
            m.on('dragend', function () {
                if (!cfEditing || !cfEditing.moved) return;
                cfEditing.moved = false;
                commitShapeEdit(f);
            });
            h.addLayer(m);
        });
    }
    function startShapeEdit(f) {
        if (!f) return;
        if (!editAllowed(f)) { toast('改形状已锁定：' + editOffTip(f.geometry.type).replace(/[（）]/g, ''), true); return; }
        if (cfEditing) stopCfEdit();          // 重复点「改形状」视为重新进入：先收掉旧手柄，防图层泄漏
        setAppMode('edit');
        APP_MODE = 'edit';
        cfEditing = { id: f.id, ghost: L.layerGroup().addTo(map), handles: L.layerGroup().addTo(map), lls: cfLatLngs(f), mapHandlers: [], moved: false };
        map.dragging.disable();
        redrawEditGhost(f);
        buildHandles(f);
        renderCustom();
        // 兜底：有些输入通道只派发 drag 不派发 dragend，鼠标/手指一松就落库
        var onDocUp = function () {
            if (cfEditing && cfEditing.moved) { cfEditing.moved = false; commitShapeEdit(f); }
        };
        document.addEventListener('mouseup', onDocUp, true);
        document.addEventListener('touchend', onDocUp, true);
        cfEditing.docUp = onDocUp;
        var hint = document.getElementById('cf-hint');
        if (hint) hint.textContent = '拖动彩色顶点调整形状，松开即保存；点「结束编辑」返回';
        var btn = document.getElementById('cf-shape');
        if (btn) btn.textContent = '结束编辑';
        toast('已进入形状编辑：拖动顶点，松手即保存');
    }
    function stopCfEdit() {
        if (!cfEditing) return;
        var ed = cfEditing;
        // v114：先摘掉编辑状态，再做图层清理。
        // 顶点 marker 若停在拖动中途被移除，Leaflet 内部可能抛异常，
        // 旧写法会让「结束编辑」按一次没反应（按钮文字与手柄都不复位）。
        cfEditing = null;
        try { if (ed.ghost) map.removeLayer(ed.ghost); } catch (e) { }
        try {
            if (ed.handles) {
                ed.handles.clearLayers();
                map.removeLayer(ed.handles);
            }
        } catch (e) { }
        // 兜底：把可能残留的手柄 DOM 直接抹掉，保证退出编辑的视觉是干净的
        Array.prototype.forEach.call(document.querySelectorAll('.cf-handle-icon'), function (n) {
            if (n.parentNode) n.parentNode.removeChild(n);
        });
        if (ed.docUp) {
            document.removeEventListener('mouseup', ed.docUp, true);
            document.removeEventListener('touchend', ed.docUp, true);
        }
        if (ed.mapHandlers && ed.mapHandlers.length) {
            ed.mapHandlers.forEach(function (h) { try { map.off(h[0], h[1]); } catch (e) { } });
        }
        try { map.dragging.enable(); } catch (e) { }
        var btn = document.getElementById('cf-shape');
        if (btn) btn.textContent = '改形状';
        var hint = document.getElementById('cf-hint');
        if (hint) hint.textContent = '改属性点「保存属性」；拖动顶点改形状，或「整体移动」拖动整个要素，改动即时落库';
        APP_MODE = (cfSelId != null ? 'select' : 'idle');
        renderCustom();
    }

    // ---- 整体移动：整要素平移（等价 OpenLayers Translate，形状不变）----
    function drawMoveGhost(f, lls) {
        var g = cfEditing.ghost;
        g.clearLayers();
        var col = cfColor(f.properties.kind);
        var shape;
        if (f.geometry.type === 'Point') shape = L.circleMarker(lls[0], { radius: 11, color: '#ffffff', weight: 3, fillColor: col, fillOpacity: .95 });
        else if (f.geometry.type === 'LineString') shape = L.polyline(lls, { color: col, weight: 5, opacity: .95 });
        else shape = L.polygon(lls, { color: col, weight: 3, fillColor: col, fillOpacity: .22 });
        shape.on('mousedown', function (e) {
            if (!cfEditing) return;
            cfEditing.moving = true;
            cfEditing.start = e.latlng;
            cfEditing.delta = [0, 0];
            L.DomEvent.stop(e);
        });
        g.addLayer(shape);
    }
    function startMoveFeature(f) {
        if (!f) return;
        if (!editAllowed(f)) { toast('整体移动已锁定：' + editOffTip(f.geometry.type).replace(/[（）]/g, ''), true); return; }
        if (cfEditing) stopCfEdit();
        setAppMode('move');
        APP_MODE = 'move';
        var lls0 = cfLatLngs(f);
        cfEditing = { id: f.id, ghost: L.layerGroup().addTo(map), handles: null, lls: lls0, base: lls0.map(function (ll) { return [ll.lat, ll.lng]; }), mapHandlers: [], moving: false, delta: [0, 0] };
        map.dragging.disable();
        var base = cfEditing.base;
        drawMoveGhost(f, lls0);
        var onMove = function (e) {
            if (!cfEditing || !cfEditing.moving) return;
            var dLat = e.latlng.lat - cfEditing.start.lat;
            var dLng = e.latlng.lng - cfEditing.start.lng;
            cfEditing.delta = [dLat, dLng];
            drawMoveGhost(f, base.map(function (p) { return L.latLng(p[0] + dLat, p[1] + dLng); }));
        };
        var onUp = function () {
            if (!cfEditing || !cfEditing.moving) return;
            cfEditing.moving = false;
            var d = cfEditing.delta || [0, 0];
            if (Math.abs(d[0]) < 1e-7 && Math.abs(d[1]) < 1e-7) return;
            cfEditing.lls = base.map(function (p) { return L.latLng(p[0] + d[0], p[1] + d[1]); });
            writeGeomFromLatLngs(f, cfEditing.lls);
            f.ts = Date.now();
            saveCustom();
            var id = f.id, nm = f.properties.name;
            stopCfEdit();
            selectCf(id, false);
            try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
            toast('已整体移动「' + nm + '」，形状保持不变');
        };
        map.on('mousemove', onMove);
        map.on('mouseup', onUp);
        cfEditing.mapHandlers = [['mousemove', onMove], ['mouseup', onUp]];
        var hint = document.getElementById('cf-hint');
        if (hint) hint.textContent = '按住图形拖动到新位置，松开即保存（只平移、不变形）';
        toast('已进入整体移动：按住图形拖动');
    }

    // ---- v116：内置图层「整层删除」+ 持久化（笔记第13节第4条）----
    var LAYER_GONE_KEY = 'cd_layer_gone';
    var goneLayers = {};
    function loadGoneLayers() {
        try { goneLayers = JSON.parse(localStorage.getItem(LAYER_GONE_KEY) || '{}') || {}; } catch (e) { goneLayers = {}; }
        if (!goneLayers || typeof goneLayers !== 'object') goneLayers = {};
    }
    function saveGoneLayers() {
        try { localStorage.setItem(LAYER_GONE_KEY, JSON.stringify(goneLayers)); } catch (e) { }
    }
    // 刷新后把已删除的图层保持为空（不让"删掉的图层又回来"）
    function applyGoneLayers() {
        GEO_KEYS.forEach(function (k) {
            if (!goneLayers[k]) return;
            layerState[k].data = [];
            layerState[k].visible = false;
            var chk = document.getElementById('chk-' + k);
            if (chk) chk.checked = false;
        });
        syncGoneOptions();
    }
    // v116：整层删除后「搜索类型」下拉与「图例」同步消失，恢复后还原（笔记验收 7）
    var BASE_KEYS = ['school', 'hospital', 'scenic', 'road'];
    function syncGoneOptions() {
        var sel = document.getElementById('search-type');
        if (sel) {
            Array.prototype.forEach.call(sel.querySelectorAll('option'), function (o) {
                if (BASE_KEYS.indexOf(o.value) < 0) return;
                var gone = !!goneLayers[o.value];
                o.disabled = gone;
                o.hidden = gone;
                if (gone && sel.value === o.value) sel.value = '';
            });
        }
        BASE_KEYS.forEach(function (k) {
            var row = document.querySelector('.legend-row[data-layer="' + k + '"]');
            if (row) row.style.display = goneLayers[k] ? 'none' : '';
        });
    }
    var ATTR_ICON_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5zm2 2v3h14V7H5zm0 5v3h6v-3H5zm8 0v3h6v-3h-6zm-8 5v2h6v-2H5zm8 0v2h6v-2h-6z"/></svg>';
    function renderBuiltinDelBtns() {
        GEO_KEYS.forEach(function (k) {
            var row = document.querySelector('.layer-item[data-layer="' + k + '"]');
            if (!row) return;
            if (!row.querySelector('.layer-attr-btn')) {
                var ab = document.createElement('button');
                ab.type = 'button';
                ab.className = 'layer-attr-btn';
                ab.setAttribute('data-attr-layer', 'builtin:' + k);
                ab.title = '打开「' + LAYER_CONFIG[k].name + '」属性表';
                ab.setAttribute('aria-label', '打开属性表');
                ab.innerHTML = ATTR_ICON_SVG;
                ab.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (window.__attrTable && window.__attrTable.open) window.__attrTable.open('builtin:' + k);
                });
                var delExisting = row.querySelector('.layer-del');
                if (delExisting) row.insertBefore(ab, delExisting);
                else row.appendChild(ab);
            }
            if (!row.querySelector('.layer-del')) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'layer-del';
                btn.title = '整层删除「' + LAYER_CONFIG[k].name + '」：移除该类型全部要素，刷新后不再加载';
                btn.setAttribute('aria-label', '删除该图层');
                btn.textContent = '×';
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    deleteBuiltinLayer(k);
                });
                row.appendChild(btn);
            }
        });
    }
    function deleteBuiltinLayer(k) {
        var n = (layerState[k].data || []).length;
        var nm = LAYER_CONFIG[k].name;
        if (!n) { toast('「' + nm + '」当前没有要素可删除'); return; }
        if (!window.confirm('整层删除「' + nm + '」？\n\n将删除该图层及其全部要素（共 ' + n + ' 个）：地图上的点/线、视野计数、搜索结果与图例都会一起清掉，刷新后不再加载。\n\n可在「恢复已删除图层」一键还原。')) return;
        layerState[k].data = [];
        layerState[k].visible = false;
        goneLayers[k] = true;
        saveGoneLayers();
        if (k !== 'road') {
            poiSel.ids = poiSel.ids.filter(function (pid) { return !POI_MK[pid] || POI_MK[pid].__pKey !== k; });
            Object.keys(POI_MK).forEach(function (pid) { if (POI_MK[pid] && POI_MK[pid].__pKey === k) delete POI_MK[pid]; });
            updatePoiSelBar();
        }
        var chk = document.getElementById('chk-' + k);
        if (chk) chk.checked = false;
        refreshLayer(k);
        try { buildSearchIndex(); } catch (e) { }
        updateCounts();
        refreshSearch();
        renderRestoreBtn();
        try { syncLegend(); } catch (e) { }
        syncGoneOptions();
        if (typeof syncLayerActions === 'function') syncLayerActions();
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        toast('已删除「' + nm + '」整层 ' + n + ' 个要素');
    }
    function renderRestoreBtn() {
        var btn = document.getElementById('btn-layer-restore');
        if (!btn) return;
        var keys = Object.keys(goneLayers).filter(function (k) { return goneLayers[k] && LAYER_CONFIG[k]; });
        if (!keys.length) { btn.hidden = true; return; }
        btn.hidden = false;
        btn.textContent = '恢复已删除图层（' + keys.length + '）';
    }
    function restoreGoneLayers() {
        var keys = Object.keys(goneLayers).filter(function (k) { return goneLayers[k] && LAYER_CONFIG[k]; });
        if (!keys.length) return;
        keys.forEach(function (k) {
            var src = (DATA[k] && DATA[k].features) || [];
            if (!src.length) return;
            layerState[k].data = src;
            layerState[k].visible = true;
            var chk = document.getElementById('chk-' + k);
            if (chk) chk.checked = true;
            delete goneLayers[k];
            refreshLayer(k);
        });
        saveGoneLayers();
        try { buildSearchIndex(); } catch (e) { }
        updateCounts();
        refreshSearch();
        renderRestoreBtn();
        try { syncLegend(); } catch (e) { }
        syncGoneOptions();
        if (typeof syncLayerActions === 'function') syncLayerActions();
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        toast('已恢复 ' + keys.length + ' 个图层');
    }

    // ---- v117b：删除单个地物点（按坐标指纹记录，刷新后不再出现；可一键恢复）----
    var POI_GONE_KEY = 'cd_poi_gone';
    var gonePois = [];
    function poiFid(feat) {
        var c = feat.geometry.coordinates;
        return (Math.round(c[0] * 1e5) / 1e5) + ',' + (Math.round(c[1] * 1e5) / 1e5);
    }
    function loadGonePois() {
        try { var a = JSON.parse(localStorage.getItem(POI_GONE_KEY) || '[]'); gonePois = Array.isArray(a) ? a : []; } catch (e) { gonePois = []; }
        gonePois = gonePois.filter(function (g) { return g && g.k && g.id; });
    }
    function saveGonePois() { try { localStorage.setItem(POI_GONE_KEY, JSON.stringify(gonePois)); } catch (e) { } }
    function applyGonePois() {
        if (!gonePois.length) return;
        BASE_KEYS.forEach(function (k) {
            if (k === 'road' || !layerState[k]) return;
            layerState[k].data = (layerState[k].data || []).filter(function (f) {
                var fid = poiFid(f);
                return !gonePois.some(function (g) { return g.k === k && g.id === fid; });
            });
        });
    }
    function deletePoi(key, fid) {
        if (!layerState[key]) return;
        var nm = '';
        var kept = [];
        (layerState[key].data || []).forEach(function (f) {
            if (poiFid(f) === fid) { nm = (f.properties && f.properties.name) || ''; return; }
            kept.push(f);
        });
        if (!nm) { toast('这个点位已经不在图层里了', true); return; }
        layerState[key].data = kept;
        if (!gonePois.some(function (g) { return g.k === key && g.id === fid; })) {
            gonePois.push({ k: key, id: fid, name: nm });
            saveGonePois();
        }
        map.closePopup();
        delete POI_MK[fid];
        if (!poiBatchDel && poiSel.ids.length) {
            poiSel.ids = poiSel.ids.filter(function (pid) { return pid !== fid; });
            updatePoiSelBar();
        }
        refreshLayer(key);
        updateCounts();
        refreshSearch();
        renderPoiRestoreBtn();
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        if (!poiBatchDel) toast('已删除「' + nm + '」这一个点，图层与其它点保留');
    }
    function renderPoiRestoreBtn() {
        var btn = document.getElementById('btn-poi-restore');
        if (!btn) return;
        if (!gonePois.length) { btn.hidden = true; return; }
        btn.hidden = false;
        btn.textContent = '恢复已删点位（' + gonePois.length + '）';
    }
    function restoreGonePois() {
        if (!gonePois.length) return;
        var n = gonePois.length;
        gonePois = [];
        saveGonePois();
        GEO_KEYS.forEach(function (k) {
            if (k === 'road' || goneLayers[k]) return;
            layerState[k].data = (DATA[k] && DATA[k].features) || [];
            refreshLayer(k);
        });
        updateCounts();
        refreshSearch();
        renderPoiRestoreBtn();
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        toast('已恢复 ' + n + ' 个被删点位');
    }
    // popup 里的「删除此点」走事件委托：按钮由 HTML 字符串生成，逐个绑定会随弹窗销毁丢失
    window.__poiGone = function () { return gonePois.slice(); };
    document.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('.pw-del') : null;
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        var k = b.getAttribute('data-poi-key');
        var id = b.getAttribute('data-poi-id');
        var nm = b.getAttribute('data-poi-name') || '';
        var ln = LAYER_CONFIG[k] ? LAYER_CONFIG[k].name : k;
        if (!window.confirm('删除「' + nm + '」这一个点？\n\n只删这一个要素，「' + ln + '」图层的其它点不受影响；刷新后它也不会再出现。\n\n可在图层管理下方的「恢复已删点位」一键还原。')) return;
        deletePoi(k, id);
    });

    // ---- v116 挑战 5：图层列表折叠（状态存 cd_layer_fold）----
    function initLayerFold() {
        var btn = document.getElementById('layer-fold');
        var panel = btn && btn.closest ? btn.closest('.panel') : null;
        if (!btn || !panel) return;
        var folded = false;
        try { folded = localStorage.getItem('cd_layer_fold') === '1'; } catch (e) { }
        panel.classList.toggle('folded', folded);
        btn.textContent = folded ? '▸' : '▾';
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            var now = !panel.classList.contains('folded');
            panel.classList.toggle('folded', now);
            btn.textContent = now ? '▸' : '▾';
            try { localStorage.setItem('cd_layer_fold', now ? '1' : '0'); } catch (e2) { }
        });
    }

    // ---- v116 挑战 2：图层列表拖拽排序（组内排序，内置顺序存 cd_layer_order）----
    var LAYER_ORDER_KEY = 'cd_layer_order';
    function loadLayerOrder() {
        try { var a = JSON.parse(localStorage.getItem(LAYER_ORDER_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
    }
    function saveLayerOrder() {
        var list = document.getElementById('layer-list');
        if (!list) return;
        var keys = [];
        Array.prototype.forEach.call(list.querySelectorAll('.layer-item[data-layer]'), function (r) { keys.push(r.getAttribute('data-layer')); });
        try { localStorage.setItem(LAYER_ORDER_KEY, JSON.stringify(keys)); } catch (e) { }
    }
    function applyLayerOrder() {
        var list = document.getElementById('layer-list');
        if (!list) return;
        var order = loadLayerOrder();
        if (!order.length) return;
        var anchor = list.querySelector('.cluster-toggle');
        order.forEach(function (k) {
            if (BASE_KEYS.indexOf(k) < 0) return;
            var row = list.querySelector('.layer-item[data-layer="' + k + '"]');
            if (row && anchor) list.insertBefore(row, anchor);
        });
    }
    function bindLayerDrag() {
        var list = document.getElementById('layer-list');
        if (!list || list.getAttribute('data-drag') === '1') return;
        list.setAttribute('data-drag', '1');
        Array.prototype.forEach.call(list.querySelectorAll('.layer-item[data-layer]'), function (r) { r.draggable = true; });
        var dragRow = null;
        list.addEventListener('dragstart', function (e) {
            var row = e.target && e.target.closest ? e.target.closest('.layer-item[data-layer]') : null;
            if (!row) return;
            dragRow = row;
            row.classList.add('dragging');
            try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', row.getAttribute('data-layer')); } catch (e2) { }
        });
        list.addEventListener('dragover', function (e) {
            if (!dragRow) return;
            var row = e.target && e.target.closest ? e.target.closest('.layer-item[data-layer]') : null;
            if (!row || row === dragRow) return;
            e.preventDefault();
            var r = row.getBoundingClientRect();
            var after = e.clientY > r.top + r.height / 2;
            list.insertBefore(dragRow, after ? row.nextSibling : row);
        });
        list.addEventListener('drop', function (e) { if (dragRow) e.preventDefault(); });
        list.addEventListener('dragend', function () {
            if (!dragRow) return;
            dragRow.classList.remove('dragging');
            dragRow = null;
            saveLayerOrder();
            toast('图层顺序已保存');
        });
    }

    // ---- v122：删除整类（跨所有文件），旧入口保留兼容；新界面走 deleteCfPair（按文件内单类）----
    function deleteCfKind(k) {
        var hit = customFeatures.filter(function (f) { return cfKindOf(f) === k; });
        if (!hit.length) return;
        if (!window.confirm('删除全部「' + k + '」分类？跨 ' + hit.length + ' 个要素会被一并移除，图层、列表、搜索与图例同步清理')) return;
        if (cfEditing) stopCfEdit();
        cfDropSelWhere(function (f) { return cfKindOf(f) === k; });
        customFeatures = customFeatures.filter(function (f) { return cfKindOf(f) !== k; });
        Object.keys(cfPairOn).forEach(function (key) {
            if (key.indexOf('\u0001' + k) === key.length - k.length - 1) { try { delete cfPairOn[key]; } catch (e) { } }
        });
        saveCustom(); renderCustom(); syncCfCats(); updateCounts(); refreshSearch();
        try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        toast('已删除「' + k + '」共 ' + hit.length + ' 个要素');
    }

    // ---- v122：图层树（文件 → 地类），文件行管整层、地类行管单类 ----
    function buildCfLayerTree() {
        var tree = {}, order = [];
        customFeatures.forEach(function (f) {
            var s = cfSource(f), k = cfKindOf(f);
            if (!tree[s]) { tree[s] = { kinds: {}, list: [], ts: 1e15 }; order.push(s); }
            var t = tree[s];
            t.list.push(f);
            var ts = Number(f.ts) || 0;
            if (ts && ts < t.ts) t.ts = ts;
            if (!t.kinds[k]) t.kinds[k] = [];
            t.kinds[k].push(f);
        });
        var cfOrder = [];
        try { cfOrder = JSON.parse(localStorage.getItem('cd_cf_order') || '[]') || []; } catch (e) { cfOrder = []; }
        // 文件按首次导入时间排（老数据 ts 缺失时退化为名称排序），地类沿用 cd_cf_order 的顺序
        order.sort(function (a, b) { return (tree[a].ts - tree[b].ts) || String(a).localeCompare(String(b)); });
        var cfHeadOn = cfAllOn(), cfHeadSome = cfSomeOn();
        var html = '<div class="cf-layer-head group-head">' +
            '<input type="checkbox" id="chk-cf-all" data-cf-all="1"' + (cfHeadOn ? ' checked' : '') + (!cfHeadOn && cfHeadSome ? ' data-indet="1"' : '') + ' title="全选 / 隐藏我的图层全部要素">' +
            '<span>我的图层</span><span class="cf-layer-sub">' +
            order.length + ' 个文件 · ' + customFeatures.length + ' 个要素</span></div>';
        order.forEach(function (s) {
            var t = tree[s];
            var kindNames = Object.keys(t.kinds);
            kindNames.sort(function (a, b) {
                var oa = cfOrder.indexOf(a), ob = cfOrder.indexOf(b);
                if (oa >= 0 || ob >= 0) return (oa < 0 ? 99 : oa) - (ob < 0 ? 99 : ob);
                var ia = CF_KINDS.indexOf(a), ib = CF_KINDS.indexOf(b);
                return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
            });
            var onCount = kindNames.filter(function (k) { return cfPairOn[cfPairKey(s, k)] !== false; }).length;
            var reg = regionOfList(t.list);
            html += '<div class="cf-file-group">' +
                '<label class="cf-file-item">' +
                '<input type="checkbox" data-cf-src="' + esc(s) + '"' + (onCount ? ' checked' : '') + (onCount && onCount < kindNames.length ? ' data-indet="1"' : '') + '>' +
                '<span class="cf-file-name" title="导入文件：' + esc(s) + '">' + esc(s) + '</span>' +
                '<span class="cf-region" data-region="' + esc(reg) + '" title="按坐标判定的所属地区">' + esc(reg) + '</span>' +
                '<span class="count">' + t.list.length + '</span>' +
                '<button type="button" class="layer-attr-btn" data-cf-attr-src="' + esc(s) + '" title="打开「' + esc(s) + '」属性表" aria-label="打开属性表">' + ATTR_ICON_SVG + '</button>' +
                '<button type="button" class="cf-layer-del" data-cf-del-src="' + esc(s) + '" title="删除图层「' + esc(s) + '」及其 ' + t.list.length + ' 个要素" aria-label="删除该图层">×</button>' +
                '</label>' +
                '<div class="cf-kind-subs">';
            kindNames.forEach(function (k) {
                var items = t.kinds[k];
                var on = cfPairOn[cfPairKey(s, k)] !== false;
                var rk = regionOfList(items);
                // 子行只在归属与所属文件不同时才亮地区徽标，避免三行连排「外地」的重复噪音
                var regHtml = (rk !== reg) ? '<span class="cf-region" data-region="' + esc(rk) + '">' + esc(rk) + '</span>' : '';
                html += '<label class="layer-item cf-layer-item cf-kind-sub">' +
                    '<input type="checkbox" data-cf-pair="' + esc(cfPairKey(s, k)) + '"' + (on ? ' checked' : '') + '>' +
                    '<span class="dot" style="background:' + cfColor(k) + '"></span>' +
                    '<span class="layer-name" title="' + esc(s) + ' · ' + esc(k) + '">' + esc(k) + '</span>' +
                    regHtml +
                    '<span class="count">' + items.length + '</span>' +
                    '<button type="button" class="layer-attr-btn" data-cf-attr-pair="' + esc(cfPairKey(s, k)) + '" title="打开「' + esc(s) + ' · ' + esc(k) + '」属性表" aria-label="打开属性表">' + ATTR_ICON_SVG + '</button>' +
                    '<button type="button" class="cf-layer-del" data-cf-del-pair="' + esc(cfPairKey(s, k)) + '" title="删除「' + esc(s) + '」下的「' + esc(k) + '」（' + items.length + ' 个）">×</button>' +
                    '</label>';
            });
            html += '</div></div>';
        });
        return html;
    }
    function cfDropSelWhere(pred) {
        cfSelIds = cfSelIds.filter(function (id) {
            var f = cfById(id);
            return !!f && (!pred || !pred(f));
        });
        cfSelId = cfSelIds.length ? cfSelIds[cfSelIds.length - 1] : null;
        if (!cfSelIds.length) {
            var card = document.getElementById('cf-card');
            if (card) card.classList.remove('open');
            if (APP_MODE === 'select' || APP_MODE === 'edit' || APP_MODE === 'move') APP_MODE = 'idle';
        }
        updateCfSelBar();
    }
    // 删除整个导入图层（文件行 ×）
    function deleteCfFile(src) {
        var hit = customFeatures.filter(function (f) { return cfSource(f) === src; });
        if (!hit.length) return;
        if (!window.confirm('删除图层「' + src + '」？\n该图层下 ' + hit.length + ' 个要素会一起移除，图层行、搜索与图例同步清理')) return;
        if (cfEditing) stopCfEdit();
        cfDropSelWhere(function (f) { return cfSource(f) === src; });
        customFeatures = customFeatures.filter(function (f) { return cfSource(f) !== src; });
        Object.keys(cfPairOn).forEach(function (key) {
            if (key.indexOf(src + '\u0001') === 0) { try { delete cfPairOn[key]; } catch (e) { } }
        });
        saveCustom(); renderCustom(); syncCfCats(); updateCounts(); refreshSearch();
        try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        toast('已删除图层「' + src + '」共 ' + hit.length + ' 个要素');
    }
    // 删除某个文件下的单个地类（地类行 ×）
    function deleteCfPair(pair) {
        var sep = String(pair).indexOf('\u0001');
        if (sep < 0) return;
        var src = pair.slice(0, sep), kind = pair.slice(sep + 1);
        var hit = customFeatures.filter(function (f) { return cfSource(f) === src && cfKindOf(f) === kind; });
        if (!hit.length) return;
        if (!window.confirm('删除「' + src + '」下的「' + kind + '」？共 ' + hit.length + ' 个要素，删除后该地类行消失')) return;
        if (cfEditing) stopCfEdit();
        cfDropSelWhere(function (f) { return cfSource(f) === src && cfKindOf(f) === kind; });
        customFeatures = customFeatures.filter(function (f) { return !(cfSource(f) === src && cfKindOf(f) === kind); });
        try { delete cfPairOn[pair]; } catch (e) { }
        saveCustom(); renderCustom(); syncCfCats(); updateCounts(); refreshSearch();
        try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        toast('已删除「' + src + ' · ' + kind + '」共 ' + hit.length + ' 个要素');
    }

    // ---- 分类同步：图层管理动态分组 / 搜索类型下拉 / 图例色带 ----
    function syncCfCats() {
        var kinds = [];
        customFeatures.forEach(function (f) {
            var k = f.properties.kind || '设施点';
            if (kinds.indexOf(k) < 0) kinds.push(k);
        });
        var cfOrder = [];
        try { cfOrder = JSON.parse(localStorage.getItem('cd_cf_order') || '[]') || []; } catch (e) { cfOrder = []; }
        kinds.sort(function (a, b) {
            var oa = cfOrder.indexOf(a), ob = cfOrder.indexOf(b);
            if (oa >= 0 || ob >= 0) return (oa < 0 ? 99 : oa) - (ob < 0 ? 99 : ob);
            var ia = CF_KINDS.indexOf(a), ib = CF_KINDS.indexOf(b);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        });

        var list = document.getElementById('layer-list');
        var box = document.getElementById('cf-layer-box');
        if (list) {
            if (!box) {
                box = document.createElement('div');
                box.id = 'cf-layer-box';
                box.className = 'cf-layer-box';
                // v122：两级开关——文件行 = 该文件全部地类批量镜像；地类行 = 单个 source|kind
                box.addEventListener('change', function (e) {
                    var cb = e.target;
                    if (!cb || cb.type !== 'checkbox') return;
                    var src = cb.getAttribute('data-cf-src');
                    var pair = cb.getAttribute('data-cf-pair');
                    var all = cb.getAttribute('data-cf-all');
                    if (all !== null) {
                        setCfVisible(cb.checked);
                    } else if (src !== null) {
                        customFeatures.forEach(function (f) {
                            if (cfSource(f) === src) cfPairOn[cfPairKey(f)] = cb.checked;
                        });
                        renderCustom(); syncCfCats();
                    } else if (pair !== null) {
                        cfPairOn[pair] = cb.checked;
                        renderCustom(); syncCfCats();
                    } else return;
                    syncLayerActions();
                    try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
                });
                // 删除钮与属性表钮：label 内点击会顺带勾选，必须拦掉
                box.addEventListener('click', function (e) {
                    var btn = e.target && e.target.closest ? e.target.closest('button') : e.target;
                    if (!btn || typeof btn.getAttribute !== 'function') return;
                    var attrSrc = btn.getAttribute('data-cf-attr-src');
                    var attrPair = btn.getAttribute('data-cf-attr-pair');
                    var delSrc = btn.getAttribute('data-cf-del-src');
                    var delPair = btn.getAttribute('data-cf-del-pair');
                    if (attrSrc === null && attrPair === null && delSrc === null && delPair === null) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (attrSrc !== null) { if (window.__attrTable && window.__attrTable.open) window.__attrTable.open('cf_src:' + attrSrc); }
                    else if (attrPair !== null) { if (window.__attrTable && window.__attrTable.open) window.__attrTable.open('cf_pair:' + attrPair); }
                    else if (delSrc !== null) deleteCfFile(delSrc);
                    else deleteCfPair(delPair);
                });
                // 文件树排在「内置图层」整组之后（含聚合开关），内置与导入两组不交叉
                list.appendChild(box);
            }
            if (!customFeatures.length) {
                // 删掉最后一个要素后连内容一起清掉，避免重开面板闪出已不存在的行
                box.style.display = 'none';
                box.innerHTML = '';
            } else {
                box.style.display = '';
                box.innerHTML = buildCfLayerTree();
                Array.prototype.forEach.call(box.querySelectorAll('input[data-indet]'), function (el) { el.indeterminate = true; });
            }
        }

        var sel = document.getElementById('search-type');
        if (sel) {
            Array.prototype.slice.call(sel.querySelectorAll('option[data-cf="1"]')).forEach(function (o) { o.parentNode.removeChild(o); });
            kinds.forEach(function (k) {
                var o = document.createElement('option');
                o.value = k;
                o.textContent = '我的·' + k;
                o.setAttribute('data-cf', '1');
                sel.appendChild(o);
            });
            var baseVals = ['', 'school', 'hospital', 'scenic', 'road'];
            if (baseVals.indexOf(sel.value) < 0 && kinds.indexOf(sel.value) < 0) sel.value = '';
        }

        var lp = document.getElementById('legend-panel');
        if (lp) {
            Array.prototype.slice.call(lp.querySelectorAll('.cf-legend-row')).forEach(function (r) { r.parentNode.removeChild(r); });
            var note = lp.querySelector('.legend-note');
            kinds.forEach(function (k) {
                var row = document.createElement('div');
                row.className = 'legend-row cf-legend-row';
                row.innerHTML = '<span class="lg-dot" style="background:' + cfColor(k) + '"></span>我的·' + esc(k);
                if (note) lp.insertBefore(row, note); else lp.appendChild(row);
            });
        }
        if (typeof syncLayerActions === 'function') syncLayerActions();
    }
    function syncCfCounts() {
        var box = document.getElementById('cf-layer-box');
        if (!box) return;
        Array.prototype.forEach.call(box.querySelectorAll('.cf-kind-sub'), function (row) {
            var cb = row.querySelector('input[data-cf-pair]');
            if (!cb) return;
            var pair = cb.getAttribute('data-cf-pair');
            var n = customFeatures.filter(function (f) { return cfPairKey(f) === pair; }).length;
            var cnt = row.querySelector('.count');
            if (cnt) cnt.textContent = n;
        });
        Array.prototype.forEach.call(box.querySelectorAll('.cf-file-item'), function (row) {
            var cb = row.querySelector('input[data-cf-src]');
            if (!cb) return;
            var src = cb.getAttribute('data-cf-src');
            var n = customFeatures.filter(function (f) { return cfSource(f) === src; }).length;
            var cnt = row.querySelector('.count');
            if (cnt) cnt.textContent = n;
        });
    }

    // ---- 详情卡（属性表单 + 操作）----
    (function injectCfCard() {
        if (document.getElementById('cf-card')) return;
        var card = document.createElement('div');
        card.id = 'cf-card';
        card.className = 'mark-panel cf-card';
        card.innerHTML =
            '<div class="settings-title">自建要素详情<span class="settings-close" id="cf-close" title="关闭">×</span></div>' +
            '<div class="cf-badge" id="cf-badge"></div>' +
            '<div class="set-row"><span class="set-name" style="width:52px">名称</span><input type="text" id="cf-name" maxlength="24"></div>' +
            '<div class="set-row"><span class="set-name" style="width:52px">类型</span><select id="cf-kind">' +
            CF_KINDS.map(function (k) { return '<option value="' + k + '">' + k + '</option>'; }).join('') +
            '</select></div>' +
            '<textarea id="cf-remark" class="cf-remark" placeholder="备注（选填，如：现场核对 / 待补充开放时间）"></textarea>' +
            '<div class="cf-btns">' +
            '<button type="button" id="cf-save" class="mark-btn small">保存属性</button>' +
            // v114 P2-4 续：卡片三个几何按钮也换图标 + 悬浮提示，「保存属性」保留文字（主操作需要有字）
            '<button type="button" id="cf-shape" class="mark-btn small ghost cf-ico" title="改形状（拖顶点改轮廓）" aria-label="改形状"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L18.5 9.5l-4-4L4 16v4z"/><path d="M14.5 5.5l4 4"/></svg></button>' +
            '</div>' +
            '<div class="cf-btns">' +
            '<button type="button" id="cf-move" class="mark-btn small ghost cf-ico" title="整体移动（拖动整个要素）" aria-label="整体移动"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5v19M2.5 12h19"/><path d="M9 5.5L12 2.5l3 3M9 18.5l3 3 3-3M5.5 9l-3 3 3 3M18.5 9l3 3-3 3"/></svg></button>' +
            '<button type="button" id="cf-del" class="mark-btn small danger cf-ico" title="删除该要素" aria-label="删除"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9.5 7V4.5h5V7M7.5 7l1 12.5h7l1-12.5"/></svg></button>' +
            '</div>' +
            '<div class="cf-editmod-note">改形状 / 移动 / 删除受「编辑权限」控制</div>' +
            '<div id="cf-hint" class="mark-status"></div>';
        var host = document.getElementById('map') || document.body;
        host.appendChild(card);
        ['mousedown', 'pointerdown', 'click', 'dblclick', 'touchstart', 'touchmove', 'touchend'].forEach(function (t) {
            card.addEventListener(t, function (e) { e.stopPropagation(); });
        });
        document.getElementById('cf-close').addEventListener('click', function () { clearCfSel(); });
        document.getElementById('cf-save').addEventListener('click', saveCfCard);
        document.getElementById('cf-shape').addEventListener('click', function () {
            if (cfEditing && cfEditing.handles) { stopCfEdit(); return; }
            var f = cfById(cfSelId);
            if (f) startShapeEdit(f);
        });
        document.getElementById('cf-move').addEventListener('click', function () {
            var f = cfById(cfSelId);
            if (f) startMoveFeature(f);
        });
        document.getElementById('cf-del').addEventListener('click', function () {
            if (cfSelId !== null) deleteCf(cfSelId);
        });
    })();

    // 空点地图 → 取消选中（多选与单选一起清）
    map.on('click', function (e) {
        if (uiHit(e)) return;
        if (markMode || measure.mode || cfEditing || APP_MODE === 'spatial') return;
        if (Date.now() - cfHitTs < 90) return;   // v114：这一下点中的是自建要素，不是空白
        // v122：Shift 点空白 / 点到内置图层时保留已经攒起来的多选，否则一次误点就全清
        if (e.originalEvent && e.originalEvent.shiftKey) return;
        if (cfSelIds.length || cfSelId !== null) clearCfSel();
    });

    syncCfCats();
    renderCustom();
    try { if (window.__renderMarkList) window.__renderMarkList(); } catch (e) { }

    // ---------------- 13.11 v131-v132：属性表与按属性选择（第 15 节 + 挑战 1-4 + 衍生/性能/材质同步） ----------------
    (function initAttrTable() {
        var panel = document.getElementById('attr-panel');
        var resizer = document.getElementById('attr-resizer');
        var layerSel = document.getElementById('attr-layer-sel');
        var statsEl = document.getElementById('attr-stats');
        var onlySelBtn = document.getElementById('attr-only-sel');
        var zoomSelBtn = document.getElementById('attr-zoom-sel');
        var exportSelBtn = document.getElementById('attr-export-sel');
        var clearSelBtn = document.getElementById('attr-clear-sel');
        var colsBtn = document.getElementById('attr-cols-btn');
        var colsPop = document.getElementById('attr-cols-pop');
        var expPop = document.getElementById('attr-export-pop');
        var expCloseBtn = document.getElementById('attr-exp-close');
        var expCancelBtn = document.getElementById('attr-exp-cancel');
        var expConfirmBtn = document.getElementById('attr-exp-confirm');
        var expNameEl = document.getElementById('attr-exp-name');
        var expFmtEl = document.getElementById('attr-exp-fmt');
        var expCrsEl = document.getElementById('attr-exp-crs');
        var expFieldsBox = document.getElementById('attr-exp-fields');
        var expSummaryEl = document.getElementById('attr-exp-summary');
        var minBtn = document.getElementById('attr-min');
        var closeBtn = document.getElementById('attr-close');
        var condsBox = document.getElementById('attr-conds');
        var addCondBtn = document.getElementById('attr-add-cond');
        var runQueryBtn = document.getElementById('attr-run-query');
        var resetQueryBtn = document.getElementById('attr-reset-query');
        var theadEl = document.getElementById('attr-thead');
        var tbodyEl = document.getElementById('attr-tbody');
        var tableWrap = panel ? panel.querySelector('.attr-table-wrap') : null;
        var emptyEl = document.getElementById('attr-empty');
        var valListEl = document.getElementById('attr-val-list');
        var btnFabAttr = document.getElementById('btn-attr-table');
        var btnPublic = document.getElementById('btn-attr-public');
        if (!panel || !layerSel || !theadEl || !tbodyEl) return;

        var ATTR_COLS = [
            { key: 'name', label: '名称' },
            { key: 'category', label: '类型' },
            { key: 'subtype', label: '细类' },
            { key: 'adname', label: '区域' },
            { key: 'address', label: '地址' },
            { key: 'remark', label: '备注' },
            { key: 'source', label: '来源' }
        ];
        var ATTR_OPS = [
            { key: 'contains', label: '包含' },
            { key: 'eq', label: '等于' },
            { key: 'neq', label: '不等于' }
        ];
        var ATTR_ALIAS = {
            school: ['school', '学校'],
            hospital: ['hospital', '医院'],
            scenic: ['scenic', '景点'],
            road: ['road', '道路']
        };
        var COL_STORAGE_KEY = 'cd_attr_cols_v131';
        var H_STORAGE_KEY = 'cd_attr_h_v131';
        var ROW_H = 33;
        var OVERSCAN = 8;
        var VIRTUAL_THRESHOLD = 60;

        var savedCols = {};
        ATTR_COLS.forEach(function (c) { savedCols[c.key] = true; });
        try {
            var rawCols = JSON.parse(localStorage.getItem(COL_STORAGE_KEY) || 'null');
            if (rawCols && typeof rawCols === 'object') {
                var anyOn = false;
                ATTR_COLS.forEach(function (c) {
                    if (typeof rawCols[c.key] === 'boolean') {
                        savedCols[c.key] = rawCols[c.key];
                        if (rawCols[c.key]) anyOn = true;
                    }
                });
                if (!anyOn) savedCols.name = true;
            }
        } catch (e) { }

        var savedH = 290;
        try {
            var nh = Number(localStorage.getItem(H_STORAGE_KEY));
            if (isFinite(nh) && nh >= 168 && nh <= 620) savedH = nh;
        } catch (e) { }

        var attrHighlightLayer = L.layerGroup().addTo(map);
        var expInitFields = {};
        ATTR_COLS.forEach(function (c) { expInitFields[c.key] = !!savedCols[c.key]; });
        var state = {
            source: 'public',
            onlySelected: false,
            minimized: false,
            height: savedH,
            sortCol: null,
            sortDir: null,
            visibleCols: savedCols,
            expFields: expInitFields,
            selectedMap: {},
            conds: [{ field: 'category', op: 'eq', val: '' }],
            currentRows: [],
            viewRows: [],
            rowMap: {},
            dirty: true,
            lastSliceKey: '',
            focusUidVal: null,
            anchorIdx: -1,
            focusIdx: -1,
            scrollRaf: 0,
            distMap: null
        };

        function formatAttrDist(m) {
            if (typeof m !== 'number' || !isFinite(m)) return '-';
            if (m < 1000) return Math.round(m) + ' m';
            return (m / 1000).toFixed(2) + ' km';
        }

        function normCanon(s) {
            var v = String(s || '').trim().toLowerCase();
            if (!v) return '';
            var keys = Object.keys(ATTR_ALIAS);
            for (var i = 0; i < keys.length; i++) {
                if (ATTR_ALIAS[keys[i]].indexOf(v) >= 0) return keys[i];
            }
            return v;
        }
        function matchToken(val, target, op) {
            var a = String(val || '').trim().toLowerCase();
            var b = String(target || '').trim().toLowerCase();
            if (op === 'eq') {
                if (a === b) return true;
                var ca = normCanon(a), cb = normCanon(b);
                return !!(ca && cb && ca === cb);
            }
            if (op === 'contains') {
                if (!b) return true;
                if (a.indexOf(b) >= 0) return true;
                var cb2 = normCanon(b);
                if (ATTR_ALIAS[cb2]) {
                    return ATTR_ALIAS[cb2].some(function (tok) { return a.indexOf(tok) >= 0; });
                }
                return false;
            }
            if (op === 'neq') {
                return !matchToken(val, target, 'eq');
            }
            return false;
        }
        function evalCond(row, cond) {
            var q = String(cond.val || '').trim();
            if (!q) return true;
            var field = cond.field || 'name';
            var op = cond.op || 'contains';
            if (field === 'category') {
                if (op === 'neq') {
                    return matchToken(row.category, q, 'neq') && matchToken(row.categoryRaw, q, 'neq');
                }
                return matchToken(row.category, q, op) || matchToken(row.categoryRaw, q, op) || matchToken(row.subtype, q, op);
            }
            return matchToken(row[field], q, op);
        }

        function colorForRow(r) {
            if (r.origin === 'builtin' && LAYER_CONFIG[r.layerKey]) return LAYER_CONFIG[r.layerKey].color;
            return cfColor(r.category || '设施点');
        }
        function isRowVisible(r) {
            if (r.origin === 'builtin') return !!(layerState[r.layerKey] && layerState[r.layerKey].visible);
            return cfRowVisible(r.feat);
        }
        function makeBuiltinRow(k, f, idx) {
            var p = f.properties || {};
            var fid = k === 'road' ? ('road_' + idx + '_' + (p.name || '')) : String(poiFid(f));
            var c = cfCoordList(f)[0];
            var reg = p.adname || (c ? regionOfPoint(c) : '');
            return {
                uid: 'b:' + k + ':' + fid,
                origin: 'builtin',
                layerKey: k,
                feat: f,
                name: String(p.name || '(未命名)'),
                category: (LAYER_CONFIG[k] && LAYER_CONFIG[k].name) || k,
                categoryRaw: k,
                subtype: String(p.type || (k === 'road' ? '主干道' : '')),
                adname: String(reg || '-'),
                address: String(p.address || (k === 'road' && p.len_km != null ? (p.len_km + ' 公里') : '-')),
                remark: String(p.remark || '-'),
                source: String(p.source || '内置数据'),
                color: colorForRow({ origin: 'builtin', layerKey: k })
            };
        }
        function makeCustomRow(f) {
            var p = f.properties || {};
            var kind = cfKindOf(f);
            var c = cfCoordList(f)[0];
            var reg = p.adname || (c ? regionOfPoint(c) : '');
            return {
                uid: 'c:' + String(f.id),
                origin: 'custom',
                layerKey: 'custom',
                feat: f,
                name: String(p.name || '(未命名)'),
                category: kind,
                categoryRaw: String(p.category || kind),
                subtype: String(p.subtype || p.type || cfGeoLabel(f.geometry && f.geometry.type)),
                adname: String(reg || '-'),
                address: String(p.address || '-'),
                remark: String(p.remark || '-'),
                source: cfSource(f),
                color: cfColor(kind)
            };
        }

        function collectRows(source) {
            var rows = [];
            var alive = builtinAliveKeys();
            if (source === 'public') {
                ['school', 'hospital', 'scenic'].forEach(function (k) {
                    if (alive.indexOf(k) < 0) return;
                    (layerState[k].data || []).forEach(function (f, idx) { rows.push(makeBuiltinRow(k, f, idx)); });
                });
                customFeatures.forEach(function (f) {
                    if (f && f.geometry && f.geometry.type === 'Point') rows.push(makeCustomRow(f));
                });
            } else if (source.indexOf('builtin:') === 0) {
                var bk = source.slice(8);
                if (alive.indexOf(bk) >= 0) {
                    (layerState[bk].data || []).forEach(function (f, idx) { rows.push(makeBuiltinRow(bk, f, idx)); });
                }
            } else if (source === 'cf_all') {
                customFeatures.forEach(function (f) { rows.push(makeCustomRow(f)); });
            } else if (source.indexOf('cf_src:') === 0) {
                var src = source.slice(7);
                customFeatures.forEach(function (f) {
                    if (cfSource(f) === src) rows.push(makeCustomRow(f));
                });
            } else if (source.indexOf('cf_pair:') === 0) {
                var pair = source.slice(8);
                customFeatures.forEach(function (f) {
                    if (cfPairKey(f) === pair) rows.push(makeCustomRow(f));
                });
            }
            var seen = {};
            rows.forEach(function (r, idx) {
                if (seen[r.uid]) r.uid = r.uid + '#' + idx;
                seen[r.uid] = true;
            });
            return rows;
        }

        function buildSourceOptions() {
            var alive = builtinAliveKeys();
            var opts = [{ val: 'public', label: '公共设施总表（点要素汇总）' }];
            alive.forEach(function (k) {
                var cnt = (layerState[k].data || []).length;
                opts.push({ val: 'builtin:' + k, label: (LAYER_CONFIG[k] ? LAYER_CONFIG[k].name : k) + '（' + cnt + '）' });
            });
            if (customFeatures.length) {
                opts.push({ val: 'cf_all', label: '我的图层 · 全部（' + customFeatures.length + '）' });
                var bySrc = {}, srcOrder = [];
                var byPair = {}, pairOrder = [];
                customFeatures.forEach(function (f) {
                    var s = cfSource(f), pk = cfPairKey(f), k = cfKindOf(f);
                    if (!bySrc[s]) { bySrc[s] = 0; srcOrder.push(s); }
                    bySrc[s]++;
                    if (!byPair[pk]) { byPair[pk] = { s: s, k: k, n: 0 }; pairOrder.push(pk); }
                    byPair[pk].n++;
                });
                srcOrder.forEach(function (s) {
                    opts.push({ val: 'cf_src:' + s, label: '文件：' + s + '（' + bySrc[s] + '）' });
                });
                pairOrder.forEach(function (pk) {
                    var info = byPair[pk];
                    opts.push({ val: 'cf_pair:' + pk, label: info.s + ' · ' + info.k + '（' + info.n + '）' });
                });
            }
            var hasCur = opts.some(function (o) { return o.val === state.source; });
            if (!hasCur) state.source = 'public';
            layerSel.innerHTML = opts.map(function (o) {
                return '<option value="' + esc(o.val) + '"' + (o.val === state.source ? ' selected' : '') + '>' + esc(o.label) + '</option>';
            }).join('');
        }

        function themeHighlightPalette() {
            var cls = document.body.classList;
            if (cls.contains('theme-paper')) {
                return { stroke: '#faf7ef', fill: '#9a3412', line: '#9a3412', ptWeight: 2.5, fillOp: 0.42 };
            }
            if (cls.contains('theme-night')) {
                return { stroke: '#e0e7ff', fill: '#6366f1', line: '#fbbf24', ptWeight: 3, fillOp: 0.45 };
            }
            var accent = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#8e2a52';
            return { stroke: '#ffffff', fill: accent, line: accent, ptWeight: 3, fillOp: 0.38 };
        }

        function renderHighlight() {
            attrHighlightLayer.clearLayers();
            var pal = themeHighlightPalette();
            state.currentRows.forEach(function (r) {
                if (!state.selectedMap[r.uid]) return;
                if (!isRowVisible(r)) return;
                var g = r.feat && r.feat.geometry;
                if (!g || !g.coordinates) return;
                if (g.type === 'Point') {
                    var ll = toMapCoord(g.coordinates);
                    if (!ll || !isFinite(ll[0]) || !isFinite(ll[1])) return;
                    attrHighlightLayer.addLayer(L.circleMarker(ll, {
                        radius: 13,
                        color: pal.stroke,
                        weight: pal.ptWeight,
                        fillColor: pal.fill,
                        fillOpacity: pal.fillOp,
                        opacity: 0.96,
                        interactive: false
                    }));
                } else if (g.type === 'LineString') {
                    var pts = cfCoordList(r.feat).map(toMapCoord);
                    if (pts.length >= 2) {
                        attrHighlightLayer.addLayer(L.polyline(pts, {
                            color: pal.line,
                            weight: 8,
                            opacity: 0.9,
                            interactive: false
                        }));
                    }
                } else if (g.type === 'Polygon') {
                    var poly = cfCoordList(r.feat).map(toMapCoord);
                    if (poly.length >= 3) {
                        attrHighlightLayer.addLayer(L.polygon(poly, {
                            color: pal.line,
                            weight: 3.5,
                            fillColor: pal.fill,
                            fillOpacity: 0.28,
                            opacity: 0.95,
                            interactive: false
                        }));
                    }
                }
            });
        }

        function activeCols() {
            var cols = ATTR_COLS.filter(function (c) { return !!state.visibleCols[c.key]; });
            if (state.distMap) {
                var nameIdx = -1;
                for (var i = 0; i < cols.length; i++) {
                    if (cols[i].key === 'name') { nameIdx = i; break; }
                }
                var distCol = { key: 'distance', label: '距离' };
                if (nameIdx >= 0) cols.splice(nameIdx + 1, 0, distCol);
                else cols.unshift(distCol);
            }
            return cols;
        }

        function renderColsPop() {
            if (!colsPop) return;
            var onCount = activeCols().length;
            colsPop.innerHTML = ATTR_COLS.map(function (c) {
                var chk = !!state.visibleCols[c.key];
                var dis = chk && onCount <= 1 ? ' disabled' : '';
                return '<label><input type="checkbox" data-attr-col="' + c.key + '"' + (chk ? ' checked' : '') + dis + '>' + esc(c.label) + '</label>';
            }).join('');
        }

        function updateValDatalist(fieldKey) {
            if (!valListEl) return;
            var key = fieldKey || 'category';
            var counts = {};
            state.currentRows.forEach(function (r) {
                var v = String(r[key] || '').trim();
                if (!v || v === '-') return;
                counts[v] = (counts[v] || 0) + 1;
            });
            var vals = Object.keys(counts).sort(function (a, b) {
                return (counts[b] - counts[a]) || a.localeCompare(b, 'zh-CN');
            }).slice(0, 40);
            valListEl.innerHTML = vals.map(function (v) { return '<option value="' + esc(v) + '">'; }).join('');
        }

        function renderConds() {
            if (!condsBox) return;
            condsBox.innerHTML = state.conds.map(function (c, i) {
                var fieldOpts = ATTR_COLS.map(function (col) {
                    return '<option value="' + col.key + '"' + (col.key === c.field ? ' selected' : '') + '>' + esc(col.label) + '</option>';
                }).join('');
                var opOpts = ATTR_OPS.map(function (op) {
                    return '<option value="' + op.key + '"' + (op.key === c.op ? ' selected' : '') + '>' + esc(op.label) + '</option>';
                }).join('');
                var andTag = i > 0 ? '<span class="attr-and-tag">AND</span>' : '';
                var delBtn = state.conds.length > 1 ? '<button type="button" class="attr-cond-del" data-cond-del="' + i + '" title="删除条件">×</button>' : '';
                return '<div class="attr-cond-row" data-cond-idx="' + i + '">' +
                    andTag +
                    '<select class="attr-cond-field">' + fieldOpts + '</select>' +
                    '<select class="attr-cond-op">' + opOpts + '</select>' +
                    '<input type="text" class="attr-cond-val" list="attr-val-list" value="' + esc(c.val) + '" placeholder="输入关键字…">' +
                    delBtn +
                    '</div>';
            }).join('');
            if (state.conds[0]) updateValDatalist(state.conds[0].field);
        }

        function updateHeightVar() {
            panel.style.setProperty('--attr-h', state.height + 'px');
            if (!panel.hidden && document.body.classList.contains('attr-open')) {
                document.body.style.setProperty('--attr-h', state.minimized ? '44px' : (state.height + 'px'));
            }
        }

        function updateHeaderControls() {
            var total = state.currentRows.length;
            var selCount = Object.keys(state.selectedMap).length;
            if (statsEl) {
                statsEl.textContent = state.onlySelected
                    ? ('已选 ' + selCount + ' / 共 ' + total + ' 条')
                    : ('共 ' + total + ' 条' + (selCount ? (' · 已选 ' + selCount + ' 条') : ''));
            }
            if (onlySelBtn) onlySelBtn.classList.toggle('on', state.onlySelected);
            if (zoomSelBtn) zoomSelBtn.disabled = !selCount;
            if (exportSelBtn) exportSelBtn.disabled = !selCount;
            if (clearSelBtn) clearSelBtn.disabled = !selCount && !state.onlySelected;
        }

        function syncCurrentData() {
            var rows = collectRows(state.source);
            var mapById = {};
            rows.forEach(function (r) {
                if (state.distMap && typeof state.distMap[r.uid] === 'number' && isFinite(state.distMap[r.uid])) {
                    r._dist = state.distMap[r.uid];
                    r.distance = formatAttrDist(r._dist);
                } else {
                    r._dist = null;
                    r.distance = '-';
                }
                mapById[r.uid] = r;
            });
            state.currentRows = rows;
            state.rowMap = mapById;
            Object.keys(state.selectedMap).forEach(function (uid) {
                if (!mapById[uid]) delete state.selectedMap[uid];
            });
            return rows;
        }

        function renderRowHtml(r, cols) {
            var isSel = !!state.selectedMap[r.uid];
            var isFocus = state.focusUidVal && state.focusUidVal === r.uid;
            var cls = (isSel ? 'sel' : '') + (isFocus ? (isSel ? ' attr-focus' : 'attr-focus') : '');
            var tds = cols.map(function (c) {
                var v = r[c.key] || '-';
                if (c.key === 'category') {
                    return '<td><span class="attr-kind-pill"><span class="attr-kind-dot" style="background:' + esc(r.color) + '"></span>' + esc(v) + '</span></td>';
                }
                if (c.key === 'distance') {
                    return '<td class="attr-dist-cell" title="' + esc(v) + '">' + esc(v) + '</td>';
                }
                return '<td title="' + esc(v) + '">' + esc(v) + '</td>';
            }).join('');
            return '<tr data-uid="' + esc(r.uid) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + tds + '</tr>';
        }

        function renderVisibleRows(force) {
            var total = state.viewRows.length;
            var cols = activeCols();
            if (!total) {
                state.lastSliceKey = '';
                tbodyEl.innerHTML = '';
                if (emptyEl) {
                    emptyEl.hidden = false;
                    emptyEl.textContent = state.onlySelected ? '暂无选中记录（请先勾选条件点击「按属性选择」）' : '当前图层暂无要素记录';
                }
                return;
            }
            if (emptyEl) emptyEl.hidden = true;
            var start = 0, end = total, topH = 0, botH = 0;
            if (total > VIRTUAL_THRESHOLD) {
                var st = tableWrap ? tableWrap.scrollTop : 0;
                var vh = (tableWrap && tableWrap.clientHeight) || state.height || 220;
                start = Math.max(0, Math.floor(st / ROW_H) - OVERSCAN);
                end = Math.min(total, Math.ceil((st + vh) / ROW_H) + OVERSCAN);
                topH = start * ROW_H;
                botH = Math.max(0, (total - end) * ROW_H);
            }
            var sliceKey = start + ':' + end + ':' + total + ':' + cols.length + ':' + (state.onlySelected ? 1 : 0);
            if (!force && sliceKey === state.lastSliceKey) return;
            state.lastSliceKey = sliceKey;
            var html = '';
            if (topH > 0) html += '<tr class="attr-spacer"><td colspan="' + cols.length + '" style="height:' + topH + 'px"></td></tr>';
            for (var i = start; i < end; i++) html += renderRowHtml(state.viewRows[i], cols);
            if (botH > 0) html += '<tr class="attr-spacer"><td colspan="' + cols.length + '" style="height:' + botH + 'px"></td></tr>';
            tbodyEl.innerHTML = html;
        }

        function renderTable() {
            var rows = syncCurrentData();
            var shown = rows.slice();
            if (state.onlySelected) {
                shown = shown.filter(function (r) { return !!state.selectedMap[r.uid]; });
            }
            if (state.sortCol && state.sortDir) {
                var sc = state.sortCol;
                var dir = state.sortDir === 'desc' ? -1 : 1;
                shown.sort(function (a, b) {
                    if (sc === 'distance') {
                        var da = (typeof a._dist === 'number' && isFinite(a._dist)) ? a._dist : Infinity;
                        var db = (typeof b._dist === 'number' && isFinite(b._dist)) ? b._dist : Infinity;
                        if (da !== db) return (da - db) * dir;
                        return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
                    }
                    return String(a[sc] || '').localeCompare(String(b[sc] || ''), 'zh-CN', { numeric: true }) * dir;
                });
            }
            state.viewRows = shown;

            var cols = activeCols();
            theadEl.innerHTML = '<tr>' + cols.map(function (c) {
                var ind = state.sortCol === c.key ? (state.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
                return '<th data-sort-col="' + c.key + '" title="点击按「' + esc(c.label) + '」排序">' +
                    esc(c.label) + '<span class="attr-sort-ind">' + ind + '</span></th>';
            }).join('') + '</tr>';

            updateHeaderControls();
            renderVisibleRows(true);
            renderHighlight();
        }

        function runQuery(silent) {
            var activeConds = state.conds.filter(function (c) { return String(c.val || '').trim() !== ''; });
            if (!activeConds.length) {
                if (!silent) toast('请输入至少一个筛选条件值', true);
                return 0;
            }
            var hits = 0;
            state.selectedMap = {};
            state.focusUidVal = null;
            state.currentRows.forEach(function (r) {
                var ok = activeConds.every(function (c) { return evalCond(r, c); });
                if (ok) { state.selectedMap[r.uid] = true; hits++; }
            });
            if (tableWrap) tableWrap.scrollTop = 0;
            renderTable();
            try {
                if (window.__vizChart && window.__vizChart.onQueryChanged) {
                    window.__vizChart.onQueryChanged('按属性选择', Object.keys(state.selectedMap), state.source, state.distMap);
                }
            } catch (e) { }
            if (!silent) toast(hits ? ('按属性选中 ' + hits + ' 条要素') : '没有满足组合条件的记录', !hits);
            return hits;
        }

        function panelBottomPad() {
            if (!panel.hidden && !state.minimized) {
                return Math.round((panel.getBoundingClientRect().height || state.height) + 28);
            }
            return 48;
        }

        function panAboveDrawerIfNeeded(feat) {
            if (panel.hidden || state.minimized || !feat || !feat.geometry) return;
            if (feat.geometry.type !== 'Point') return;
            var h = panel.getBoundingClientRect().height || state.height;
            if (h <= 60) return;
            try {
                var ll = toMapCoord(feat.geometry.coordinates);
                var pt = map.latLngToContainerPoint(ll);
                var mapH = map.getSize().y;
                if (pt.y > mapH - h - 48) {
                    map.panBy([0, Math.round(h * 0.38)], { animate: false });
                }
            } catch (e) { }
        }

        function zoomToSelected() {
            var selUids = Object.keys(state.selectedMap);
            if (!selUids.length) { toast('请先选中至少一条要素', true); return false; }
            var pts = [];
            selUids.forEach(function (uid) {
                var r = state.rowMap[uid];
                if (!r || !r.feat) return;
                cfCoordList(r.feat).forEach(function (c) {
                    var ll = toMapCoord(c);
                    if (ll && isFinite(ll[0]) && isFinite(ll[1])) pts.push(ll);
                });
            });
            if (!pts.length) { toast('当前选中要素没有有效坐标', true); return false; }
            if (pts.length === 1) {
                map.setView(pts[0], Math.max(map.getZoom(), 16), { animate: false });
                if (!panel.hidden && !state.minimized) {
                    var h = panel.getBoundingClientRect().height || state.height;
                    map.panBy([0, Math.round(h * 0.42)], { animate: false });
                }
            } else {
                map.fitBounds(L.latLngBounds(pts), {
                    paddingTopLeft: [40, 40],
                    paddingBottomRight: [40, panelBottomPad()],
                    maxZoom: 16,
                    animate: false
                });
            }
            return true;
        }

        function round6(n) { return Math.round(Number(n) * 1e6) / 1e6; }
        function gcjPairToWgs(c) {
            var w = gcj2wgs([c[1], c[0]]);
            return [round6(w[1]), round6(w[0])];
        }
        function convertGeomCrs(geom, crs) {
            var out = JSON.parse(JSON.stringify(geom));
            if (crs !== 'WGS-84' || !out || !out.coordinates) return out;
            if (out.type === 'Point') out.coordinates = gcjPairToWgs(out.coordinates);
            else if (out.type === 'LineString') out.coordinates = out.coordinates.map(gcjPairToWgs);
            else if (out.type === 'Polygon') out.coordinates = out.coordinates.map(function (ring) { return ring.map(gcjPairToWgs); });
            return out;
        }
        function activeExpFields() {
            var f = ATTR_COLS.filter(function (c) { return !!state.expFields[c.key]; }).map(function (c) { return c.key; });
            return f.length ? f : ['name'];
        }
        function safeAttrExpName(raw, fallback) {
            var s = String(raw || '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\.(geojson|csv)$/i, '').trim();
            return (s || fallback || '常德属性筛选导出').slice(0, 60);
        }

        function buildSelectedGeoJSON(opts) {
            opts = opts || {};
            var fields = Array.isArray(opts.fields) && opts.fields.length ? opts.fields : activeExpFields();
            var crs = opts.crs === 'WGS-84' ? 'WGS-84' : 'GCJ-02';
            var feats = [];
            var fieldSet = {};
            fields.forEach(function (k) { fieldSet[k] = true; });
            state.currentRows.forEach(function (r) {
                if (!state.selectedMap[r.uid] || !r.feat || !r.feat.geometry) return;
                var props = {};
                if (fieldSet.name) props.name = r.name;
                if (fieldSet.category) props.category = r.category;
                if (fieldSet.subtype) props.type = r.subtype || '';
                if (fieldSet.adname) props.adname = r.adname === '-' ? '' : r.adname;
                if (fieldSet.address) props.address = r.address === '-' ? '' : r.address;
                if (fieldSet.remark) props.remark = r.remark === '-' ? '' : r.remark;
                if (fieldSet.source) props.source = r.source;
                if (state.distMap && typeof r._dist === 'number' && isFinite(r._dist)) {
                    props.distance_m = Math.round(r._dist);
                    props.distance_text = r.distance;
                }
                feats.push({
                    type: 'Feature',
                    id: r.feat.id || r.uid,
                    geometry: convertGeomCrs(r.feat.geometry, crs),
                    properties: props
                });
            });
            return {
                type: 'FeatureCollection',
                name: 'changde-attr-selected',
                selected_from: state.source,
                crs: crs,
                crs_note: crs === 'WGS-84'
                    ? '坐标已由 GCJ-02 实时纠偏为 WGS-84，可直接叠加 QGIS / OSM'
                    : '坐标为 GCJ-02（高德/腾讯系，非 WGS-84）；如需 WGS-84 请切换坐标系导出',
                generated: new Date().toISOString(),
                count: feats.length,
                features: feats
            };
        }

        function csvCell(v) {
            var s = String(v == null ? '' : v);
            // v144：防 CSV 公式注入（保留合法纯负数如 -12.3，拦截 =/+/-/@/Tab/CR 开头载荷）
            if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-\d+(\.\d+)?$/.test(s))) s = "'" + s;
            if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
            return s;
        }
        function buildSelectedCSV(opts) {
            opts = opts || {};
            var fields = Array.isArray(opts.fields) && opts.fields.length ? opts.fields : activeExpFields();
            var crs = opts.crs === 'WGS-84' ? 'WGS-84' : 'GCJ-02';
            var colMap = {};
            ATTR_COLS.forEach(function (c) { colMap[c.key] = c.label; });
            var hasDist = !!state.distMap;
            var headerCols = fields.map(function (k) { return csvCell(colMap[k] || k); });
            if (hasDist) headerCols.push(csvCell('距离(m)'));
            var lines = [headerCols.concat(['lng', 'lat']).join(',')];
            state.currentRows.forEach(function (r) {
                if (!state.selectedMap[r.uid] || !r.feat) return;
                var pts = cfCoordList(r.feat);
                var pt = pts[0] ? (crs === 'WGS-84' ? gcjPairToWgs(pts[0]) : [round6(pts[0][0]), round6(pts[0][1])]) : ['', ''];
                var vals = fields.map(function (k) {
                    var v = r[k];
                    return csvCell(v === '-' ? '' : v);
                });
                if (hasDist) vals.push(csvCell(typeof r._dist === 'number' && isFinite(r._dist) ? Math.round(r._dist) : ''));
                lines.push(vals.concat([pt[0], pt[1]]).join(','));
            });
            return '\uFEFF' + lines.join('\r\n');
        }

        function triggerBlobDownload(blob, filename) {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
        }

        function renderExpFields() {
            if (!expFieldsBox) return;
            var onCnt = activeExpFields().length;
            expFieldsBox.innerHTML = ATTR_COLS.map(function (c) {
                var chk = !!state.expFields[c.key];
                var dis = chk && onCnt <= 1 ? ' disabled' : '';
                return '<label><input type="checkbox" data-exp-col="' + c.key + '"' + (chk ? ' checked' : '') + dis + '>' + esc(c.label) + '</label>';
            }).join('');
        }
        function updateExpSummary() {
            if (!expSummaryEl) return;
            var cnt = Object.keys(state.selectedMap).length;
            var fmt = (expFmtEl && expFmtEl.value === 'csv') ? 'CSV' : 'GeoJSON';
            var crs = (expCrsEl && expCrsEl.value === 'WGS-84') ? 'WGS-84' : 'GCJ-02';
            expSummaryEl.textContent = '已选 ' + cnt + ' 条 · ' + fmt + ' · ' + crs;
        }
        function openExportPop() {
            var cnt = Object.keys(state.selectedMap).length;
            if (!cnt) { toast('请先选中至少一条要素', true); return false; }
            if (colsPop) colsPop.hidden = true;
            if (!expPop) {
                var payload = buildSelectedGeoJSON();
                var fname = safeAttrExpName('', '常德属性筛选导出_' + payload.count + '条') + '.geojson';
                triggerBlobDownload(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), fname);
                toast('已导出 ' + payload.count + ' 条选中要素');
                return true;
            }
            var srcOpt = layerSel.options[layerSel.selectedIndex];
            var srcText = (srcOpt ? srcOpt.textContent : '属性表').replace(/[（(].*?[）)]/g, '').replace(/^文件：/, '').trim() || '属性表';
            if (expNameEl) expNameEl.value = srcText + '_' + cnt + '条';
            renderExpFields();
            updateExpSummary();
            expPop.hidden = false;
            if (expNameEl) { setTimeout(function () { try { expNameEl.focus(); expNameEl.select(); } catch (e) { } }, 20); }
            return true;
        }
        function confirmExport() {
            var cnt = Object.keys(state.selectedMap).length;
            if (!cnt) { toast('请先选中至少一条要素', true); return false; }
            var fmt = (expFmtEl && expFmtEl.value === 'csv') ? 'csv' : 'geojson';
            var crs = (expCrsEl && expCrsEl.value === 'WGS-84') ? 'WGS-84' : 'GCJ-02';
            var fields = activeExpFields();
            var base = safeAttrExpName(expNameEl ? expNameEl.value : '', '常德属性筛选导出_' + cnt + '条');
            var ext = fmt === 'csv' ? '.csv' : '.geojson';
            var fname = base + ext;
            try {
                if (fmt === 'csv') {
                    var csvStr = buildSelectedCSV({ fields: fields, crs: crs });
                    triggerBlobDownload(new Blob([csvStr], { type: 'text/csv;charset=utf-8' }), fname);
                } else {
                    var payload = buildSelectedGeoJSON({ fields: fields, crs: crs });
                    if (typeof downloadGeoJSON === 'function') downloadGeoJSON(payload, fname);
                    else triggerBlobDownload(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), fname);
                }
                if (expPop) expPop.hidden = true;
                toast('已导出 ' + cnt + ' 条（' + fmt.toUpperCase() + ' · ' + crs + '）：' + fname);
                return true;
            } catch (e) {
                toast('导出失败：' + (e && e.message ? e.message : e), true);
                return false;
            }
        }

        function findMountedTr(uid) {
            var rows = tbodyEl.children;
            for (var i = 0; i < rows.length; i++) {
                if (rows[i].getAttribute('data-uid') === uid) return rows[i];
            }
            return null;
        }
        function indexOfUid(uid) {
            for (var i = 0; i < state.viewRows.length; i++) {
                if (state.viewRows[i].uid === uid) return i;
            }
            return -1;
        }
        function syncMountedRowStates() {
            var rows = tbodyEl.children;
            for (var i = 0; i < rows.length; i++) {
                var tr = rows[i];
                var u = tr.getAttribute('data-uid');
                if (!u) continue;
                tr.classList.toggle('sel', !!state.selectedMap[u]);
                tr.classList.toggle('attr-focus', !!(state.focusUidVal && state.focusUidVal === u));
            }
        }
        function locateFeatureForUid(uid) {
            var r = state.rowMap[uid];
            if (!r) return;
            if (r.origin === 'builtin') {
                if (!layerState[r.layerKey].visible) {
                    layerState[r.layerKey].visible = true;
                    var chk = document.getElementById('chk-' + r.layerKey);
                    if (chk) chk.checked = true;
                    refreshLayer(r.layerKey);
                    updateCounts();
                    syncLegend();
                    syncLayerActions();
                    renderHighlight();
                }
                map.once('popupopen', function () { panAboveDrawerIfNeeded(r.feat); });
                locateFeature(r.layerKey, r.feat);
            } else {
                selectCf(r.feat.id, true, false);
                panAboveDrawerIfNeeded(r.feat);
            }
        }

        function locateRow(uid, ev) {
            var r = state.rowMap[uid];
            if (!r) return;
            var idx = indexOfUid(uid);
            var isShift = !!(ev && ev.shiftKey);
            var isMod = !!(ev && (ev.ctrlKey || ev.metaKey));

            if (isShift && idx >= 0) {
                var from = state.anchorIdx >= 0 ? state.anchorIdx : idx;
                state.anchorIdx = from;
                if (!isMod) state.selectedMap = {};
                var lo = Math.min(from, idx), hi = Math.max(from, idx);
                for (var i = lo; i <= hi; i++) {
                    if (state.viewRows[i]) state.selectedMap[state.viewRows[i].uid] = true;
                }
                state.focusIdx = idx;
                state.focusUidVal = uid;
                updateHeaderControls();
                syncMountedRowStates();
                renderHighlight();
                return;
            }
            if (isMod) {
                if (state.selectedMap[uid]) delete state.selectedMap[uid];
                else state.selectedMap[uid] = true;
                state.anchorIdx = idx;
                state.focusIdx = idx;
                state.focusUidVal = uid;
                if (state.onlySelected && !state.selectedMap[uid]) {
                    renderTable();
                } else {
                    updateHeaderControls();
                    syncMountedRowStates();
                    renderHighlight();
                }
                return;
            }

            if (!state.onlySelected) {
                state.selectedMap = {};
                state.selectedMap[uid] = true;
            } else {
                state.selectedMap[uid] = true;
            }
            state.anchorIdx = idx;
            state.focusIdx = idx;
            state.focusUidVal = uid;
            var mountedTr = findMountedTr(uid);
            if (mountedTr) {
                syncMountedRowStates();
                updateHeaderControls();
                renderHighlight();
            } else {
                renderTable();
            }
            locateFeatureForUid(uid);
        }

        function selectAllView() {
            if (!state.viewRows.length) return 0;
            state.selectedMap = {};
            state.viewRows.forEach(function (r) { state.selectedMap[r.uid] = true; });
            state.anchorIdx = 0;
            state.focusIdx = 0;
            state.focusUidVal = state.viewRows[0].uid;
            updateHeaderControls();
            syncMountedRowStates();
            renderHighlight();
            toast('已全选当前列表 ' + state.viewRows.length + ' 条要素');
            return state.viewRows.length;
        }

        function focusUid(uid) {
            if (panel.hidden || state.minimized || !uid) return false;
            var idx = indexOfUid(uid);
            if (idx < 0) return false;
            state.focusIdx = idx;
            state.focusUidVal = uid;
            if (tableWrap) {
                var vh = tableWrap.clientHeight || state.height || 220;
                tableWrap.scrollTop = Math.max(0, Math.round(idx * ROW_H - vh / 2 + ROW_H / 2));
            }
            renderVisibleRows(true);
            return true;
        }

        function preferredActiveSource() {
            var anyBuiltinVis = ['school', 'hospital', 'scenic', 'road'].some(function (k) {
                return layerState[k] && layerState[k].visible && (layerState[k].data || []).length > 0;
            });
            if (anyBuiltinVis || !customFeatures.length) return 'public';
            var visSrcs = {};
            customFeatures.forEach(function (f) { if (cfRowVisible(f)) visSrcs[cfSource(f)] = true; });
            var keys = Object.keys(visSrcs);
            if (keys.length === 1) return 'cf_src:' + keys[0];
            if (keys.length > 1) return 'cf_all';
            return 'public';
        }
        function openPanel(sourceKey) {
            if (sourceKey) state.source = sourceKey;
            else if (state.source === 'public') state.source = preferredActiveSource();
            buildSourceOptions();
            state.minimized = false;
            panel.classList.remove('minimized');
            if (minBtn) { minBtn.textContent = '▾'; minBtn.title = '折叠 / 展开属性表'; }
            panel.hidden = false;
            document.body.classList.add('attr-open');
            updateHeightVar();
            if (tableWrap) tableWrap.scrollTop = 0;
            renderTable();
            renderConds();
            renderColsPop();
            if (expPop) expPop.hidden = true;
            state.dirty = false;
            if (typeof closeDrawer === 'function') closeDrawer();
            setTimeout(function () { try { map.invalidateSize(); } catch (e) { } }, 180);
        }

        function closePanel() {
            panel.hidden = true;
            if (colsPop) colsPop.hidden = true;
            if (expPop) expPop.hidden = true;
            document.body.classList.remove('attr-open');
            document.body.style.removeProperty('--attr-h');
            setTimeout(function () { try { map.invalidateSize(); } catch (e) { } }, 180);
        }

        function syncLive() {
            buildSourceOptions();
            if (panel.hidden) {
                state.dirty = true;
                if (Object.keys(state.selectedMap).length > 0) {
                    syncCurrentData();
                    renderHighlight();
                }
            } else {
                renderTable();
                state.dirty = false;
            }
            try { if (window.__spatial && window.__spatial.onDataChange) window.__spatial.onDataChange(); } catch (e) { }
            try { if (window.__vizChart && window.__vizChart.onDataChange) window.__vizChart.onDataChange(); } catch (e) { }
            try { if (window.__zoneSum && window.__zoneSum.onDataChange) window.__zoneSum.onDataChange(); } catch (e) { }
        }

        function syncTheme() {
            state.currentRows.forEach(function (r) { r.color = colorForRow(r); });
            if (!panel.hidden) {
                var children = tbodyEl.children;
                for (var i = 0; i < children.length; i++) {
                    var tr = children[i];
                    var uid = tr.getAttribute('data-uid');
                    if (!uid || !state.rowMap[uid]) continue;
                    var dot = tr.querySelector('.attr-kind-dot');
                    if (dot) dot.style.backgroundColor = state.rowMap[uid].color;
                }
            }
            if (Object.keys(state.selectedMap).length > 0) renderHighlight();
        }

        // 事件绑定
        if (tableWrap) {
            tableWrap.addEventListener('scroll', function () {
                if (state.viewRows.length <= VIRTUAL_THRESHOLD) return;
                if (state.scrollRaf) return;
                state.scrollRaf = requestAnimationFrame(function () {
                    state.scrollRaf = 0;
                    renderVisibleRows(false);
                });
            }, { passive: true });
        }
        if (btnFabAttr) {
            btnFabAttr.addEventListener('click', function () {
                if (!panel.hidden) closePanel();
                else openPanel(state.source || 'public');
            });
        }
        if (btnPublic) {
            btnPublic.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                openPanel('public');
            });
        }
        layerSel.addEventListener('change', function () {
            state.source = this.value || 'public';
            state.selectedMap = {};
            state.onlySelected = false;
            state.focusUidVal = null;
            if (tableWrap) tableWrap.scrollTop = 0;
            renderTable();
            if (state.conds[0]) updateValDatalist(state.conds[0].field);
        });
        if (onlySelBtn) {
            onlySelBtn.addEventListener('click', function () {
                state.onlySelected = !state.onlySelected;
                if (tableWrap) tableWrap.scrollTop = 0;
                renderTable();
            });
        }
        if (zoomSelBtn) zoomSelBtn.addEventListener('click', zoomToSelected);
        if (exportSelBtn) exportSelBtn.addEventListener('click', function (e) { e.stopPropagation(); openExportPop(); });
        if (expCloseBtn) expCloseBtn.addEventListener('click', function () { if (expPop) expPop.hidden = true; });
        if (expCancelBtn) expCancelBtn.addEventListener('click', function () { if (expPop) expPop.hidden = true; });
        if (expConfirmBtn) expConfirmBtn.addEventListener('click', confirmExport);
        if (expFmtEl) expFmtEl.addEventListener('change', updateExpSummary);
        if (expCrsEl) expCrsEl.addEventListener('change', updateExpSummary);
        if (expNameEl) {
            expNameEl.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') { e.preventDefault(); confirmExport(); }
            });
        }
        if (expFieldsBox) {
            expFieldsBox.addEventListener('change', function (e) {
                var cb = e.target;
                var key = cb && cb.getAttribute('data-exp-col');
                if (!key) return;
                if (!cb.checked && activeExpFields().length <= 1) { cb.checked = true; return; }
                state.expFields[key] = cb.checked;
                renderExpFields();
            });
        }
        if (expPop) {
            document.addEventListener('pointerdown', function (e) {
                if (expPop.hidden) return;
                if (expPop.contains(e.target) || (exportSelBtn && exportSelBtn.contains(e.target))) return;
                expPop.hidden = true;
            }, true);
        }
        if (clearSelBtn) {
            clearSelBtn.addEventListener('click', function () {
                state.selectedMap = {};
                state.onlySelected = false;
                state.focusUidVal = null;
                if (tableWrap) tableWrap.scrollTop = 0;
                renderTable();
                toast('已清除属性表选中与地图高亮');
            });
        }
        if (minBtn) {
            minBtn.addEventListener('click', function () {
                state.minimized = !state.minimized;
                panel.classList.toggle('minimized', state.minimized);
                minBtn.textContent = state.minimized ? '▴' : '▾';
                if (colsPop) colsPop.hidden = true;
                updateHeightVar();
                setTimeout(function () { try { map.invalidateSize(); } catch (e) { } }, 180);
            });
        }
        if (closeBtn) closeBtn.addEventListener('click', closePanel);

        // 挑战 4：列显隐弹窗
        if (colsBtn && colsPop) {
            colsBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                renderColsPop();
                colsPop.hidden = !colsPop.hidden;
            });
            colsPop.addEventListener('change', function (e) {
                var cb = e.target;
                var key = cb && cb.getAttribute('data-attr-col');
                if (!key) return;
                if (!cb.checked && activeCols().length <= 1) { cb.checked = true; return; }
                state.visibleCols[key] = cb.checked;
                try { localStorage.setItem(COL_STORAGE_KEY, JSON.stringify(state.visibleCols)); } catch (err) { }
                renderColsPop();
                renderTable();
            });
            document.addEventListener('pointerdown', function (e) {
                if (colsPop.hidden) return;
                if (colsPop.contains(e.target) || colsBtn.contains(e.target)) return;
                colsPop.hidden = true;
            }, true);
        }

        // 查询条件区事件委托
        if (condsBox) {
            condsBox.addEventListener('focusin', function (e) {
                var rowEl = e.target.closest && e.target.closest('.attr-cond-row');
                if (!rowEl) return;
                var idx = Number(rowEl.getAttribute('data-cond-idx'));
                if (state.conds[idx]) updateValDatalist(state.conds[idx].field);
            });
            condsBox.addEventListener('change', function (e) {
                var rowEl = e.target.closest && e.target.closest('.attr-cond-row');
                if (!rowEl) return;
                var idx = Number(rowEl.getAttribute('data-cond-idx'));
                var c = state.conds[idx];
                if (!c) return;
                if (e.target.classList.contains('attr-cond-field')) {
                    c.field = e.target.value;
                    updateValDatalist(c.field);
                } else if (e.target.classList.contains('attr-cond-op')) {
                    c.op = e.target.value;
                }
            });
            condsBox.addEventListener('input', function (e) {
                var rowEl = e.target.closest && e.target.closest('.attr-cond-row');
                if (!rowEl) return;
                var idx = Number(rowEl.getAttribute('data-cond-idx'));
                if (state.conds[idx] && e.target.classList.contains('attr-cond-val')) {
                    state.conds[idx].val = e.target.value;
                }
            });
            condsBox.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && e.target.classList.contains('attr-cond-val')) {
                    e.preventDefault();
                    runQuery(false);
                }
            });
            condsBox.addEventListener('click', function (e) {
                var del = e.target.closest && e.target.closest('.attr-cond-del');
                if (!del) return;
                var idx = Number(del.getAttribute('data-cond-del'));
                if (state.conds.length > 1) {
                    state.conds.splice(idx, 1);
                    renderConds();
                }
            });
        }
        if (addCondBtn) {
            addCondBtn.addEventListener('click', function () {
                if (state.conds.length >= 5) { toast('最多组合 5 个 AND 条件', true); return; }
                state.conds.push({ field: 'name', op: 'contains', val: '' });
                renderConds();
            });
        }
        if (runQueryBtn) runQueryBtn.addEventListener('click', function () { runQuery(false); });
        if (resetQueryBtn) {
            resetQueryBtn.addEventListener('click', function () {
                state.conds = [{ field: 'category', op: 'eq', val: '' }];
                state.selectedMap = {};
                state.onlySelected = false;
                state.focusUidVal = null;
                if (tableWrap) tableWrap.scrollTop = 0;
                renderConds();
                renderTable();
            });
        }

        // 挑战 3：点击表头升/降序排序
        theadEl.addEventListener('click', function (e) {
            var th = e.target.closest && e.target.closest('th[data-sort-col]');
            if (!th) return;
            var col = th.getAttribute('data-sort-col');
            if (state.sortCol !== col) {
                state.sortCol = col;
                state.sortDir = 'asc';
            } else if (state.sortDir === 'asc') {
                state.sortDir = 'desc';
            } else {
                state.sortCol = null;
                state.sortDir = null;
            }
            renderTable();
        });

        // 表格点击行（普通单击 / Shift 连选 / Ctrl 或 ⌘ 多选）
        tbodyEl.addEventListener('click', function (e) {
            var tr = e.target.closest && e.target.closest('tr[data-uid]');
            if (!tr) return;
            locateRow(tr.getAttribute('data-uid'), e);
        });

        // 键盘方向键导航（↑/↓ 配合 Shift 扩选，Enter 定位开卡）
        document.addEventListener('keydown', function (e) {
            if (panel.hidden || state.minimized) return;
            if (expPop && !expPop.hidden) return;
            var t = e.target;
            if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                if (!state.viewRows.length) return;
                e.preventDefault();
                var baseIdx = state.focusIdx >= 0 ? state.focusIdx : (state.focusUidVal ? indexOfUid(state.focusUidVal) : -1);
                if (baseIdx < 0) baseIdx = (e.key === 'ArrowDown') ? -1 : 0;
                var nextIdx = Math.max(0, Math.min(state.viewRows.length - 1, baseIdx + (e.key === 'ArrowDown' ? 1 : -1)));
                var nextRow = state.viewRows[nextIdx];
                if (!nextRow) return;
                if (e.shiftKey) {
                    var anchor = state.anchorIdx >= 0 ? state.anchorIdx : Math.max(0, baseIdx);
                    state.anchorIdx = anchor;
                    if (!(e.ctrlKey || e.metaKey)) state.selectedMap = {};
                    var lo = Math.min(anchor, nextIdx), hi = Math.max(anchor, nextIdx);
                    for (var i = lo; i <= hi; i++) {
                        if (state.viewRows[i]) state.selectedMap[state.viewRows[i].uid] = true;
                    }
                } else if (!state.onlySelected) {
                    state.selectedMap = {};
                    state.selectedMap[nextRow.uid] = true;
                    state.anchorIdx = nextIdx;
                }
                state.focusIdx = nextIdx;
                state.focusUidVal = nextRow.uid;
                if (tableWrap) {
                    var rowTop = nextIdx * ROW_H;
                    var st = tableWrap.scrollTop, vh = tableWrap.clientHeight || 200;
                    if (rowTop < st) tableWrap.scrollTop = rowTop;
                    else if (rowTop + ROW_H > st + vh) tableWrap.scrollTop = rowTop + ROW_H - vh;
                }
                updateHeaderControls();
                renderVisibleRows(true);
                renderHighlight();
            } else if (e.key === 'Enter' && state.focusUidVal && state.rowMap[state.focusUidVal]) {
                e.preventDefault();
                locateFeatureForUid(state.focusUidVal);
            }
        });

        // 挑战 1：顶部拖拽调整属性表高度（rAF 节流）
        if (resizer) {
            var dragH = null, dragRaf = 0, pendingH = null;
            resizer.addEventListener('pointerdown', function (e) {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                e.preventDefault();
                e.stopPropagation();
                if (state.minimized) {
                    state.minimized = false;
                    panel.classList.remove('minimized');
                    if (minBtn) minBtn.textContent = '▾';
                }
                dragH = { startY: e.clientY, startH: panel.getBoundingClientRect().height || state.height };
            });
            document.addEventListener('pointermove', function (e) {
                if (!dragH) return;
                var maxH = Math.max(220, Math.round(window.innerHeight * 0.68));
                pendingH = Math.round(Math.max(168, Math.min(maxH, dragH.startH + (dragH.startY - e.clientY))));
                if (!dragRaf) {
                    dragRaf = requestAnimationFrame(function () {
                        dragRaf = 0;
                        if (pendingH !== null) {
                            state.height = pendingH;
                            updateHeightVar();
                        }
                    });
                }
            }, true);
            function endDragH() {
                if (!dragH) return;
                dragH = null;
                if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
                if (pendingH !== null) { state.height = pendingH; pendingH = null; updateHeightVar(); }
                try { localStorage.setItem(H_STORAGE_KEY, String(state.height)); } catch (e) { }
                renderVisibleRows(true);
                try { map.invalidateSize(); } catch (e) { }
            }
            document.addEventListener('pointerup', endDragH, true);
            document.addEventListener('pointercancel', endDragH, true);
        }

        function applySpatialSelection(sourceKey, uidList, distMap, autoOpen, originLabel) {
            if (sourceKey) state.source = sourceKey;
            buildSourceOptions();
            state.distMap = distMap || null;
            state.selectedMap = {};
            (uidList || []).forEach(function (u) { state.selectedMap[u] = true; });
            state.onlySelected = (uidList && uidList.length > 0);
            state.focusUidVal = null;
            state.anchorIdx = -1;
            state.focusIdx = -1;
            if (state.distMap) {
                state.sortCol = 'distance';
                state.sortDir = 'asc';
            } else if (state.sortCol === 'distance') {
                state.sortCol = null;
                state.sortDir = null;
            }
            if (autoOpen && panel.hidden) {
                state.minimized = false;
                panel.classList.remove('minimized');
                if (minBtn) { minBtn.textContent = '▾'; minBtn.title = '折叠 / 展开属性表'; }
                panel.hidden = false;
                document.body.classList.add('attr-open');
                updateHeightVar();
                renderConds();
                renderColsPop();
                if (expPop) expPop.hidden = true;
                state.dirty = false;
                if (typeof closeDrawer === 'function') closeDrawer();
                setTimeout(function () { try { map.invalidateSize(); } catch (e) { } }, 180);
            }
            if (tableWrap) tableWrap.scrollTop = 0;
            renderTable();
            try {
                if (window.__vizChart && window.__vizChart.onQueryChanged) {
                    window.__vizChart.onQueryChanged(originLabel || '空间分析', uidList || [], state.source, state.distMap);
                }
            } catch (e) { }
            return Object.keys(state.selectedMap).length;
        }
        function applyChartFilter(uidList, onlySel) {
            state.selectedMap = {};
            (uidList || []).forEach(function (u) { state.selectedMap[u] = true; });
            state.onlySelected = !!onlySel && Object.keys(state.selectedMap).length > 0;
            state.focusUidVal = null;
            state.anchorIdx = -1;
            state.focusIdx = -1;
            if (tableWrap) tableWrap.scrollTop = 0;
            renderTable();
            return Object.keys(state.selectedMap).length;
        }
        function clearSpatialDist() {
            state.distMap = null;
            if (state.sortCol === 'distance') {
                state.sortCol = null;
                state.sortDir = null;
            }
            state.selectedMap = {};
            state.onlySelected = false;
            state.focusUidVal = null;
            state.anchorIdx = -1;
            state.focusIdx = -1;
            renderTable();
            try {
                if (window.__vizChart && window.__vizChart.onQueryCleared) window.__vizChart.onQueryCleared();
            } catch (e) { }
        }
        function getRowsForSource(sourceKey) {
            return collectRows(sourceKey || 'public').filter(isRowVisible);
        }
        function getSelectedCoords() {
            var out = [];
            Object.keys(state.selectedMap).forEach(function (uid) {
                var r = state.rowMap[uid];
                if (!r || !r.feat) return;
                var pts = cfCoordList(r.feat);
                if (!pts.length) return;
                out.push({ coord: [pts[0][0], pts[0][1]], name: r.name });
            });
            return out;
        }
        function focusAndLocate(uid) {
            if (!uid) return false;
            if (!state.rowMap[uid]) syncCurrentData();
            if (!state.rowMap[uid]) return false;
            state.focusUidVal = uid;
            if (!panel.hidden && !state.minimized) focusUid(uid);
            locateFeatureForUid(uid);
            return true;
        }

        window.__attrTable = {
            open: openPanel,
            close: closePanel,
            syncLive: syncLive,
            syncTheme: syncTheme,
            focusUid: focusUid,
            focusAndLocate: focusAndLocate,
            selectAllView: selectAllView,
            openExportPop: openExportPop,
            zoomToSelected: zoomToSelected,
            buildSelectedGeoJSON: buildSelectedGeoJSON,
            buildSelectedCSV: buildSelectedCSV,
            applySpatialSelection: applySpatialSelection,
            applyChartFilter: applyChartFilter,
            clearSpatialDist: clearSpatialDist,
            getRowsForSource: getRowsForSource,
            getSelectedCoords: getSelectedCoords,
            setSource: function (s) { state.source = s || 'public'; syncLive(); },
            query: function (conds) {
                if (Array.isArray(conds) && conds.length) {
                    state.conds = conds.map(function (c) {
                        return { field: c.field || 'name', op: c.op || 'contains', val: String(c.val || '') };
                    });
                    renderConds();
                }
                return runQuery(true);
            },
            clearSel: function () { state.selectedMap = {}; state.onlySelected = false; state.focusUidVal = null; state.anchorIdx = -1; state.focusIdx = -1; renderTable(); },
            getState: function () {
                return {
                    open: !panel.hidden,
                    minimized: state.minimized,
                    source: state.source,
                    height: state.height,
                    sortCol: state.sortCol,
                    sortDir: state.sortDir,
                    hasDistCol: !!state.distMap,
                    visibleCols: activeCols().map(function (c) { return c.key; }),
                    totalRows: state.currentRows.length,
                    filteredRows: state.viewRows.length,
                    shownRows: state.viewRows.length,
                    renderedDomRows: tbodyEl.querySelectorAll('tr:not(.attr-spacer)').length,
                    selectedIds: Object.keys(state.selectedMap),
                    highlightCount: attrHighlightLayer.getLayers().length,
                    onlySelected: state.onlySelected,
                    dirty: state.dirty
                };
            }
        };
    })();

    // ---------------- 13.12 v136：空间分析（按位置选择 + 缓冲区与周边查询 + 挑战 1~3） ----------------
    (function initSpatialAnalysis() {
        var panel = document.getElementById('spatial-panel');
        var foldBtn = document.getElementById('spatial-fold');
        var closeBtn = document.getElementById('spatial-close');
        var btnFabLoc = document.getElementById('btn-spatial-loc');
        var btnFabBuf = document.getElementById('btn-spatial-buf');
        var btnFabZone = document.getElementById('btn-spatial-zone');
        var btnFabClearAll = document.getElementById('btn-spatial-clear');
        var btnFabViz = document.getElementById('btn-spatial-viz');
        var btnFabChart = document.getElementById('btn-spatial-chart');
        var tabBtns = panel ? Array.prototype.slice.call(panel.querySelectorAll('.sp-tab')) : [];
        var paneLoc = document.getElementById('sp-pane-loc');
        var paneBuf = document.getElementById('sp-pane-buf');
        var paneZone = document.getElementById('sp-pane-zone');
        var paneViz = document.getElementById('sp-pane-viz');
        var paneChart = document.getElementById('sp-pane-chart');
        var locTargetSel = document.getElementById('sp-loc-target');
        var btnDrawRect = document.getElementById('sp-draw-rect');
        var btnDrawCircle = document.getElementById('sp-draw-circle');
        var btnDrawPoly = document.getElementById('sp-draw-poly');
        var btnDrawFace = document.getElementById('sp-draw-face');
        var polyOps = document.getElementById('sp-poly-ops');
        var btnPolyUndo = document.getElementById('sp-poly-undo');
        var btnPolyDone = document.getElementById('sp-poly-done');
        var btnPolyCancel = document.getElementById('sp-poly-cancel');
        var locHint = document.getElementById('sp-loc-hint');
        var bufTargetSel = document.getElementById('sp-buf-target');
        var bufRadiusInput = document.getElementById('sp-buf-radius');
        var bufUnitSel = document.getElementById('sp-buf-unit');
        var presetBtns = panel ? Array.prototype.slice.call(panel.querySelectorAll('[data-buf-preset]')) : [];
        var btnBufPick = document.getElementById('sp-buf-pick');
        var chkBufMulti = document.getElementById('sp-buf-multi');
        var btnBufFromSel = document.getElementById('sp-buf-from-sel');
        var bufHint = document.getElementById('sp-buf-hint');
        var statsCard = document.getElementById('sp-stats-card');
        var btnOpenAttr = document.getElementById('sp-open-attr');
        var btnClear = document.getElementById('sp-clear');
        if (!panel || !locTargetSel || !bufTargetSel) return;

        // 独立临时分析图层（严禁写入 localStorage / customFeatures / 全局导出）
        var spatialLayer = L.layerGroup().addTo(map);
        var draftLayer = L.layerGroup().addTo(map);

        var sp = {
            tab: 'loc',          // 'loc' | 'buf'
            folded: false,
            interact: null,      // null | 'rect' | 'circle' | 'polygon' | 'buf-pick'
            dragging: false,
            dragStartGcj: null,
            polyPts: [],         // GCJ-02 [[lng, lat], ...]
            activeAnalysis: null, // { type:'rect'|'circle'|'polygon'|'buffer', ... }
            lastResult: null,     // { target, count, distMap, nearest, farthest, radiusMeters }
            recomputing: false
        };

        function formatDist(m) {
            if (typeof m !== 'number' || !isFinite(m)) return '-';
            if (m < 1000) return Math.round(m) + ' m';
            return (m / 1000).toFixed(2) + ' km';
        }
        function distGcj(c1, c2) {
            return L.latLng(c1[1], c1[0]).distanceTo(L.latLng(c2[1], c2[0]));
        }
        function spatialPalette() {
            var cls = document.body.classList;
            if (cls.contains('theme-paper')) {
                return { stroke: '#8c3b1e', fill: '#a64d2b', fillOp: 0.14, centerFill: '#8c3b1e', centerStroke: '#faf7ef' };
            }
            if (cls.contains('theme-night')) {
                return { stroke: '#818cf8', fill: '#6366f1', fillOp: 0.22, centerFill: '#fbbf24', centerStroke: '#0f172a' };
            }
            var acc = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#b5495b';
            return { stroke: acc, fill: acc, fillOp: 0.16, centerFill: acc, centerStroke: '#ffffff' };
        }

        // ---- 精准几何空间判定 ----
        function pointInRect(pt, b) {
            return pt[0] >= b.minLng && pt[0] <= b.maxLng && pt[1] >= b.minLat && pt[1] <= b.maxLat;
        }
        function pointInCircle(pt, center, radiusMeters) {
            return distGcj(pt, center) <= radiusMeters;
        }
        function pointToSegDistMeters(pt, a, b) {
            var px = pt[0], py = pt[1], ax = a[0], ay = a[1], bx = b[0], by = b[1];
            var dx = bx - ax, dy = by - ay;
            var len2 = dx * dx + dy * dy;
            if (len2 <= 1e-18) return distGcj(pt, a);
            var t = ((px - ax) * dx + (py - ay) * dy) / len2;
            t = Math.max(0, Math.min(1, t));
            return distGcj(pt, [ax + t * dx, ay + t * dy]);
        }
        // 射线法 + 边界容差（杜绝凹多边形外包盒误选）
        function pointInPolygon(pt, ring) {
            if (!ring || ring.length < 3) return false;
            var x = pt[0], y = pt[1];
            var inside = false;
            for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                var xi = ring[i][0], yi = ring[i][1];
                var xj = ring[j][0], yj = ring[j][1];
                if (pointToSegDistMeters(pt, ring[i], ring[j]) <= 1.5) return true;
                var intersect = ((yi > y) !== (yj > y)) &&
                    (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-18) + xi);
                if (intersect) inside = !inside;
            }
            return inside;
        }
        function featCoords(feat) {
            return cfCoordList(feat);
        }
        function featMinDistToCenters(feat, centers) {
            var pts = featCoords(feat);
            if (!pts.length || !centers.length) return Infinity;
            var best = Infinity;
            for (var i = 0; i < pts.length; i++) {
                for (var j = 0; j < centers.length; j++) {
                    var d = distGcj(pts[i], centers[j].coord);
                    if (d < best) best = d;
                }
            }
            return best;
        }

        function buildTargetOptions() {
            var alive = builtinAliveKeys();
            var opts = [{ val: 'public', label: '公共设施总表（全部点）' }];
            alive.forEach(function (k) {
                var cnt = (layerState[k].data || []).length;
                opts.push({ val: 'builtin:' + k, label: (LAYER_CONFIG[k] ? LAYER_CONFIG[k].name : k) + '（' + cnt + '）' });
            });
            var cfSrcKeys = [];
            if (customFeatures.length) {
                opts.push({ val: 'cf_all', label: '我的图层 · 全部（' + customFeatures.length + '）' });
                var bySrc = {};
                customFeatures.forEach(function (f) {
                    var s = cfSource(f);
                    if (!bySrc[s]) { bySrc[s] = 0; cfSrcKeys.push(s); }
                    bySrc[s]++;
                });
                cfSrcKeys.forEach(function (s) {
                    opts.push({ val: 'cf_src:' + s, label: '文件：' + s + '（' + bySrc[s] + '）' });
                });
            }
            var anyBuiltinVis = ['school', 'hospital', 'scenic', 'road'].some(function (k) {
                return layerState[k] && layerState[k].visible && (layerState[k].data || []).length > 0;
            });
            var autoDefault = (!anyBuiltinVis && cfSrcKeys.length) ? (cfSrcKeys.length === 1 ? ('cf_src:' + cfSrcKeys[0]) : 'cf_all') : null;
            [locTargetSel, bufTargetSel].forEach(function (sel, idx) {
                var prev = sel.value || (autoDefault || (idx === 1 ? 'builtin:hospital' : 'public'));
                if (autoDefault && (prev === 'public' || prev.indexOf('builtin:') === 0)) prev = autoDefault;
                var hasPrev = opts.some(function (o) { return o.val === prev; });
                var cur = hasPrev ? prev : (autoDefault || 'public');
                sel.innerHTML = opts.map(function (o) {
                    return '<option value="' + esc(o.val) + '"' + (o.val === cur ? ' selected' : '') + '>' + esc(o.label) + '</option>';
                }).join('');
            });
        }

        function getRadiusMeters() {
            var v = parseFloat(bufRadiusInput ? bufRadiusInput.value : '500');
            if (!isFinite(v) || v <= 0) v = 500;
            var u = bufUnitSel ? bufUnitSel.value : 'm';
            return u === 'km' ? v * 1000 : v;
        }
        function syncPresetActive() {
            var rm = Math.round(getRadiusMeters());
            presetBtns.forEach(function (b) {
                var pv = Number(b.getAttribute('data-buf-preset'));
                var hit = (pv === rm);
                b.classList.toggle('active', hit);
                b.classList.toggle('on', hit);
            });
        }
        function setRadiusMeters(meters) {
            if (!bufRadiusInput || !bufUnitSel) return;
            if (meters >= 1000 && meters % 1000 === 0) {
                bufUnitSel.value = 'km';
                bufRadiusInput.value = String(meters / 1000);
            } else {
                bufUnitSel.value = 'm';
                bufRadiusInput.value = String(Math.round(meters));
            }
            syncPresetActive();
        }

        function updateModeButtons() {
            if (btnDrawRect) btnDrawRect.classList.toggle('active', sp.interact === 'rect');
            if (btnDrawCircle) btnDrawCircle.classList.toggle('active', sp.interact === 'circle');
            if (btnDrawPoly) btnDrawPoly.classList.toggle('active', sp.interact === 'polygon');
            if (btnDrawFace) btnDrawFace.classList.toggle('active', sp.interact === 'face');
            if (btnBufPick) btnBufPick.classList.toggle('active', sp.interact === 'buf-pick');
            if (polyOps) polyOps.hidden = (sp.interact !== 'polygon');
            if (btnFabLoc) btnFabLoc.classList.toggle('active', !panel.hidden && sp.tab === 'loc');
            if (btnFabBuf) btnFabBuf.classList.toggle('active', !panel.hidden && sp.tab === 'buf');
            if (btnFabZone) btnFabZone.classList.toggle('active', !panel.hidden && sp.tab === 'zone');
            if (btnFabViz) btnFabViz.classList.toggle('active', !panel.hidden && sp.tab === 'viz');
            if (btnFabChart) btnFabChart.classList.toggle('active', !panel.hidden && sp.tab === 'chart');
            document.body.classList.toggle('spatial-cursor', !!sp.interact);
        }

        function setTab(tab) {
            sp.tab = (tab === 'buf' || tab === 'zone' || tab === 'viz' || tab === 'chart') ? tab : 'loc';
            tabBtns.forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-sp-tab') === sp.tab);
            });
            if (paneLoc) paneLoc.hidden = (sp.tab !== 'loc');
            if (paneBuf) paneBuf.hidden = (sp.tab !== 'buf');
            if (paneZone) paneZone.hidden = (sp.tab !== 'zone');
            if (paneViz) paneViz.hidden = (sp.tab !== 'viz');
            if (paneChart) paneChart.hidden = (sp.tab !== 'chart');
            if (statsCard) {
                var showStats = (sp.tab === 'loc' || sp.tab === 'buf') && !!sp.lastResult;
                statsCard.hidden = !showStats;
            }
            if (sp.tab === 'chart' && window.__vizChart && window.__vizChart.onTabShown) {
                setTimeout(function () { window.__vizChart.onTabShown(); }, 20);
            }
            updateModeButtons();
        }

        function renderStats() {
            if (!statsCard) return;
            var res = sp.lastResult;
            if (!res) {
                statsCard.hidden = true;
                statsCard.innerHTML = '';
                return;
            }
            var html = '';
            if (res.mode === 'buffer') {
                html += '<div class="sp-stat-row"><span>缓冲半径</span><strong>' + esc(formatDist(res.radiusMeters)) +
                    (res.centerCount > 1 ? (' × ' + res.centerCount + ' 中心') : '') + '</strong></div>';
                html += '<div class="sp-stat-row"><span>范围内命中</span><strong>' + res.count + ' 个设施</strong></div>';
                if (res.nearest) {
                    html += '<div class="sp-stat-row"><span>最近设施</span><button type="button" class="sp-near-link" data-sp-uid="' +
                        esc(res.nearest.uid) + '" title="点击定位到地图">' + esc(res.nearest.name) + '（' + esc(formatDist(res.nearest.dist)) + '）</button></div>';
                }
                if (res.farthest && res.count > 1) {
                    html += '<div class="sp-stat-row"><span>最远设施</span><strong>' + esc(res.farthest.name) + '（' + esc(formatDist(res.farthest.dist)) + '）</strong></div>';
                }
            } else {
                var modeLabel = res.mode === 'rect' ? '矩形框选' : (res.mode === 'circle' ? '圆形框选' : (res.mode === 'face' ? ('面要素：' + (res.faceName || '选中区域')) : '多边形框选'));
                html += '<div class="sp-stat-row"><span>选择方式</span><strong>' + esc(modeLabel) + '</strong></div>';
                if (res.mode === 'circle' && isFinite(res.radiusMeters)) {
                    html += '<div class="sp-stat-row"><span>选区半径</span><strong>' + esc(formatDist(res.radiusMeters)) + '</strong></div>';
                }
                html += '<div class="sp-stat-row"><span>命中要素</span><strong>' + res.count + ' 个</strong></div>';
            }
            statsCard.innerHTML = html;
            statsCard.hidden = false;
        }

        function renderActiveGraphics() {
            spatialLayer.clearLayers();
            var act = sp.activeAnalysis;
            if (!act) return;
            var pal = spatialPalette();
            if (act.type === 'rect') {
                var sw = toMapCoord([act.bounds.minLng, act.bounds.minLat]);
                var ne = toMapCoord([act.bounds.maxLng, act.bounds.maxLat]);
                L.rectangle([sw, ne], {
                    color: pal.stroke, weight: 2.2, dashArray: '6 4',
                    fillColor: pal.fill, fillOpacity: pal.fillOp, interactive: false
                }).addTo(spatialLayer);
            } else if (act.type === 'circle') {
                var cLL = toMapCoord(act.center);
                L.circle(cLL, {
                    radius: act.radiusMeters,
                    color: pal.stroke, weight: 2.2, dashArray: '6 4',
                    fillColor: pal.fill, fillOpacity: pal.fillOp, interactive: false
                }).addTo(spatialLayer);
                L.circleMarker(cLL, {
                    radius: 5, color: pal.centerStroke, weight: 2,
                    fillColor: pal.centerFill, fillOpacity: 1, interactive: false
                }).addTo(spatialLayer);
            } else if (act.type === 'polygon') {
                var ringLL = act.ring.map(toMapCoord);
                L.polygon(ringLL, {
                    color: pal.stroke, weight: 2.2, dashArray: '6 4',
                    fillColor: pal.fill, fillOpacity: pal.fillOp, interactive: false
                }).addTo(spatialLayer);
            } else if (act.type === 'face' && act.geometry) {
                var polys = act.geometry.type === 'MultiPolygon' ? act.geometry.coordinates : [act.geometry.coordinates];
                polys.forEach(function (rings) {
                    var latlngRings = rings.map(function (rg) { return rg.map(toMapCoord); });
                    L.polygon(latlngRings, {
                        color: pal.stroke, weight: 2.6, dashArray: '6 4',
                        fillColor: pal.fill, fillOpacity: pal.fillOp, interactive: false
                    }).addTo(spatialLayer);
                });
            } else if (act.type === 'buffer') {
                act.centers.forEach(function (cObj) {
                    var cLL = toMapCoord(cObj.coord);
                    L.circle(cLL, {
                        radius: act.radiusMeters,
                        color: pal.stroke, weight: 2.4,
                        fillColor: pal.fill, fillOpacity: pal.fillOp, interactive: false
                    }).addTo(spatialLayer);
                    var mk = L.circleMarker(cLL, {
                        radius: 6.5, color: pal.centerStroke, weight: 2.4,
                        fillColor: pal.centerFill, fillOpacity: 1, interactive: false
                    }).addTo(spatialLayer);
                    if (cObj.name) {
                        mk.bindTooltip('缓冲中心：' + esc(cObj.name), { direction: 'top', offset: [0, -8] });
                    }
                });
            }
        }

        function evaluateActive(autoOpen, silent) {
            var act = sp.activeAnalysis;
            if (!act || !window.__attrTable || !window.__attrTable.getRowsForSource) return null;
            if (sp.recomputing) return null;
            sp.recomputing = true;
            try {
                renderActiveGraphics();
                var target = act.target || (act.type === 'buffer' ? bufTargetSel.value : locTargetSel.value) || 'public';
                var rows = window.__attrTable.getRowsForSource(target);
                var hitUids = [];
                var distMap = null;
                var hitItems = [];

                if (act.type === 'rect') {
                    rows.forEach(function (r) {
                        var pts = featCoords(r.feat);
                        if (pts.some(function (pt) { return pointInRect(pt, act.bounds); })) hitUids.push(r.uid);
                    });
                    sp.lastResult = { mode: 'rect', target: target, count: hitUids.length };
                } else if (act.type === 'circle') {
                    rows.forEach(function (r) {
                        var pts = featCoords(r.feat);
                        if (pts.some(function (pt) { return pointInCircle(pt, act.center, act.radiusMeters); })) hitUids.push(r.uid);
                    });
                    sp.lastResult = { mode: 'circle', target: target, count: hitUids.length, radiusMeters: act.radiusMeters };
                } else if (act.type === 'polygon') {
                    rows.forEach(function (r) {
                        var pts = featCoords(r.feat);
                        if (pts.some(function (pt) { return pointInPolygon(pt, act.ring); })) hitUids.push(r.uid);
                    });
                    sp.lastResult = { mode: 'polygon', target: target, count: hitUids.length };
                } else if (act.type === 'face') {
                    rows.forEach(function (r) {
                        var pts = featCoords(r.feat);
                        if (pts.some(function (pt) { return window.__zoneSum && window.__zoneSum.pointInGeometry ? window.__zoneSum.pointInGeometry(pt, act.geometry) > 0 : false; })) {
                            hitUids.push(r.uid);
                        }
                    });
                    sp.lastResult = { mode: 'face', target: target, count: hitUids.length, faceName: act.faceName || '' };
                } else if (act.type === 'buffer') {
                    distMap = {};
                    rows.forEach(function (r) {
                        var d = featMinDistToCenters(r.feat, act.centers);
                        if (d <= act.radiusMeters) {
                            hitUids.push(r.uid);
                            distMap[r.uid] = d;
                            hitItems.push({ uid: r.uid, name: r.name, dist: d });
                        }
                    });
                    hitItems.sort(function (a, b) { return a.dist - b.dist; });
                    sp.lastResult = {
                        mode: 'buffer',
                        target: target,
                        count: hitUids.length,
                        radiusMeters: act.radiusMeters,
                        centerCount: act.centers.length,
                        nearest: hitItems.length ? hitItems[0] : null,
                        farthest: hitItems.length ? hitItems[hitItems.length - 1] : null,
                        items: hitItems
                    };
                }

                var originLbl = act.type === 'buffer'
                    ? ('缓冲区（' + formatDist(act.radiusMeters) + '）')
                    : (act.type === 'rect' ? '矩形位置选择' : (act.type === 'circle' ? '圆形位置选择' : (act.type === 'face' ? ('面要素：' + (act.faceName || '选中区域')) : '多边形位置选择')));
                window.__attrTable.applySpatialSelection(target, hitUids, distMap, !!autoOpen, originLbl);
                renderStats();
                if (statsCard && (sp.tab === 'zone' || sp.tab === 'viz' || sp.tab === 'chart')) statsCard.hidden = true;
                if (!silent) {
                    if (act.type === 'buffer') {
                        toast(hitUids.length
                            ? ('缓冲区（' + formatDist(act.radiusMeters) + '）命中 ' + hitUids.length + ' 个设施，已按距离升序排列')
                            : ('缓冲区（' + formatDist(act.radiusMeters) + '）内暂无匹配设施'), !hitUids.length);
                    } else {
                        toast(hitUids.length
                            ? ('按位置选中 ' + hitUids.length + ' 个要素，已同步属性表')
                            : '当前选区内暂无可见要素', !hitUids.length);
                    }
                }
                return sp.lastResult;
            } finally {
                sp.recomputing = false;
            }
        }

        function stopInteraction() {
            sp.interact = null;
            sp.dragging = false;
            sp.dragStartGcj = null;
            sp.polyPts = [];
            draftLayer.clearLayers();
            try { map.dragging.enable(); } catch (e) { }
            if (APP_MODE === 'spatial') APP_MODE = 'idle';
            updateModeButtons();
            if (locHint) locHint.textContent = '选择一种绘制方式后在地图上圈选范围';
            if (bufHint) bufHint.textContent = '点击地图任意位置（或已有设施点）作为中心';
        }

        function startInteraction(mode) {
            if (sp.interact === mode) {
                stopInteraction();
                return;
            }
            stopInteraction();
            setAppMode('spatial');
            sp.interact = mode;
            if (mode === 'rect' || mode === 'circle') {
                try { map.dragging.disable(); } catch (e) { }
                if (locHint) locHint.textContent = mode === 'rect' ? '在地图上按住左键拖拽绘制矩形选区' : '在地图上按住左键从圆心向外拖拽圆形选区';
            } else if (mode === 'polygon') {
                sp.polyPts = [];
                if (locHint) locHint.textContent = '在地图上依次单击添加顶点（≥3 点），双击或点「完成多边形」闭合';
            } else if (mode === 'face') {
                if (locHint) locHint.textContent = '点击地图上任意已有面要素（自建/导入面或区域汇总面）即可按其真实边界选出内部设施';
            } else if (mode === 'buf-pick') {
                if (bufHint) bufHint.textContent = chkBufMulti && chkBufMulti.checked
                    ? '多中心模式：连续点击地图或已有设施点叠加缓冲区'
                    : '点击地图任意位置或已有设施点生成缓冲区';
            }
            updateModeButtons();
        }

        function redrawPolyDraft(hoverGcj) {
            draftLayer.clearLayers();
            var pts = sp.polyPts.slice();
            if (hoverGcj) pts.push(hoverGcj);
            if (!pts.length) return;
            var pal = spatialPalette();
            var lls = pts.map(toMapCoord);
            if (lls.length >= 3) {
                L.polygon(lls, { color: pal.stroke, weight: 2, dashArray: '5 4', fillColor: pal.fill, fillOpacity: pal.fillOp * 0.85, interactive: false }).addTo(draftLayer);
            } else if (lls.length >= 2) {
                L.polyline(lls, { color: pal.stroke, weight: 2, dashArray: '5 4', interactive: false }).addTo(draftLayer);
            }
            sp.polyPts.forEach(function (c) {
                L.circleMarker(toMapCoord(c), { radius: 4, color: '#fff', weight: 1.5, fillColor: pal.stroke, fillOpacity: 1, interactive: false }).addTo(draftLayer);
            });
        }

        function finishPolygon() {
            if (sp.interact !== 'polygon') return;
            if (sp.polyPts.length < 3) {
                toast('多边形至少需要 3 个顶点', true);
                return;
            }
            var ring = sp.polyPts.slice();
            stopInteraction();
            sp.activeAnalysis = { type: 'polygon', target: locTargetSel.value || 'public', ring: ring };
            evaluateActive(true, false);
        }

        function applyBufferCenter(gcjCoord, name) {
            var isMulti = !!(chkBufMulti && chkBufMulti.checked);
            var centers = (isMulti && sp.activeAnalysis && sp.activeAnalysis.type === 'buffer')
                ? sp.activeAnalysis.centers.slice()
                : [];
            centers.push({ coord: [gcjCoord[0], gcjCoord[1]], name: name || '' });
            sp.activeAnalysis = {
                type: 'buffer',
                target: bufTargetSel.value || 'public',
                radiusMeters: getRadiusMeters(),
                centers: centers
            };
            if (!isMulti) stopInteraction();
            evaluateActive(true, false);
        }

        // ---- 地图交互事件（矩形/圆拖拽、多边形点选、缓冲选点） ----
        map.on('mousedown', function (e) {
            if (uiHit(e)) return;
            if (sp.interact !== 'rect' && sp.interact !== 'circle') return;
            sp.dragging = true;
            sp.dragStartGcj = fromMapLatLng(e.latlng);
            draftLayer.clearLayers();
        });
        map.on('mousemove', function (e) {
            if (!sp.interact) return;
            var curGcj = fromMapLatLng(e.latlng);
            if (sp.interact === 'polygon' && sp.polyPts.length) {
                redrawPolyDraft(curGcj);
                return;
            }
            if (!sp.dragging || !sp.dragStartGcj) return;
            draftLayer.clearLayers();
            var pal = spatialPalette();
            if (sp.interact === 'rect') {
                var sw = toMapCoord([Math.min(sp.dragStartGcj[0], curGcj[0]), Math.min(sp.dragStartGcj[1], curGcj[1])]);
                var ne = toMapCoord([Math.max(sp.dragStartGcj[0], curGcj[0]), Math.max(sp.dragStartGcj[1], curGcj[1])]);
                L.rectangle([sw, ne], { color: pal.stroke, weight: 2, dashArray: '5 4', fillColor: pal.fill, fillOpacity: pal.fillOp, interactive: false }).addTo(draftLayer);
            } else if (sp.interact === 'circle') {
                var r = distGcj(sp.dragStartGcj, curGcj);
                var cLL = toMapCoord(sp.dragStartGcj);
                var cir = L.circle(cLL, { radius: Math.max(r, 1), color: pal.stroke, weight: 2, dashArray: '5 4', fillColor: pal.fill, fillOpacity: pal.fillOp, interactive: false }).addTo(draftLayer);
                cir.bindTooltip('半径 ' + formatDist(r), { permanent: true, direction: 'center' }).openTooltip();
            }
        });
        map.on('mouseup', function (e) {
            if (!sp.dragging || !sp.dragStartGcj) return;
            var mode = sp.interact;
            var startGcj = sp.dragStartGcj;
            var endGcj = fromMapLatLng(e.latlng);
            sp.dragging = false;
            sp.dragStartGcj = null;
            draftLayer.clearLayers();
            if (mode === 'rect') {
                var minLng = Math.min(startGcj[0], endGcj[0]);
                var maxLng = Math.max(startGcj[0], endGcj[0]);
                var minLat = Math.min(startGcj[1], endGcj[1]);
                var maxLat = Math.max(startGcj[1], endGcj[1]);
                if (distGcj([minLng, minLat], [maxLng, maxLat]) < 15) {
                    toast('拖拽范围过小，请重新拉框', true);
                    return;
                }
                stopInteraction();
                sp.activeAnalysis = {
                    type: 'rect',
                    target: locTargetSel.value || 'public',
                    bounds: { minLng: minLng, maxLng: maxLng, minLat: minLat, maxLat: maxLat }
                };
                evaluateActive(true, false);
            } else if (mode === 'circle') {
                var radius = distGcj(startGcj, endGcj);
                if (radius < 15) {
                    toast('圆半径过小，请向外拖拽', true);
                    return;
                }
                stopInteraction();
                sp.activeAnalysis = {
                    type: 'circle',
                    target: locTargetSel.value || 'public',
                    center: startGcj,
                    radiusMeters: radius
                };
                evaluateActive(true, false);
            }
        });
        map.on('click', function (e) {
            if (uiHit(e)) return;
            if (!sp.interact) return;
            if (sp.interact === 'polygon') {
                if (e.originalEvent && e.originalEvent.detail > 1) return;
                sp.polyPts.push(fromMapLatLng(e.latlng));
                redrawPolyDraft(null);
                if (locHint) locHint.textContent = '已添加 ' + sp.polyPts.length + ' 个顶点' + (sp.polyPts.length >= 3 ? '（双击或点「完成多边形」闭合）' : '');
            } else if (sp.interact === 'buf-pick') {
                applyBufferCenter(fromMapLatLng(e.latlng), '地图选点');
            }
        });
        map.on('dblclick', function (e) {
            if (uiHit(e)) return;
            if (sp.interact === 'polygon') {
                if (e.originalEvent) L.DomEvent.stop(e.originalEvent);
                finishPolygon();
            }
        });

        function openPanel(tab) {
            buildTargetOptions();
            closeFloatingPanels('spatial-panel');
            panel.hidden = false;
            panel.classList.add('open');
            sp.folded = false;
            panel.classList.remove('folded');
            if (foldBtn) foldBtn.textContent = '▾';
            setTab(tab || sp.tab);
            syncPresetActive();
            if (typeof closeDrawer === 'function') closeDrawer();
            updateModeButtons();
        }
        function closePanel() {
            stopInteraction();
            panel.classList.remove('open');
            panel.hidden = true;
            updateModeButtons();
        }
        function clearAll(silent) {
            stopInteraction();
            spatialLayer.clearLayers();
            sp.activeAnalysis = null;
            sp.lastResult = null;
            renderStats();
            if (window.__zoneSum && window.__zoneSum.clearResult) {
                window.__zoneSum.clearResult(true);
            }
            if (window.__vizChart && window.__vizChart.clearChartSel) {
                window.__vizChart.clearChartSel();
            }
            if (window.__attrTable && window.__attrTable.clearSpatialDist) {
                window.__attrTable.clearSpatialDist();
            }
            try { map.closePopup(); } catch (e) { }
            if (!silent) toast('已清空全部空间分析、缓冲区与区域汇总结果');
        }

        // ---- UI 事件绑定 ----
        if (btnFabLoc) btnFabLoc.addEventListener('click', function () {
            if (!panel.hidden && sp.tab === 'loc') closePanel();
            else openPanel('loc');
        });
        if (btnFabBuf) btnFabBuf.addEventListener('click', function () {
            if (!panel.hidden && sp.tab === 'buf') closePanel();
            else openPanel('buf');
        });
        if (btnFabZone) btnFabZone.addEventListener('click', function () {
            openPanel('zone');
            if (window.__zoneSum && window.__zoneSum.openModal) window.__zoneSum.openModal();
        });
        if (btnFabClearAll) btnFabClearAll.addEventListener('click', function () {
            clearAll(true);
            if (window.__zoneSum && window.__zoneSum.clearResult) window.__zoneSum.clearResult(true);
            toast('已清除全部空间分析与区域汇总临时图层');
        });
        if (btnFabViz) btnFabViz.addEventListener('click', function () {
            if (!panel.hidden && sp.tab === 'viz') closePanel();
            else openPanel('viz');
        });
        if (btnFabChart) btnFabChart.addEventListener('click', function () {
            if (!panel.hidden && sp.tab === 'chart') closePanel();
            else openPanel('chart');
        });
        if (foldBtn) foldBtn.addEventListener('click', function () {
            sp.folded = !sp.folded;
            panel.classList.toggle('folded', sp.folded);
            foldBtn.textContent = sp.folded ? '▸' : '▾';
        });
        if (closeBtn) closeBtn.addEventListener('click', closePanel);
        tabBtns.forEach(function (b) {
            b.addEventListener('click', function () {
                stopInteraction();
                setTab(b.getAttribute('data-sp-tab'));
            });
        });
        if (btnDrawRect) btnDrawRect.addEventListener('click', function () { startInteraction('rect'); });
        if (btnDrawCircle) btnDrawCircle.addEventListener('click', function () { startInteraction('circle'); });
        if (btnDrawPoly) btnDrawPoly.addEventListener('click', function () { startInteraction('polygon'); });
        if (btnDrawFace) btnDrawFace.addEventListener('click', function () { startInteraction('face'); });
        if (btnPolyUndo) btnPolyUndo.addEventListener('click', function () {
            if (sp.polyPts.length) {
                sp.polyPts.pop();
                redrawPolyDraft(null);
            }
        });
        if (btnPolyDone) btnPolyDone.addEventListener('click', finishPolygon);
        if (btnPolyCancel) btnPolyCancel.addEventListener('click', stopInteraction);
        if (btnBufPick) btnBufPick.addEventListener('click', function () { startInteraction('buf-pick'); });
        if (btnBufFromSel) btnBufFromSel.addEventListener('click', function () {
            if (!window.__attrTable || !window.__attrTable.getSelectedCoords) return;
            var coords = window.__attrTable.getSelectedCoords();
            if (!coords.length) {
                toast('属性表当前没有选中要素，请先选中或用「地图选点」', true);
                return;
            }
            if (coords.length > 30) {
                toast('选中要素过多（' + coords.length + '），已取前 30 个作为缓冲中心');
                coords = coords.slice(0, 30);
            }
            stopInteraction();
            sp.activeAnalysis = {
                type: 'buffer',
                target: bufTargetSel.value || 'public',
                radiusMeters: getRadiusMeters(),
                centers: coords
            };
            evaluateActive(true, false);
        });

        presetBtns.forEach(function (b) {
            b.addEventListener('click', function () {
                var pv = Number(b.getAttribute('data-buf-preset'));
                if (!isFinite(pv) || pv <= 0) return;
                setRadiusMeters(pv);
                if (sp.activeAnalysis && sp.activeAnalysis.type === 'buffer') {
                    sp.activeAnalysis.radiusMeters = pv;
                    evaluateActive(false, false);
                }
            });
        });
        function onBufParamChange() {
            syncPresetActive();
            if (sp.activeAnalysis && sp.activeAnalysis.type === 'buffer') {
                sp.activeAnalysis.radiusMeters = getRadiusMeters();
                sp.activeAnalysis.target = bufTargetSel.value || 'public';
                evaluateActive(false, true);
            }
        }
        if (bufRadiusInput) bufRadiusInput.addEventListener('change', onBufParamChange);
        if (bufUnitSel) bufUnitSel.addEventListener('change', onBufParamChange);
        if (bufTargetSel) bufTargetSel.addEventListener('change', onBufParamChange);
        if (locTargetSel) locTargetSel.addEventListener('change', function () {
            if (sp.activeAnalysis && sp.activeAnalysis.type !== 'buffer') {
                sp.activeAnalysis.target = locTargetSel.value || 'public';
                evaluateActive(false, true);
            }
        });
        if (statsCard) statsCard.addEventListener('click', function (e) {
            var btn = e.target && e.target.closest ? e.target.closest('[data-sp-uid]') : null;
            if (!btn) return;
            var uid = btn.getAttribute('data-sp-uid');
            if (uid && window.__attrTable && window.__attrTable.focusAndLocate) {
                window.__attrTable.focusAndLocate(uid);
            }
        });
        if (btnOpenAttr) btnOpenAttr.addEventListener('click', function () {
            if (window.__attrTable && window.__attrTable.open) {
                var target = (sp.activeAnalysis && sp.activeAnalysis.target) || (sp.tab === 'buf' ? bufTargetSel.value : locTargetSel.value) || 'public';
                window.__attrTable.open(target);
            }
        });
        if (btnClear) btnClear.addEventListener('click', function () { clearAll(false); });

        window.__spatial = {
            open: openPanel,
            close: closePanel,
            stopInteraction: stopInteraction,
            clearAll: clearAll,
            isInteracting: function () { return !!sp.interact; },
            syncCrs: function () { renderActiveGraphics(); },
            syncTheme: function () { renderActiveGraphics(); },
            onDataChange: function () {
                buildTargetOptions();
                if (sp.activeAnalysis && !sp.recomputing) evaluateActive(false, true);
            },
            onFeatureClick: function (feat, name) {
                if (sp.interact === 'face' && feat && feat.geometry && (feat.geometry.type === 'Polygon' || feat.geometry.type === 'MultiPolygon')) {
                    stopInteraction();
                    sp.activeAnalysis = { type: 'face', target: locTargetSel.value || 'public', geometry: feat.geometry, faceName: name || '面要素' };
                    evaluateActive(true, false);
                    return true;
                }
                if (sp.interact !== 'buf-pick') return false;
                var pts = featCoords(feat);
                if (!pts.length) return false;
                applyBufferCenter(pts[0], name || '设施点');
                return true;
            },
            selectByGeometry: function (geometry, target, faceName, autoOpen) {
                stopInteraction();
                if (target) locTargetSel.value = target;
                sp.activeAnalysis = { type: 'face', target: target || locTargetSel.value || 'public', geometry: geometry, faceName: faceName || '区域面' };
                return evaluateActive(autoOpen !== false, false);
            },
            // 供自动化验证与调试调用的编程接口
            selectByRect: function (bounds, target, autoOpen) {
                stopInteraction();
                if (target) locTargetSel.value = target;
                sp.activeAnalysis = { type: 'rect', target: target || locTargetSel.value || 'public', bounds: bounds };
                return evaluateActive(autoOpen !== false, true);
            },
            selectByCircle: function (centerGcj, radiusMeters, target, autoOpen) {
                stopInteraction();
                if (target) locTargetSel.value = target;
                sp.activeAnalysis = { type: 'circle', target: target || locTargetSel.value || 'public', center: centerGcj, radiusMeters: radiusMeters };
                return evaluateActive(autoOpen !== false, true);
            },
            selectByPolygon: function (ringGcj, target, autoOpen) {
                stopInteraction();
                if (target) locTargetSel.value = target;
                sp.activeAnalysis = { type: 'polygon', target: target || locTargetSel.value || 'public', ring: ringGcj };
                return evaluateActive(autoOpen !== false, true);
            },
            runBufferAt: function (centerGcj, radiusMeters, target, name, autoOpen) {
                stopInteraction();
                if (target) bufTargetSel.value = target;
                setRadiusMeters(radiusMeters);
                sp.activeAnalysis = {
                    type: 'buffer',
                    target: target || bufTargetSel.value || 'public',
                    radiusMeters: radiusMeters,
                    centers: [{ coord: centerGcj, name: name || '缓冲中心' }]
                };
                return evaluateActive(autoOpen !== false, true);
            },
            getState: function () {
                return {
                    open: !panel.hidden,
                    tab: sp.tab,
                    folded: sp.folded,
                    interact: sp.interact,
                    layerCount: spatialLayer.getLayers().length,
                    activeType: sp.activeAnalysis ? sp.activeAnalysis.type : null,
                    radiusMeters: getRadiusMeters(),
                    lastResult: sp.lastResult
                };
            }
        };
    })();

    // ---------------- 13.13 v137：专题可视化（普通点/聚合分级/Canvas热力图/标注开关）+ 统计图表联动 ----------------
    (function initVizAndChart() {
        var vizModeBtns = Array.prototype.slice.call(document.querySelectorAll('[data-viz-mode]'));
        var vizTargetSel = document.getElementById('sp-viz-target');
        var heatCfgBox = document.getElementById('sp-heat-cfg');
        var heatPalSel = document.getElementById('sp-heat-palette');
        var heatRadiusEl = document.getElementById('sp-heat-radius');
        var heatRadiusVal = document.getElementById('sp-heat-radius-val');
        var heatBlurEl = document.getElementById('sp-heat-blur');
        var heatBlurVal = document.getElementById('sp-heat-blur-val');
        var heatOpacityEl = document.getElementById('sp-heat-opacity');
        var heatOpacityVal = document.getElementById('sp-heat-opacity-val');
        var heatLegendEl = document.getElementById('sp-heat-legend');
        var heatResetBtn = document.getElementById('sp-heat-reset');
        var labelsToggleBtn = document.getElementById('sp-labels-toggle');
        var vizHintEl = document.getElementById('sp-viz-hint');

        var chartSourceEl = document.getElementById('sp-chart-source');
        var chartDimBtns = Array.prototype.slice.call(document.querySelectorAll('[data-chart-dim]'));
        var chartTypeBtns = Array.prototype.slice.call(document.querySelectorAll('[data-chart-type]'));
        var chartPngBtn = document.getElementById('sp-chart-png');
        var chartBox = document.getElementById('sp-chart-box');
        var chartSelBar = document.getElementById('sp-chart-selbar');
        var chartSelText = document.getElementById('sp-chart-sel-text');
        var chartZoomBtn = document.getElementById('sp-chart-zoom');
        var chartExportBtn = document.getElementById('sp-chart-export');
        var chartClearBtn = document.getElementById('sp-chart-clear');
        var chartSumEl = document.getElementById('sp-chart-summary');
        if (!vizTargetSel || !chartBox) return;

        // ---- 1. 轻量级 Canvas 热力图图层（零外部依赖，支持 3 套色带 + 实时滑块 + 缩放补偿） ----
        var HEAT_PALETTES = {
            classic: {
                stops: [[0.0, 'rgba(59,130,246,0)'], [0.22, '#3b82f6'], [0.46, '#22d3ee'], [0.68, '#22c55e'], [0.85, '#facc15'], [1.0, '#ef4444']],
                css: 'linear-gradient(90deg, rgba(59,130,246,.22) 0%, #3b82f6 22%, #22d3ee 46%, #22c55e 68%, #facc15 85%, #ef4444 100%)'
            },
            viridis: {
                stops: [[0.0, 'rgba(68,1,84,0)'], [0.22, '#440154'], [0.45, '#3b528b'], [0.68, '#21918c'], [0.86, '#5ec962'], [1.0, '#fde725']],
                css: 'linear-gradient(90deg, rgba(68,1,84,.25) 0%, #440154 22%, #3b528b 45%, #21918c 68%, #5ec962 86%, #fde725 100%)'
            }
        };
        function getThemeHeatPalette() {
            var cls = document.body.classList;
            if (cls.contains('theme-paper')) {
                return {
                    stops: [[0.0, 'rgba(180,83,9,0)'], [0.25, '#e7c9a9'], [0.55, '#c27849'], [0.8, '#9a3412'], [1.0, '#5c1908']],
                    css: 'linear-gradient(90deg, rgba(231,201,169,.35) 0%, #c27849 52%, #9a3412 80%, #5c1908 100%)'
                };
            }
            if (cls.contains('theme-night')) {
                return {
                    stops: [[0.0, 'rgba(99,102,241,0)'], [0.25, '#312e81'], [0.55, '#6366f1'], [0.8, '#a78bfa'], [1.0, '#fbbf24']],
                    css: 'linear-gradient(90deg, rgba(49,46,129,.4) 0%, #6366f1 55%, #a78bfa 80%, #fbbf24 100%)'
                };
            }
            var acc = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#b5495b';
            return {
                stops: [[0.0, 'rgba(244,114,182,0)'], [0.3, '#fbcfe8'], [0.6, '#f472b6'], [0.84, acc], [1.0, '#701a38']],
                css: 'linear-gradient(90deg, rgba(251,207,232,.4) 0%, #f472b6 55%, ' + acc + ' 82%, #701a38 100%)'
            };
        }
        function activeHeatPalette(key) {
            if (key === 'viridis') return HEAT_PALETTES.viridis;
            if (key === 'theme') return getThemeHeatPalette();
            return HEAT_PALETTES.classic;
        }
        function buildColorLut(stops) {
            var c = document.createElement('canvas');
            c.width = 1; c.height = 256;
            var g = c.getContext('2d');
            var grad = g.createLinearGradient(0, 0, 0, 256);
            stops.forEach(function (s) { grad.addColorStop(s[0], s[1]); });
            g.fillStyle = grad;
            g.fillRect(0, 0, 1, 256);
            return g.getImageData(0, 0, 1, 256).data;
        }

        var SimpleHeatLayer = L.Layer.extend({
            initialize: function (opts) {
                this._opts = Object.assign({ radius: 26, blur: 18, opacity: 0.82, palette: 'classic' }, opts || {});
                this._points = []; // GCJ-02 [[lng, lat], ...]
                this._lut = null;
                this._brush = null;
                this._brushR = 0;
                this._raf = 0;
                this._scale = 3; // v138：1/3 降采样渲染，像素量骤降 9 倍，GPU 双线性平滑放大，单帧 <5ms
            },
            onAdd: function (m) {
                this._map = m;
                if (!this._canvas) {
                    var c = document.createElement('canvas');
                    c.className = 'leaflet-heatmap-layer leaflet-layer';
                    c.style.position = 'absolute';
                    c.style.pointerEvents = 'none';
                    c.style.zIndex = '350';
                    c.style.imageRendering = 'auto';
                    this._canvas = c;
                }
                m.getPanes().overlayPane.appendChild(this._canvas);
                m.on('zoomstart', this._onZoomStart, this);
                m.on('moveend zoomend resize', this._scheduleRedraw, this);
                this._rebuildLut();
                this._scheduleRedraw();
            },
            onRemove: function (m) {
                if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
                if (this._canvas && this._canvas.parentNode) this._canvas.parentNode.removeChild(this._canvas);
                m.off('zoomstart', this._onZoomStart, this);
                m.off('moveend zoomend resize', this._scheduleRedraw, this);
            },
            _onZoomStart: function () {
                if (this._canvas) this._canvas.style.opacity = '0.25';
            },
            _scheduleRedraw: function () {
                if (!this._map || !this._canvas) return;
                if (this._raf) return;
                var self = this;
                this._raf = requestAnimationFrame(function () {
                    self._raf = 0;
                    self._redraw();
                });
            },
            setPoints: function (gcjPts) {
                this._points = gcjPts || [];
                if (this._map) this._scheduleRedraw();
            },
            setOptions: function (opts) {
                Object.assign(this._opts, opts || {});
                this._rebuildLut();
                this._brush = null;
                if (this._map) this._scheduleRedraw();
            },
            _rebuildLut: function () {
                var pal = activeHeatPalette(this._opts.palette);
                this._lut = buildColorLut(pal.stops);
                if (heatLegendEl) heatLegendEl.style.background = pal.css;
            },
            _ensureBrush: function (r, blur) {
                var total = Math.max(3, Math.round(r + blur));
                if (this._brush && this._brushR === total && this._brushCore === r) return;
                this._brushR = total;
                this._brushCore = r;
                var c = document.createElement('canvas');
                c.width = c.height = total * 2;
                var ctx = c.getContext('2d');
                var gr = ctx.createRadialGradient(total, total, Math.max(1, r * 0.15), total, total, total);
                gr.addColorStop(0, 'rgba(0,0,0,1)');
                gr.addColorStop(Math.min(0.85, r / total), 'rgba(0,0,0,0.45)');
                gr.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = gr;
                ctx.fillRect(0, 0, total * 2, total * 2);
                this._brush = c;
            },
            _redraw: function () {
                if (!this._map || !this._canvas) return;
                var size = this._map.getSize();
                if (size.x <= 0 || size.y <= 0) return;
                var sc = this._scale;
                var w = Math.max(1, Math.ceil(size.x / sc));
                var h = Math.max(1, Math.ceil(size.y / sc));
                var topLeft = this._map.containerPointToLayerPoint([0, 0]);
                L.DomUtil.setPosition(this._canvas, topLeft);
                this._canvas.style.width = size.x + 'px';
                this._canvas.style.height = size.y + 'px';
                if (this._canvas.width !== w || this._canvas.height !== h) {
                    this._canvas.width = w;
                    this._canvas.height = h;
                }
                var ctx = this._canvas.getContext('2d', { willReadFrequently: true });
                ctx.clearRect(0, 0, w, h);
                this._canvas.style.opacity = String(this._opts.opacity);
                if (!this._points.length) return;

                var z = this._map.getZoom();
                var zoomFactor = z >= 15 ? (1 + (z - 14) * 0.14) : (z <= 11 ? 0.82 : 1);
                var r = Math.max(2, Math.round((this._opts.radius * zoomFactor) / sc));
                var b = Math.max(2, Math.round((this._opts.blur * zoomFactor) / sc));
                this._ensureBrush(r, b);
                var total = this._brushR;

                var alphaPerPt = this._points.length > 300 ? 0.24 : (this._points.length > 80 ? 0.34 : 0.5);
                ctx.globalAlpha = alphaPerPt;
                for (var i = 0; i < this._points.length; i++) {
                    var ll = toMapCoord(this._points[i]);
                    var p = this._map.latLngToContainerPoint(ll);
                    var sx = p.x / sc, sy = p.y / sc;
                    if (sx < -total || sx > w + total || sy < -total || sy > h + total) continue;
                    ctx.drawImage(this._brush, Math.round(sx - total), Math.round(sy - total));
                }
                ctx.globalAlpha = 1;

                var img = ctx.getImageData(0, 0, w, h);
                var d = img.data;
                var lut = this._lut;
                for (var j = 0, len = d.length; j < len; j += 4) {
                    var a = d[j + 3];
                    if (a > 6) {
                        var k = a * 4;
                        d[j] = lut[k];
                        d[j + 1] = lut[k + 1];
                        d[j + 2] = lut[k + 2];
                        d[j + 3] = Math.min(235, Math.round(a * 1.15));
                    } else {
                        d[j + 3] = 0;
                    }
                }
                ctx.putImageData(img, 0, 0);
            }
        });

        var heatLayer = new SimpleHeatLayer();
        var heatOnMap = false;
        var vizState = {
            mode: clusterEnabled ? 'cluster' : 'plain',
            target: 'all',
            heatRadius: 26,
            heatBlur: 18,
            heatOpacity: 82,
            heatPalette: 'classic',
            labelsOn: true
        };
        vizOverlayState.mode = vizState.mode;
        vizOverlayState.target = vizState.target;

        function collectVizPoints(target) {
            var pts = [];
            var alive = builtinAliveKeys();
            ['school', 'hospital', 'scenic'].forEach(function (k) {
                if (target !== 'all' && target !== k) return;
                if (alive.indexOf(k) < 0 || !layerState[k].visible) return;
                (layerState[k].data || []).forEach(function (f) {
                    if (f && f.geometry && f.geometry.type === 'Point' && Array.isArray(f.geometry.coordinates)) {
                        pts.push(f.geometry.coordinates);
                    }
                });
            });
            if (target === 'all' || target === 'custom') {
                customFeatures.forEach(function (f) {
                    if (f && f.geometry && f.geometry.type === 'Point' && cfRowVisible(f) && Array.isArray(f.geometry.coordinates)) {
                        pts.push(f.geometry.coordinates);
                    }
                });
            }
            return pts;
        }

        function syncVizUi() {
            vizState.mode = vizOverlayState.mode;
            vizModeBtns.forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-viz-mode') === vizState.mode);
            });
            if (vizTargetSel) vizTargetSel.value = vizState.target;
            if (heatCfgBox) heatCfgBox.hidden = (vizState.mode !== 'heat');
            if (heatRadiusEl) heatRadiusEl.value = String(vizState.heatRadius);
            if (heatRadiusVal) heatRadiusVal.textContent = vizState.heatRadius + 'px';
            if (heatBlurEl) heatBlurEl.value = String(vizState.heatBlur);
            if (heatBlurVal) heatBlurVal.textContent = vizState.heatBlur + 'px';
            if (heatOpacityEl) heatOpacityEl.value = String(vizState.heatOpacity);
            if (heatOpacityVal) heatOpacityVal.textContent = vizState.heatOpacity + '%';
            if (heatPalSel) heatPalSel.value = vizState.heatPalette;
            if (labelsToggleBtn) {
                labelsToggleBtn.textContent = vizState.labelsOn ? '开启' : '关闭';
                labelsToggleBtn.classList.toggle('on', vizState.labelsOn);
                labelsToggleBtn.setAttribute('aria-pressed', vizState.labelsOn ? 'true' : 'false');
            }
            if (vizHintEl) {
                var pts = collectVizPoints(vizState.target);
                if (vizState.mode === 'heat') {
                    vizHintEl.textContent = '热力图已启用（' + pts.length + ' 个原始点）：颜色深浅仅表达空间相对集中度，不改变原始要素与统计数量。';
                } else if (vizState.mode === 'cluster') {
                    vizHintEl.textContent = '聚合点模式（' + pts.length + ' 个原始点）：气泡数字为合并点数，悬停可看分类构成，点击自动展开。';
                } else {
                    vizHintEl.textContent = '普通点模式（' + pts.length + ' 个原始点）：按设施分类样式逐点展示，点击查看详细信息。';
                }
            }
        }

        function applyVizMode(mode, target, silent) {
            if (mode) vizState.mode = mode;
            if (target) vizState.target = target;
            vizOverlayState.mode = vizState.mode;
            vizOverlayState.target = vizState.target;

            var chkCl = document.getElementById('chk-cluster');
            if (vizState.mode === 'cluster') {
                clusterEnabled = true;
                if (chkCl) chkCl.checked = true;
            } else if (vizState.mode === 'plain') {
                clusterEnabled = false;
                if (chkCl) chkCl.checked = false;
            }
            syncSetToggles();

            if (vizState.mode === 'heat') {
                if (!heatOnMap) { map.addLayer(heatLayer); heatOnMap = true; }
                heatLayer.setOptions({
                    radius: vizState.heatRadius,
                    blur: vizState.heatBlur,
                    opacity: vizState.heatOpacity / 100,
                    palette: vizState.heatPalette
                });
                heatLayer.setPoints(collectVizPoints(vizState.target));
            } else {
                if (heatOnMap) { map.removeLayer(heatLayer); heatOnMap = false; }
            }

            // 严格单态刷新（杜绝重复要素）
            ['school', 'hospital', 'scenic'].forEach(refreshLayer);
            if (typeof renderCustom === 'function') renderCustom();
            updateCounts();
            syncVizUi();
            if (!silent) {
                var mName = vizState.mode === 'heat' ? '热力图' : (vizState.mode === 'cluster' ? '聚合点' : '普通点');
                toast('专题可视化已切换为「' + mName + '」');
            }
        }

        vizModeBtns.forEach(function (b) {
            b.addEventListener('click', function () {
                applyVizMode(b.getAttribute('data-viz-mode'), vizState.target, false);
            });
        });
        vizTargetSel.addEventListener('change', function () {
            applyVizMode(vizState.mode, this.value || 'all', true);
        });
        function updateHeatParams() {
            vizState.heatRadius = Number(heatRadiusEl ? heatRadiusEl.value : 26) || 26;
            vizState.heatBlur = Number(heatBlurEl ? heatBlurEl.value : 18) || 18;
            vizState.heatOpacity = Number(heatOpacityEl ? heatOpacityEl.value : 82) || 82;
            vizState.heatPalette = (heatPalSel && heatPalSel.value) || 'classic';
            syncVizUi();
            if (vizState.mode === 'heat') {
                heatLayer.setOptions({
                    radius: vizState.heatRadius,
                    blur: vizState.heatBlur,
                    opacity: vizState.heatOpacity / 100,
                    palette: vizState.heatPalette
                });
            }
        }
        if (heatRadiusEl) heatRadiusEl.addEventListener('input', updateHeatParams);
        if (heatBlurEl) heatBlurEl.addEventListener('input', updateHeatParams);
        if (heatOpacityEl) heatOpacityEl.addEventListener('input', updateHeatParams);
        if (heatPalSel) heatPalSel.addEventListener('change', updateHeatParams);
        if (heatResetBtn) heatResetBtn.addEventListener('click', function () {
            vizState.heatRadius = 26; vizState.heatBlur = 18; vizState.heatOpacity = 82; vizState.heatPalette = 'classic';
            syncVizUi();
            if (vizState.mode === 'heat') {
                heatLayer.setOptions({
                    radius: vizState.heatRadius,
                    blur: vizState.heatBlur,
                    opacity: vizState.heatOpacity / 100,
                    palette: vizState.heatPalette
                });
            }
            toast('热力图参数已恢复默认');
        });
        if (labelsToggleBtn) labelsToggleBtn.addEventListener('click', function () {
            vizState.labelsOn = !vizState.labelsOn;
            document.body.classList.toggle('labels-off', !vizState.labelsOn);
            syncVizUi();
            toast(vizState.labelsOn ? '已开启地图标注显示' : '已关闭地图标注显示');
        });

        // ---- 2. 三维度统计图表（ECharts 优先 + 离线原生交互 SVG 兜底）+ 地图/属性表双向联动 ----
        var chartState = {
            sourceLabel: '全部可见公共设施',
            attrSource: 'public',
            baseUids: null,      // null 表示当前数据源全量可见；数组表示来自属性/位置/缓冲区查询的结果集
            distMap: null,       // 缓冲区距离映射（uid -> meters）
            dim: 'category',     // 'category' | 'adname' | 'dist'
            type: 'bar',         // 'bar' | 'pie'
            activeBucket: null,  // 当前图表选中的分类键
            buckets: [],         // [{ key, label, count, color, uids }]
            ecInst: null
        };

        var DIST_BINS = [
            { key: 'd0', label: '0–500 m', min: 0, max: 500, color: '#10b981' },
            { key: 'd1', label: '500 m–1 km', min: 500, max: 1000, color: '#3b82f6' },
            { key: 'd2', label: '1–2 km', min: 1000, max: 2000, color: '#f59e0b' },
            { key: 'd3', label: '> 2 km', min: 2000, max: Infinity, color: '#ef4444' }
        ];
        var REGION_COLORS = ['#2563eb', '#e11d48', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899'];

        function chartThemeColors() {
            var cls = document.body.classList;
            if (cls.contains('theme-night')) {
                return { text: '#e2e8f0', sub: '#94a3b8', split: 'rgba(148,163,184,0.18)', bg: '#0f1628', tipBg: '#1e293b', tipBorder: '#475569', font: 'inherit' };
            }
            if (cls.contains('theme-paper')) {
                return { text: '#2c241b', sub: '#6b5c49', split: 'rgba(125,106,79,0.2)', bg: '#fffdf8', tipBg: '#faf6ec', tipBorder: '#cbbba0', font: 'Georgia, "Noto Serif SC", serif' };
            }
            return { text: '#1e293b', sub: '#64748b', split: 'rgba(148,163,184,0.22)', bg: '#ffffff', tipBg: 'rgba(255,255,255,0.95)', tipBorder: 'rgba(148,163,184,0.35)', font: 'inherit' };
        }

        function resolveBaseRows() {
            if (!window.__attrTable || !window.__attrTable.getRowsForSource) return [];
            var allRows = window.__attrTable.getRowsForSource(chartState.attrSource || 'public');
            if (!chartState.baseUids) return allRows;
            var set = {};
            chartState.baseUids.forEach(function (u) { set[u] = true; });
            return allRows.filter(function (r) { return !!set[r.uid]; });
        }

        function computeBuckets() {
            var rows = resolveBaseRows();
            var hasDist = !!(chartState.distMap && Object.keys(chartState.distMap).length > 0);
            if (chartState.dim === 'dist' && !hasDist) chartState.dim = 'category';

            var mapObj = {};
            var order = [];

            if (chartState.dim === 'dist' && hasDist) {
                DIST_BINS.forEach(function (b) {
                    mapObj[b.key] = { key: b.key, label: b.label, count: 0, color: b.color, uids: [] };
                    order.push(b.key);
                });
                rows.forEach(function (r) {
                    var d = chartState.distMap[r.uid];
                    if (typeof d !== 'number' || !isFinite(d)) return;
                    for (var i = 0; i < DIST_BINS.length; i++) {
                        var bin = DIST_BINS[i];
                        if (d >= bin.min && (d <= bin.max || (i === DIST_BINS.length - 1))) {
                            mapObj[bin.key].count++;
                            mapObj[bin.key].uids.push(r.uid);
                            break;
                        }
                    }
                });
                chartState.buckets = order.map(function (k) { return mapObj[k]; }).filter(function (b) { return b.count > 0; });
            } else if (chartState.dim === 'adname') {
                rows.forEach(function (r) {
                    var k = (r.adname && r.adname !== '-') ? r.adname : '其他区域';
                    if (!mapObj[k]) {
                        mapObj[k] = { key: k, label: k, count: 0, color: REGION_COLORS[order.length % REGION_COLORS.length], uids: [] };
                        order.push(k);
                    }
                    mapObj[k].count++;
                    mapObj[k].uids.push(r.uid);
                });
                chartState.buckets = order.map(function (k) { return mapObj[k]; }).sort(function (a, b) { return b.count - a.count; });
            } else {
                rows.forEach(function (r) {
                    var k = r.category || '其他';
                    if (!mapObj[k]) {
                        mapObj[k] = { key: k, label: k, count: 0, color: r.color || '#6366f1', uids: [] };
                        order.push(k);
                    }
                    mapObj[k].count++;
                    mapObj[k].uids.push(r.uid);
                });
                chartState.buckets = order.map(function (k) { return mapObj[k]; }).sort(function (a, b) { return b.count - a.count; });
            }
            return { total: rows.length, hasDist: hasDist };
        }

        function updateChartControls(total, hasDist) {
            if (chartSourceEl) {
                chartSourceEl.textContent = '统计来源：' + chartState.sourceLabel + ' · 共 ' + total + ' 条';
            }
            chartDimBtns.forEach(function (b) {
                var d = b.getAttribute('data-chart-dim');
                if (d === 'dist') b.disabled = !hasDist;
                b.classList.toggle('active', d === chartState.dim);
            });
            chartTypeBtns.forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-chart-type') === chartState.type);
            });
            if (chartSelBar && chartSelText) {
                var activeObj = chartState.buckets.find(function (b) { return b.key === chartState.activeBucket; });
                if (activeObj) {
                    chartSelText.textContent = '已联选「' + activeObj.label + '」' + activeObj.count + ' 条';
                    chartSelBar.hidden = false;
                } else {
                    chartSelBar.hidden = true;
                }
            }
            if (chartSumEl) {
                if (!chartState.buckets.length) {
                    chartSumEl.innerHTML = '<div class="sp-hint">当前范围内暂无可统计的设施要素</div>';
                } else {
                    chartSumEl.innerHTML = chartState.buckets.map(function (b) {
                        var pct = total > 0 ? Math.round((b.count / total) * 1000) / 10 : 0;
                        var act = (chartState.activeBucket === b.key) ? ' active' : '';
                        return '<div class="sp-sum-row' + act + '" data-sum-key="' + esc(b.key) + '" title="点击联动地图与属性表">' +
                            '<span class="sp-sum-left"><span class="sp-sum-dot" style="background:' + esc(b.color) + '"></span>' +
                            '<span class="sp-sum-name">' + esc(b.label) + '</span></span>' +
                            '<span class="sp-sum-val">' + b.count + ' 条 (' + pct + '%)</span></div>';
                    }).join('');
                }
            }
        }

        function renderFallbackSvg(buckets, total, tc) {
            if (chartState.ecInst) { try { chartState.ecInst.dispose(); } catch (e) { } chartState.ecInst = null; }
            if (!buckets.length) {
                chartBox.innerHTML = '<div style="height:100%;display:flex;align-items:center;justify-content:center;font-size:12px;color:' + tc.sub + '">暂无统计数据</div>';
                return;
            }
            var W = Math.max(260, chartBox.clientWidth || 300), H = 212;
            var svg = '';
            if (chartState.type === 'bar') {
                var padL = 32, padR = 14, padT = 22, padB = 34;
                var plotW = W - padL - padR, plotH = H - padT - padB;
                var maxV = Math.max.apply(null, buckets.map(function (b) { return b.count; })) || 1;
                var step = plotW / buckets.length;
                var bw = Math.max(16, Math.min(36, step * 0.56));
                svg += '<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" stroke="' + tc.split + '" stroke-width="1"/>';
                buckets.forEach(function (b, idx) {
                    var bh = Math.max(3, Math.round((b.count / maxV) * plotH));
                    var x = Math.round(padL + idx * step + (step - bw) / 2);
                    var y = H - padB - bh;
                    var isAct = chartState.activeBucket === b.key;
                    var op = (chartState.activeBucket && !isAct) ? '0.36' : '0.92';
                    svg += '<g data-chart-bucket="' + esc(b.key) + '" style="cursor:pointer">' +
                        '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="4" fill="' + esc(b.color) + '" fill-opacity="' + op + '"' +
                        (isAct ? ' stroke="' + tc.text + '" stroke-width="1.8"' : '') + '><title>' + esc(b.label) + '：' + b.count + ' 条</title></rect>' +
                        '<text x="' + (x + bw / 2) + '" y="' + (y - 5) + '" text-anchor="middle" font-size="11" font-weight="600" fill="' + tc.text + '">' + b.count + '</text>' +
                        '<text x="' + (x + bw / 2) + '" y="' + (H - padB + 15) + '" text-anchor="middle" font-size="10.5" fill="' + tc.sub + '">' + esc(b.label.slice(0, 5)) + '</text>' +
                        '</g>';
                });
            } else {
                var cx = Math.round(W / 2), cy = Math.round(H / 2), rOut = 74, rIn = 34;
                var ang = -Math.PI / 2;
                buckets.forEach(function (b) {
                    var slice = (b.count / (total || 1)) * Math.PI * 2;
                    var end = ang + slice;
                    var isAct = chartState.activeBucket === b.key;
                    var op = (chartState.activeBucket && !isAct) ? '0.38' : '0.94';
                    var r = isAct ? rOut + 5 : rOut;
                    if (buckets.length === 1) {
                        svg += '<circle data-chart-bucket="' + esc(b.key) + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + esc(b.color) + '" fill-opacity="' + op + '" style="cursor:pointer"><title>' + esc(b.label) + '：' + b.count + '</title></circle>';
                    } else {
                        var x1 = cx + r * Math.cos(ang), y1 = cy + r * Math.sin(ang);
                        var x2 = cx + r * Math.cos(end), y2 = cy + r * Math.sin(end);
                        var x3 = cx + rIn * Math.cos(end), y3 = cy + rIn * Math.sin(end);
                        var x4 = cx + rIn * Math.cos(ang), y4 = cy + rIn * Math.sin(ang);
                        var large = slice > Math.PI ? 1 : 0;
                        var d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) +
                            ' A' + r + ',' + r + ' 0 ' + large + ',1 ' + x2.toFixed(1) + ',' + y2.toFixed(1) +
                            ' L' + x3.toFixed(1) + ',' + y3.toFixed(1) +
                            ' A' + rIn + ',' + rIn + ' 0 ' + large + ',0 ' + x4.toFixed(1) + ',' + y4.toFixed(1) + ' Z';
                        svg += '<path data-chart-bucket="' + esc(b.key) + '" d="' + d + '" fill="' + esc(b.color) + '" fill-opacity="' + op + '" stroke="' + tc.bg + '" stroke-width="1.5" style="cursor:pointer"><title>' + esc(b.label) + '：' + b.count + '</title></path>';
                    }
                    ang = end;
                });
                svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + rIn + '" fill="' + tc.bg + '" pointer-events="none"/>';
                svg += '<text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" font-size="13" font-weight="700" fill="' + tc.text + '">' + total + '</text>';
            }
            chartBox.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%" style="display:block;font-family:' + tc.font + '">' + svg + '</svg>';
        }

        function renderChart() {
            var info = computeBuckets();
            updateChartControls(info.total, info.hasDist);
            var tc = chartThemeColors();
            var buckets = chartState.buckets;

            // 面板不可见时不初始化 0 宽 ECharts，避免尺寸畸变
            if (chartBox.offsetWidth < 40) return;

            if (window.echarts && buckets.length) {
                if (!chartState.ecInst) {
                    chartBox.innerHTML = '';
                    chartState.ecInst = window.echarts.init(chartBox, null, { renderer: 'canvas' });
                    chartState.ecInst.on('click', function (params) {
                        var b = chartState.buckets[params.dataIndex];
                        if (b) toggleChartBucket(b.key);
                    });
                }
                var option;
                if (chartState.type === 'bar') {
                    option = {
                        animationDuration: 220,
                        textStyle: { fontFamily: tc.font, color: tc.text },
                        tooltip: {
                            trigger: 'axis', axisPointer: { type: 'shadow' },
                            backgroundColor: tc.tipBg, borderColor: tc.tipBorder, textStyle: { color: tc.text, fontSize: 11 }
                        },
                        grid: { left: 34, right: 12, top: 22, bottom: 28 },
                        xAxis: {
                            type: 'category',
                            data: buckets.map(function (b) { return b.label; }),
                            axisLabel: { color: tc.sub, fontSize: 11, interval: 0 },
                            axisLine: { lineStyle: { color: tc.split } }
                        },
                        yAxis: {
                            type: 'value', minInterval: 1,
                            axisLabel: { color: tc.sub, fontSize: 10 },
                            splitLine: { lineStyle: { color: tc.split } }
                        },
                        series: [{
                            type: 'bar', barMaxWidth: 34,
                            label: { show: true, position: 'top', color: tc.text, fontSize: 11, fontWeight: 600 },
                            data: buckets.map(function (b) {
                                var isAct = chartState.activeBucket === b.key;
                                return {
                                    value: b.count,
                                    itemStyle: {
                                        color: b.color,
                                        borderRadius: [4, 4, 0, 0],
                                        opacity: (chartState.activeBucket && !isAct) ? 0.35 : 0.94,
                                        borderColor: isAct ? tc.text : 'transparent',
                                        borderWidth: isAct ? 1.8 : 0
                                    }
                                };
                            })
                        }]
                    };
                } else {
                    option = {
                        animationDuration: 220,
                        textStyle: { fontFamily: tc.font, color: tc.text },
                        tooltip: {
                            trigger: 'item', formatter: '{b}：{c} 条 ({d}%)',
                            backgroundColor: tc.tipBg, borderColor: tc.tipBorder, textStyle: { color: tc.text, fontSize: 11 }
                        },
                        series: [{
                            type: 'pie', radius: ['34%', '58%'], center: ['50%', '52%'],
                            avoidLabelOverlap: true,
                            label: { color: tc.text, fontSize: 10, formatter: '{b}\n{d}%' },
                            labelLine: { length: 8, length2: 6 },
                            data: buckets.map(function (b) {
                                var isAct = chartState.activeBucket === b.key;
                                return {
                                    name: b.label,
                                    value: b.count,
                                    selected: isAct,
                                    itemStyle: {
                                        color: b.color,
                                        opacity: (chartState.activeBucket && !isAct) ? 0.38 : 0.95
                                    }
                                };
                            })
                        }]
                    };
                }
                chartState.ecInst.setOption(option, true);
                chartState.ecInst.resize();
            } else {
                renderFallbackSvg(buckets, info.total, tc);
            }
        }

        function toggleChartBucket(bucketKey) {
            if (!window.__attrTable || !window.__attrTable.applyChartFilter) return;
            if (chartState.activeBucket === bucketKey) {
                clearChartSelection(false);
                return;
            }
            var target = chartState.buckets.find(function (b) { return b.key === bucketKey; });
            if (!target) return;
            chartState.activeBucket = bucketKey;
            window.__attrTable.applyChartFilter(target.uids.slice(), true);
            renderChart();
            toast('图表联动已选中「' + target.label + '」' + target.uids.length + ' 条（仅限当前查询范围内）');
        }

        function clearChartSelection(silent) {
            if (!chartState.activeBucket) return;
            chartState.activeBucket = null;
            if (window.__attrTable && window.__attrTable.applyChartFilter) {
                if (chartState.baseUids) {
                    window.__attrTable.applyChartFilter(chartState.baseUids.slice(), true);
                } else {
                    window.__attrTable.applyChartFilter([], false);
                }
            }
            renderChart();
            if (!silent) toast('已清除图表筛选，恢复原查询结果');
        }

        function exportChartPng() {
            var tc = chartThemeColors();
            var safePrefix = String(chartState.sourceLabel || '统计图').replace(/[\\/:*?"<>|\s·]+/g, '_').slice(0, 28);
            var fname = safePrefix + '_' + chartState.dim + '_' + chartState.type + '.png';
            if (chartState.ecInst) {
                var url = chartState.ecInst.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: tc.bg });
                var a = document.createElement('a');
                a.href = url; a.download = fname;
                document.body.appendChild(a); a.click(); a.remove();
                toast('已导出高清 PNG 统计图');
                return true;
            }
            var svgEl = chartBox.querySelector('svg');
            if (!svgEl) { toast('当前暂无可导出的图表', true); return false; }
            var xml = new XMLSerializer().serializeToString(svgEl);
            var img = new Image();
            img.onload = function () {
                var c = document.createElement('canvas');
                c.width = 640; c.height = 424;
                var ctx = c.getContext('2d');
                ctx.fillStyle = tc.bg;
                ctx.fillRect(0, 0, c.width, c.height);
                ctx.drawImage(img, 0, 0, c.width, c.height);
                var a = document.createElement('a');
                a.href = c.toDataURL('image/png'); a.download = fname;
                document.body.appendChild(a); a.click(); a.remove();
                toast('已导出高清 PNG 统计图');
            };
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
            return true;
        }

        chartDimBtns.forEach(function (b) {
            b.addEventListener('click', function () {
                if (b.disabled) return;
                chartState.dim = b.getAttribute('data-chart-dim') || 'category';
                if (chartState.activeBucket) clearChartSelection(true);
                renderChart();
            });
        });
        chartTypeBtns.forEach(function (b) {
            b.addEventListener('click', function () {
                chartState.type = b.getAttribute('data-chart-type') || 'bar';
                renderChart();
            });
        });
        chartBox.addEventListener('click', function (e) {
            var node = e.target && e.target.closest ? e.target.closest('[data-chart-bucket]') : null;
            if (node) toggleChartBucket(node.getAttribute('data-chart-bucket'));
        });
        if (chartSumEl) chartSumEl.addEventListener('click', function (e) {
            var row = e.target && e.target.closest ? e.target.closest('[data-sum-key]') : null;
            if (row) toggleChartBucket(row.getAttribute('data-sum-key'));
        });
        if (chartClearBtn) chartClearBtn.addEventListener('click', function () { clearChartSelection(false); });
        if (chartZoomBtn) chartZoomBtn.addEventListener('click', function () {
            if (window.__attrTable && window.__attrTable.zoomToSelected) window.__attrTable.zoomToSelected();
        });
        if (chartExportBtn) chartExportBtn.addEventListener('click', function () {
            if (window.__attrTable && window.__attrTable.openExportPop) window.__attrTable.openExportPop();
        });
        if (chartPngBtn) chartPngBtn.addEventListener('click', exportChartPng);

        window.__vizChart = {
            setVizMode: function (mode, target) { applyVizMode(mode, target || vizState.target, true); },
            setHeatParams: function (opts) {
                if (!opts) return;
                if (opts.radius != null) vizState.heatRadius = Number(opts.radius);
                if (opts.blur != null) vizState.heatBlur = Number(opts.blur);
                if (opts.opacity != null) vizState.heatOpacity = Number(opts.opacity);
                if (opts.palette) vizState.heatPalette = opts.palette;
                syncVizUi();
                if (vizState.mode === 'heat') {
                    heatLayer.setOptions({ radius: vizState.heatRadius, blur: vizState.heatBlur, opacity: vizState.heatOpacity / 100, palette: vizState.heatPalette });
                }
            },
            setLabels: function (on) {
                vizState.labelsOn = !!on;
                document.body.classList.toggle('labels-off', !vizState.labelsOn);
                syncVizUi();
            },
            syncVizUi: syncVizUi,
            syncCrs: function () {
                if (vizState.mode === 'heat') heatLayer.setPoints(collectVizPoints(vizState.target));
            },
            syncTheme: function () {
                if (vizState.mode === 'heat') {
                    heatLayer.setOptions({ palette: vizState.heatPalette });
                }
                renderChart();
            },
            onDataChange: function () {
                if (vizState.mode === 'heat') heatLayer.setPoints(collectVizPoints(vizState.target));
                syncVizUi();
                renderChart();
            },
            onQueryChanged: function (label, uids, sourceKey, distMap) {
                chartState.sourceLabel = label || '查询结果';
                chartState.attrSource = sourceKey || 'public';
                chartState.baseUids = Array.isArray(uids) ? uids.slice() : null;
                chartState.distMap = distMap || null;
                chartState.activeBucket = null;
                renderChart();
            },
            onQueryCleared: function () {
                chartState.sourceLabel = '全部可见公共设施';
                chartState.attrSource = 'public';
                chartState.baseUids = null;
                chartState.distMap = null;
                chartState.activeBucket = null;
                renderChart();
            },
            onTabShown: function () { renderChart(); },
            setChartDim: function (dim) {
                chartState.dim = dim || 'category';
                if (chartState.activeBucket) clearChartSelection(true);
                renderChart();
            },
            setChartType: function (type) {
                chartState.type = type === 'pie' ? 'pie' : 'bar';
                renderChart();
            },
            selectBucket: function (key) { toggleChartBucket(key); },
            clearChartSel: function () { clearChartSelection(true); },
            getState: function () {
                return {
                    vizMode: vizState.mode,
                    vizTarget: vizState.target,
                    heatOnMap: heatOnMap,
                    heatPoints: heatLayer._points.length,
                    heatRadius: vizState.heatRadius,
                    heatBlur: vizState.heatBlur,
                    heatPalette: vizState.heatPalette,
                    labelsOn: vizState.labelsOn,
                    chartEngine: chartState.ecInst ? 'echarts' : 'svg',
                    chartDim: chartState.dim,
                    chartType: chartState.type,
                    sourceLabel: chartState.sourceLabel,
                    activeBucket: chartState.activeBucket,
                    buckets: chartState.buckets.map(function (b) { return { key: b.key, label: b.label, count: b.count }; }),
                    total: chartState.buckets.reduce(function (s, b) { return s + b.count; }, 0)
                };
            }
        };
        syncVizUi();
    })();

    // ---------------- 13.14 v139：第 18 节按区域汇总设施要素（空间连接 + 零值保留 + 分级设色 + 排序表 + Popup迷你柱状图） ----------------
    (function initZoneSummarize() {
        var openCfgBtn = document.getElementById('zone-open-cfg');
        var exportCsvBtn = document.getElementById('zone-export-csv');
        var clearResBtn = document.getElementById('zone-clear-res');
        var summaryBar = document.getElementById('zone-summary-bar');
        var rampBar = document.getElementById('zone-ramp-bar');
        var rampGrad = document.getElementById('zone-ramp-grad');
        var rampMaxEl = document.getElementById('zone-ramp-max');
        var overlapWarn = document.getElementById('zone-overlap-warn');
        var theadEl = document.getElementById('zone-thead');
        var tbodyEl = document.getElementById('zone-tbody');
        var emptyEl = document.getElementById('zone-empty');

        var modalBg = document.getElementById('zone-modal-backdrop');
        var modalCloseBtn = document.getElementById('zone-modal-close');
        var modalCancelBtn = document.getElementById('zone-modal-cancel');
        var modalRunBtn = document.getElementById('zone-modal-run');
        var importPolyBtn = document.getElementById('zone-import-poly');
        var ptListEl = document.getElementById('zone-pt-list');
        var polySelEl = document.getElementById('zone-poly-sel');
        var fieldSelEl = document.getElementById('zone-field-sel');
        if (!openCfgBtn || !modalBg || !ptListEl || !polySelEl || !fieldSelEl) return;

        // 独立临时区域汇总图层（绝不写入 localStorage / customFeatures / 常规导出）
        var zoneLayer = L.layerGroup().addTo(map);

        // 内置 6 个互不重叠的常德示范片区（GCJ-02，含 1 个特意留空的零值测试区，开箱即可完整验收；导入外部区县 GeoJSON 后优先可选）
        var BUILTIN_ZONES = [
            {
                id: 'cd_z1', type: 'Feature',
                properties: { name: '武陵主城东区', code: '430702-E', type: '主城片区' },
                geometry: { type: 'Polygon', coordinates: [[[111.690, 29.020], [111.730, 29.020], [111.730, 29.055], [111.690, 29.055], [111.690, 29.020]]] }
            },
            {
                id: 'cd_z2', type: 'Feature',
                properties: { name: '武陵主城西区', code: '430702-W', type: '主城片区' },
                geometry: { type: 'Polygon', coordinates: [[[111.640, 29.020], [111.690, 29.020], [111.690, 29.055], [111.640, 29.055], [111.640, 29.020]]] }
            },
            {
                id: 'cd_z3', type: 'Feature',
                properties: { name: '武陵北部新区', code: '430702-N', type: '城市新区' },
                geometry: { type: 'Polygon', coordinates: [[[111.640, 29.055], [111.715, 29.055], [111.715, 29.095], [111.640, 29.095], [111.640, 29.055]]] }
            },
            {
                id: 'cd_z4', type: 'Feature',
                properties: { name: '柳叶湖度假区', code: '430702-L', type: '文旅片区' },
                geometry: { type: 'Polygon', coordinates: [[[111.715, 29.055], [111.770, 29.055], [111.770, 29.098], [111.715, 29.098], [111.715, 29.055]]] }
            },
            {
                id: 'cd_z5', type: 'Feature',
                properties: { name: '鼎城桥南片区', code: '430703-S', type: '江南城区' },
                geometry: { type: 'Polygon', coordinates: [[[111.640, 28.980], [111.715, 28.980], [111.715, 29.020], [111.640, 29.020], [111.640, 28.980]]] }
            },
            {
                id: 'cd_z6', type: 'Feature',
                properties: { name: '西郊生态零值区', code: '430702-Z0', type: '零值测试区' },
                geometry: { type: 'Polygon', coordinates: [[[111.555, 29.025], [111.600, 29.025], [111.600, 29.060], [111.555, 29.060], [111.555, 29.025]]] }
            }
        ];

        // ---- 精准点面空间关系引擎（支持 Polygon 含孔洞 & MultiPolygon，区分严格内部=2 / 边界=1 / 外部=0） ----
        function segDistSq(px, py, ax, ay, bx, by) {
            var dx = bx - ax, dy = by - ay;
            var len2 = dx * dx + dy * dy;
            if (len2 <= 1e-18) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
            var t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
            var rx = px - (ax + t * dx), ry = py - (ay + t * dy);
            return rx * rx + ry * ry;
        }
        function pointInRingStatus(pt, ring) {
            if (!ring || ring.length < 3) return 0;
            var x = pt[0], y = pt[1];
            // 边界容差 ~1.5 米（约 1.5e-5 度）
            var tolSq = 1.5e-5 * 1.5e-5;
            var inside = false;
            for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                var xi = ring[i][0], yi = ring[i][1];
                var xj = ring[j][0], yj = ring[j][1];
                if (segDistSq(x, y, xi, yi, xj, yj) <= tolSq) return 1;
                var hit = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-18) + xi);
                if (hit) inside = !inside;
            }
            return inside ? 2 : 0;
        }
        function pointInPolygonRings(pt, rings) {
            if (!rings || !rings.length) return 0;
            var outer = pointInRingStatus(pt, rings[0]);
            if (outer === 0) return 0;
            for (var h = 1; h < rings.length; h++) {
                var holeSt = pointInRingStatus(pt, rings[h]);
                if (holeSt === 2) return 0; // 严格落在孔洞内部 → 属于区域外
                if (holeSt === 1) return 1; // 落在孔洞边界 → 边界
            }
            return outer;
        }
        function pointInGeometry(pt, geom) {
            if (!pt || !geom || !geom.coordinates) return 0;
            if (geom.type === 'Polygon') return pointInPolygonRings(pt, geom.coordinates);
            if (geom.type === 'MultiPolygon') {
                var best = 0;
                for (var i = 0; i < geom.coordinates.length; i++) {
                    var st = pointInPolygonRings(pt, geom.coordinates[i]);
                    if (st > best) best = st;
                    if (best === 2) return 2;
                }
                return best;
            }
            return 0;
        }
        function geomRingsList(geom) {
            if (!geom || !geom.coordinates) return [];
            if (geom.type === 'Polygon') return [geom.coordinates];
            if (geom.type === 'MultiPolygon') return geom.coordinates;
            return [];
        }
        function geomBboxCenter(geom) {
            var polys = geomRingsList(geom);
            if (!polys.length || !polys[0].length) return null;
            var ring = polys[0][0];
            var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            ring.forEach(function (c) {
                if (c[0] < minX) minX = c[0];
                if (c[0] > maxX) maxX = c[0];
                if (c[1] < minY) minY = c[1];
                if (c[1] > maxY) maxY = c[1];
            });
            return [(minX + maxX) / 2, (minY + maxY) / 2];
        }

        // ---- 动态扫描原始点图层与区域面图层（严格排除线/面/聚合/热力/临时分析图层） ----
        var EXTRA_COL_COLORS = ['#6366f1', '#0ea5e9', '#f59e0b', '#ec4899', '#14b8a6', '#8b5cf6'];
        function getPointLayerOptions() {
            var opts = [];
            var alive = builtinAliveKeys();
            ['school', 'hospital', 'scenic'].forEach(function (k) {
                if (alive.indexOf(k) < 0) return;
                var feats = (layerState[k].data || []).filter(function (f) { return f && f.geometry && f.geometry.type === 'Point'; });
                opts.push({
                    id: 'builtin:' + k,
                    label: (LAYER_CONFIG[k] ? LAYER_CONFIG[k].name : k),
                    color: (LAYER_CONFIG[k] ? LAYER_CONFIG[k].color : '#3b82f6'),
                    features: feats
                });
            });
            // 动态读取用户导入/自建的点图层（按文件来源分组）
            var bySrc = {}, srcOrder = [];
            customFeatures.forEach(function (f) {
                if (!f || !f.geometry || f.geometry.type !== 'Point') return;
                var s = cfSource(f);
                if (!bySrc[s]) { bySrc[s] = []; srcOrder.push(s); }
                bySrc[s].push(f);
            });
            srcOrder.forEach(function (s, idx) {
                opts.push({
                    id: 'cf_src:' + s,
                    label: s.replace(/\.(geojson|json)$/i, ''),
                    color: EXTRA_COL_COLORS[idx % EXTRA_COL_COLORS.length],
                    features: bySrc[s]
                });
            });
            return opts;
        }
        // ---- v140：任意地区动态空间网格生成器（围绕所选点范围自动生成互不重叠的 3x3 / 2x2 多边形分区） ----
        function buildAutoGridPolygons(chosenPts, rowsN, colsN) {
            var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, cnt = 0;
            (chosenPts || []).forEach(function (col) {
                (col.features || []).forEach(function (f) {
                    var c = f && f.geometry && f.geometry.coordinates;
                    if (!Array.isArray(c) || c.length < 2 || !isFinite(c[0]) || !isFinite(c[1])) return;
                    if (c[0] < minX) minX = c[0];
                    if (c[0] > maxX) maxX = c[0];
                    if (c[1] < minY) minY = c[1];
                    if (c[1] > maxY) maxY = c[1];
                    cnt++;
                });
            });
            if (!cnt) return [];
            var spanX = Math.max(0.024, maxX - minX);
            var spanY = Math.max(0.020, maxY - minY);
            var padX = spanX * 0.14, padY = spanY * 0.14;
            var x0 = minX - padX, x1 = maxX + padX;
            var y0 = minY - padY, y1 = maxY + padY;
            var dx = (x1 - x0) / colsN, dy = (y1 - y0) / rowsN;
            var labels3 = [['西北区', '北区', '东北区'], ['西区', '中心区', '东区'], ['西南区', '南区', '东南区']];
            var labels2 = [['西北片区', '东北片区'], ['西南片区', '东南片区']];
            var out = [];
            for (var r = 0; r < rowsN; r++) {
                // r=0 为最北行，r=rowsN-1 为最南行
                var topY = y1 - r * dy;
                var botY = y1 - (r + 1) * dy;
                for (var cIdx = 0; cIdx < colsN; cIdx++) {
                    var leftX = x0 + cIdx * dx;
                    var rightX = x0 + (cIdx + 1) * dx;
                    var nm = (rowsN === 3 && colsN === 3) ? labels3[r][cIdx]
                        : ((rowsN === 2 && colsN === 2) ? labels2[r][cIdx] : ('网格 R' + (r + 1) + 'C' + (cIdx + 1)));
                    out.push({
                        id: 'grid_' + rowsN + 'x' + colsN + '_' + r + '_' + cIdx,
                        type: 'Feature',
                        properties: { name: nm, grid_row: r + 1, grid_col: cIdx + 1 },
                        geometry: {
                            type: 'Polygon',
                            coordinates: [[[leftX, botY], [rightX, botY], [rightX, topY], [leftX, topY], [leftX, botY]]]
                        }
                    });
                }
            }
            return out;
        }
        function pointsMostlyInChangde(chosenPts) {
            var total = 0, insideCd = 0;
            (chosenPts || []).forEach(function (col) {
                (col.features || []).forEach(function (f) {
                    var c = f && f.geometry && f.geometry.coordinates;
                    if (!Array.isArray(c) || c.length < 2) return;
                    total++;
                    if (c[0] >= 111.45 && c[0] <= 111.95 && c[1] >= 28.85 && c[1] <= 29.25) insideCd++;
                });
            });
            return total > 0 && (insideCd / total) >= 0.4;
        }
        // v145：内置常德市真实行政区划边界（武陵区 430702、鼎城区 430703 及常德全域 9 区县）
        // 线上/本地服务器优先异步拉取高精度 data/admin_changde.geojson，离线 file:// 兜底提供武陵区/鼎城区轮廓
        var ADMIN_FALLBACK_CORE = [
            {
                id: 'admin_430702',
                type: 'Feature',
                properties: { adcode: '430702', name: '武陵区', level: 'district' },
                geometry: { type: 'Polygon', coordinates: [[[111.558, 29.024], [111.615, 29.002], [111.682, 29.018], [111.735, 28.998], [111.792, 29.048], [111.785, 29.118], [111.695, 29.135], [111.612, 29.105], [111.558, 29.024]]] }
            },
            {
                id: 'admin_430703',
                type: 'Feature',
                properties: { adcode: '430703', name: '鼎城区', level: 'district' },
                geometry: { type: 'Polygon', coordinates: [[[111.495, 28.865], [111.745, 28.842], [111.905, 28.958], [111.835, 29.055], [111.735, 28.998], [111.682, 29.018], [111.615, 29.002], [111.558, 29.024], [111.495, 28.865]]] }
            }
        ];
        var adminAllFeatures = ADMIN_FALLBACK_CORE.slice();
        var adminCoreFeatures = ADMIN_FALLBACK_CORE.slice();
        (function loadAdminChangde() {
            if (typeof fetch !== 'function') return;
            fetch('data/admin_changde.geojson')
                .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
                .then(function (fc) {
                    var feats = (fc && Array.isArray(fc.features)) ? fc.features.filter(function (f) {
                        return f && f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon');
                    }) : [];
                    if (!feats.length) return;
                    adminAllFeatures = feats;
                    var core = feats.filter(function (f) {
                        var nm = (f.properties && f.properties.name) || '';
                        var code = String((f.properties && f.properties.adcode) || '');
                        return code === '430702' || code === '430703' || nm.indexOf('武陵') >= 0 || nm.indexOf('鼎城') >= 0;
                    });
                    if (core.length) adminCoreFeatures = core;
                    try { if (typeof syncSelectors === 'function') syncSelectors(); } catch (e) { }
                    try { if (window.__layoutStudio && window.__layoutStudio.refreshPolygonSources) window.__layoutStudio.refreshPolygonSources(); } catch (e) { }
                })
                .catch(function () { /* 离线双击时静默保留兜底轮廓 */ });
        })();

        function getPolygonLayerOptions(chosenPts) {
            var opts = [];
            var bySrc = {}, srcOrder = [];
            customFeatures.forEach(function (f) {
                if (!f || !f.geometry || (f.geometry.type !== 'Polygon' && f.geometry.type !== 'MultiPolygon')) return;
                var s = cfSource(f);
                if (!bySrc[s]) { bySrc[s] = []; srcOrder.push(s); }
                bySrc[s].push(f);
            });
            srcOrder.forEach(function (s) {
                opts.push({
                    id: 'cf_poly:' + s,
                    label: s + '（' + bySrc[s].length + ' 个区域 · 导入面）',
                    shortName: s.replace(/\.(geojson|json)$/i, ''),
                    features: bySrc[s]
                });
            });
            opts.push({
                id: 'builtin:admin_core',
                label: '常德中心城区行政边界（武陵区 · 鼎城区）',
                shortName: '武陵区·鼎城区',
                features: adminCoreFeatures
            });
            if (adminAllFeatures.length > adminCoreFeatures.length) {
                opts.push({
                    id: 'builtin:admin_all',
                    label: '常德市全域行政区划（' + adminAllFeatures.length + ' 个区县 · 真实边界）',
                    shortName: '常德市行政区划',
                    features: adminAllFeatures
                });
            }
            opts.push({
                id: 'auto:grid_3x3',
                label: '自动空间网格 3×3（9 格 · 适用任意地区）',
                shortName: '空间网格3x3',
                isAutoGrid: true, gridRows: 3, gridCols: 3,
                features: chosenPts ? buildAutoGridPolygons(chosenPts, 3, 3) : [{ properties: { name: '中心区' } }]
            });
            opts.push({
                id: 'auto:grid_2x2',
                label: '自动空间网格 2×2（4 格 · 适用任意地区）',
                shortName: '空间网格2x2',
                isAutoGrid: true, gridRows: 2, gridCols: 2,
                features: chosenPts ? buildAutoGridPolygons(chosenPts, 2, 2) : [{ properties: { name: '西北片区' } }]
            });
            opts.push({
                id: 'builtin:cd_zones',
                label: '常德功能片区示范（' + BUILTIN_ZONES.length + ' 个几何片区）',
                shortName: '常德示范区划',
                features: BUILTIN_ZONES
            });
            return opts;
        }

        var zs = {
            selectedPtIds: [],
            selectedPolyId: '',
            selectedField: 'name',
            result: null,
            sortCol: 'total',
            sortDir: 'desc',
            activeZoneId: null,
            layerById: {}
        };

        function getVisiblePointIds(ptOpts) {
            var visIds = [];
            ptOpts.forEach(function (o) {
                if (o.id.indexOf('builtin:') === 0) {
                    var k = o.id.slice(8);
                    if (layerState[k] && layerState[k].visible && o.features.length) visIds.push(o.id);
                } else if (o.id.indexOf('cf_src:') === 0) {
                    if (o.features.some(cfRowVisible)) visIds.push(o.id);
                }
            });
            return visIds;
        }
        function pickSmartPolyId(polyOpts, chosenPts) {
            // 优先用户导入的真实面图层；否则按当前选中点地理范围自动匹配（外地数据默认自动 3x3 网格，常德默认常德示范区划）
            var imported = polyOpts.find(function (o) { return o.id.indexOf('cf_poly:') === 0; });
            if (imported) return imported.id;
            if (!pointsMostlyInChangde(chosenPts)) return 'auto:grid_3x3';
            return 'builtin:cd_zones';
        }

        function populateFieldSelect(polyOpt) {
            var fields = [];
            var seen = {};
            if (polyOpt && polyOpt.features) {
                polyOpt.features.forEach(function (f) {
                    var p = f && f.properties ? f.properties : {};
                    Object.keys(p).forEach(function (k) {
                        if (!seen[k] && typeof p[k] !== 'object') { seen[k] = true; fields.push(k); }
                    });
                });
            }
            if (!fields.length) fields = ['name'];
            var def = fields.indexOf('name') >= 0 ? 'name' : (fields.indexOf('NAME') >= 0 ? 'NAME' : (fields.indexOf('名称') >= 0 ? '名称' : fields[0]));
            if (fields.indexOf(zs.selectedField) < 0) zs.selectedField = def;
            fieldSelEl.innerHTML = fields.map(function (k) {
                return '<option value="' + esc(k) + '"' + (k === zs.selectedField ? ' selected' : '') + '>' + esc(k) + '</option>';
            }).join('');
        }

        function renderModalOptions(autoSyncVisible) {
            var ptOpts = getPointLayerOptions();
            var validIds = ptOpts.map(function (o) { return o.id; });
            if (autoSyncVisible) {
                var visIds = getVisiblePointIds(ptOpts);
                if (visIds.length) zs.selectedPtIds = visIds;
            }
            zs.selectedPtIds = zs.selectedPtIds.filter(function (id) { return validIds.indexOf(id) >= 0; });
            if (!zs.selectedPtIds.length && ptOpts.length) {
                zs.selectedPtIds = ptOpts.slice(0, 3).map(function (o) { return o.id; });
            }
            ptListEl.innerHTML = ptOpts.map(function (o) {
                var chk = zs.selectedPtIds.indexOf(o.id) >= 0;
                return '<label class="zone-pt-card' + (chk ? ' checked' : '') + '" data-zpt="' + esc(o.id) + '">' +
                    '<input type="checkbox" value="' + esc(o.id) + '"' + (chk ? ' checked' : '') + '>' +
                    '<span class="sp-sum-dot" style="background:' + esc(o.color) + '"></span>' +
                    '<span class="zone-pt-meta"><span class="zone-pt-name" title="' + esc(o.label) + '">' + esc(o.label) + '</span>' +
                    '<span class="zone-pt-cnt">' + o.features.length + ' 条</span></span></label>';
            }).join('');

            var chosenPts = ptOpts.filter(function (o) { return zs.selectedPtIds.indexOf(o.id) >= 0; });
            var polyOpts = getPolygonLayerOptions(chosenPts);
            var smartId = pickSmartPolyId(polyOpts, chosenPts);
            if (autoSyncVisible || !polyOpts.some(function (o) { return o.id === zs.selectedPolyId; })) {
                zs.selectedPolyId = smartId;
            } else if (zs.selectedPolyId === 'builtin:cd_zones' && !pointsMostlyInChangde(chosenPts)) {
                zs.selectedPolyId = smartId;
            }
            polySelEl.innerHTML = polyOpts.map(function (o) {
                return '<option value="' + esc(o.id) + '"' + (o.id === zs.selectedPolyId ? ' selected' : '') + '>' + esc(o.label) + '</option>';
            }).join('');
            var curPoly = polyOpts.find(function (o) { return o.id === zs.selectedPolyId; });
            populateFieldSelect(curPoly);
        }

        function openModal() {
            renderModalOptions(true);
            modalBg.hidden = false;
        }
        function closeModal() {
            modalBg.hidden = true;
        }

        // ---- 挑战 1 + v141 美学升级：6 套材质包专属 5 档清透分级设色（0 值淡底虚线不糊底图，纸笺用国画青绿山水） ----
        function choroplethRamp() {
            var cls = document.body.classList;
            if (cls.contains('theme-paper')) {
                return {
                    zeroFill: '#f5f0e6', zeroStroke: '#9aa8a1', stroke: '#2c6b64', selStroke: '#143d39',
                    stops: ['#cde2d6', '#8ab8a8', '#3d8b7d', '#1f5f5b'],
                    badge: '#1f5f5b'
                };
            }
            // 默认纯白之境：清透中性灰阶 → 深炭墨，高级不压底图
            return {
                zeroFill: '#fafafa', zeroStroke: '#d4d4d4', stroke: '#171717', selStroke: '#0a0a0a',
                stops: ['#e5e5e5', '#a3a3a3', '#525252', '#171717'],
                badge: '#171717'
            };
        }
        function syncZoneRampUi(maxTotal) {
            if (!rampBar || !rampGrad) return;
            if (!zs.result) { rampBar.hidden = true; return; }
            var r = choroplethRamp();
            rampGrad.style.background = 'linear-gradient(90deg, ' + r.zeroFill + ' 0%, ' + r.stops.join(', ') + ')';
            if (rampMaxEl) rampMaxEl.textContent = (maxTotal || 0) + ' 个';
            rampBar.hidden = false;
        }
        // v144：Fisher-Jenks 自然断点（4 级）+ 少数唯一值分位数平滑兜底，避免极端高值挤压其余区域色阶
        function computeNaturalBreaks4(values) {
            var pos = (values || []).filter(function (v) { return typeof v === 'number' && isFinite(v) && v > 0; }).sort(function (a, b) { return a - b; });
            if (!pos.length) return [1, 2, 3];
            var uniq = [];
            for (var i = 0; i < pos.length; i++) {
                if (i === 0 || pos[i] !== pos[i - 1]) uniq.push(pos[i]);
            }
            var k = Math.min(4, uniq.length);
            if (k <= 1) return [pos[0], pos[0], pos[0]];
            if (pos.length <= k) {
                var b0 = uniq[0], b1 = uniq[Math.min(1, uniq.length - 1)], b2 = uniq[Math.min(2, uniq.length - 1)];
                return [b0, b1, b2];
            }
            var n = pos.length;
            var mat1 = [], mat2 = [];
            for (var r = 0; r <= n; r++) {
                mat1.push(new Array(k + 1).fill(0));
                mat2.push(new Array(k + 1).fill(Infinity));
            }
            for (var c = 1; c <= k; c++) { mat1[1][c] = 1; mat2[1][c] = 0; }
            for (var l = 2; l <= n; l++) {
                var s1 = 0, s2 = 0, w = 0;
                for (var m = 1; m <= l; m++) {
                    var i3 = l - m + 1;
                    var val = pos[i3 - 1];
                    w++; s1 += val; s2 += val * val;
                    var v = s2 - (s1 * s1) / w;
                    var i4 = i3 - 1;
                    if (i4 !== 0) {
                        for (var j = 2; j <= k; j++) {
                            if (mat2[l][j] >= (v + mat2[i4][j - 1])) {
                                mat1[l][j] = i3;
                                mat2[l][j] = v + mat2[i4][j - 1];
                            }
                        }
                    }
                }
                mat1[l][1] = 1;
                mat2[l][1] = s2 - (s1 * s1) / w;
            }
            var kclass = new Array(k + 1).fill(0);
            kclass[k] = pos[n - 1];
            var countNum = k, kIdx = n;
            while (countNum >= 2) {
                var id = mat1[kIdx][countNum] - 2;
                kclass[countNum - 1] = pos[Math.max(0, id)];
                kIdx = mat1[kIdx][countNum] - 1;
                countNum--;
            }
            var brks = [kclass[1], kclass[Math.min(2, k)], kclass[Math.min(3, k)]];
            return brks;
        }
        function classifyByBreaks(total, breaks) {
            if (total <= 0) return -1;
            if (!breaks || breaks.length < 3) return 0;
            return total <= breaks[0] ? 0 : (total <= breaks[1] ? 1 : (total <= breaks[2] ? 2 : 3));
        }
        function choroplethStyle(total, maxTotal, isSelected, breaks) {
            var r = choroplethRamp();
            if (total <= 0) {
                return {
                    color: isSelected ? r.selStroke : r.zeroStroke,
                    weight: isSelected ? 2.8 : 1.3,
                    dashArray: isSelected ? null : '4 4',
                    opacity: isSelected ? 0.95 : 0.72,
                    fillColor: r.zeroFill,
                    fillOpacity: isSelected ? 0.24 : 0.10
                };
            }
            var idx = (breaks && breaks.length >= 3)
                ? classifyByBreaks(total, breaks)
                : (function () {
                    var ratio = maxTotal > 0 ? Math.min(1, total / maxTotal) : 0;
                    return ratio <= 0.25 ? 0 : (ratio <= 0.55 ? 1 : (ratio <= 0.82 ? 2 : 3));
                })();
            var baseOp = 0.22 + idx * 0.095;
            return {
                color: isSelected ? r.selStroke : r.stroke,
                weight: isSelected ? 3.2 : 1.6,
                dashArray: null,
                opacity: isSelected ? 1 : 0.82,
                fillColor: r.stops[idx],
                fillOpacity: isSelected ? Math.min(0.64, baseOp + 0.14) : baseOp
            };
        }

        // ---- 挑战 3：区域 Popup 迷你柱状图 HTML ----
        function buildZonePopupHtml(row, cols) {
            var maxC = 1;
            cols.forEach(function (c) { if ((row.counts[c.id] || 0) > maxC) maxC = row.counts[c.id]; });
            var bars = cols.map(function (c) {
                var v = row.counts[c.id] || 0;
                var pct = row.total > 0 ? Math.round((v / maxC) * 100) : 0;
                return '<div class="zone-pop-row">' +
                    '<span class="zone-pop-name" title="' + esc(c.label) + '">' + esc(c.label) + '</span>' +
                    '<div class="zone-pop-track"><div class="zone-pop-fill" style="width:' + pct + '%;background:' + esc(c.color) + '"></div></div>' +
                    '<span class="zone-pop-val">' + v + '</span></div>';
            }).join('');
            return '<div class="zone-pop">' +
                '<div class="zone-pop-head"><strong>' + esc(row.name) + '</strong><span class="zone-pop-total">共 ' + row.total + ' 个设施</span></div>' +
                '<div class="zone-pop-bars">' + bars + '</div>' +
                '<button type="button" class="zone-pop-act" data-zone-select="' + esc(row.zoneId) + '">按位置选择该区设施（核查属性表）</button>' +
                '</div>';
        }

        function purgeZoneLabelDom() {
            Array.prototype.forEach.call(document.querySelectorAll('.leaflet-tooltip.zone-label'), function (n) {
                if (n.parentNode) n.parentNode.removeChild(n);
            });
        }
        function renderZoneMapLayers() {
            purgeZoneLabelDom();
            zoneLayer.clearLayers();
            zs.layerById = {};
            var res = zs.result;
            if (!res || !res.rows.length) return;
            var maxTotal = 0;
            res.rows.forEach(function (r) { if (r.total > maxTotal) maxTotal = r.total; });
            res.breaks = computeNaturalBreaks4(res.rows.map(function (r) { return r.total; }));
            syncZoneRampUi(maxTotal);

            res.rows.forEach(function (row) {
                var polys = geomRingsList(row.feat.geometry);
                if (!polys.length) return;
                var latlngs = polys.map(function (rings) {
                    return rings.map(function (rg) { return rg.map(toMapCoord); });
                });
                var isSel = (zs.activeZoneId === row.zoneId);
                var poly = L.polygon(latlngs.length === 1 ? latlngs[0] : latlngs, choroplethStyle(row.total, maxTotal, isSel, res.breaks));
                poly.bindPopup(function () { return buildZonePopupHtml(row, res.cols); }, { maxWidth: 260 });
                poly.on('click', function (e) {
                    if (APP_MODE === 'spatial' && window.__spatial && window.__spatial.onFeatureClick) {
                        if (window.__spatial.onFeatureClick(row.feat, row.name)) {
                            if (e.originalEvent) L.DomEvent.stop(e.originalEvent);
                            poly.closePopup();
                            return;
                        }
                    }
                    zs.activeZoneId = row.zoneId;
                    refreshZoneStyles();
                    renderZoneTable();
                });
                poly.addTo(zoneLayer);
                zs.layerById[row.zoneId] = poly;

                // 区域中心标注（名称 + 总数徽标）
                var centerGcj = geomBboxCenter(row.feat.geometry);
                if (centerGcj) {
                    var cntCls = row.total === 0 ? 'zone-label-cnt zero' : 'zone-label-cnt';
                    L.tooltip({
                        permanent: true, direction: 'center', className: 'zone-label', opacity: 1
                    }).setContent(esc(row.name) + '<span class="' + cntCls + '">' + row.total + '</span>')
                      .setLatLng(toMapCoord(centerGcj))
                      .addTo(zoneLayer);
                }
            });
        }

        function refreshZoneStyles() {
            var res = zs.result;
            if (!res) { syncZoneRampUi(0); return; }
            var maxTotal = 0;
            res.rows.forEach(function (r) { if (r.total > maxTotal) maxTotal = r.total; });
            syncZoneRampUi(maxTotal);
            res.rows.forEach(function (row) {
                var lyr = zs.layerById[row.zoneId];
                if (lyr && lyr.setStyle) lyr.setStyle(choroplethStyle(row.total, maxTotal, zs.activeZoneId === row.zoneId));
            });
            syncZoneRampUi(maxTotal);
        }

        function renderZoneTable() {
            var res = zs.result;
            if (!res) {
                theadEl.innerHTML = '';
                tbodyEl.innerHTML = '';
                if (emptyEl) emptyEl.hidden = false;
                if (summaryBar) summaryBar.textContent = '尚未执行区域汇总 · 点击上方「参数设置」开始';
                if (overlapWarn) overlapWarn.hidden = true;
                if (exportCsvBtn) exportCsvBtn.disabled = true;
                if (clearResBtn) clearResBtn.disabled = true;
                return;
            }
            if (emptyEl) emptyEl.hidden = true;
            if (exportCsvBtn) exportCsvBtn.disabled = false;
            if (clearResBtn) clearResBtn.disabled = false;
            if (summaryBar) {
                summaryBar.textContent = res.rows.length + ' 个区域 · 区域内 ' + res.totalIn + ' 个 · 区域外 ' + res.totalOut + ' 个';
            }
            if (overlapWarn) {
                if (res.overlapPts > 0) {
                    overlapWarn.textContent = '提示：检测到 ' + res.overlapPts + ' 个设施点落在重叠区域内，已按靠前区域唯一计入，建议检查区域面边界。';
                    overlapWarn.hidden = false;
                } else {
                    overlapWarn.hidden = true;
                }
            }

            var sorted = res.rows.slice().sort(function (a, b) {
                var dir = zs.sortDir === 'asc' ? 1 : -1;
                if (zs.sortCol === 'name') return String(a.name).localeCompare(String(b.name), 'zh-CN') * dir;
                if (zs.sortCol === 'total') return ((a.total - b.total) || String(a.name).localeCompare(String(b.name), 'zh-CN')) * dir;
                var va = a.counts[zs.sortCol] || 0, vb = b.counts[zs.sortCol] || 0;
                return ((va - vb) || (a.total - b.total)) * dir;
            });

            var headCells = [{ key: 'name', label: '区域' }]
                .concat(res.cols.map(function (c) { return { key: c.id, label: c.label }; }))
                .concat([{ key: 'total', label: '总数' }]);
            theadEl.innerHTML = '<tr>' + headCells.map(function (h) {
                var ind = zs.sortCol === h.key ? (zs.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
                return '<th data-zsort="' + esc(h.key) + '" title="点击按「' + esc(h.label) + '」排序">' + esc(h.label) + ind + '</th>';
            }).join('') + '</tr>';

            tbodyEl.innerHTML = sorted.map(function (r) {
                var cls = (zs.activeZoneId === r.zoneId ? 'sel' : '') + (r.total === 0 ? ' zone-zero-row' : '');
                var tds = '<td title="' + esc(r.name) + '">' + esc(r.name) + '</td>' +
                    res.cols.map(function (c) { return '<td>' + (r.counts[c.id] || 0) + '</td>'; }).join('') +
                    '<td class="zone-total-cell">' + r.total + '</td>';
                return '<tr data-zid="' + esc(r.zoneId) + '"' + (cls ? ' class="' + cls.trim() + '"' : '') + '>' + tds + '</tr>';
            }).join('');
        }

        function runSummarize(opts) {
            opts = opts || {};
            var ptOpts = getPointLayerOptions();
            var ptIds = Array.isArray(opts.ptIds) && opts.ptIds.length ? opts.ptIds : zs.selectedPtIds;
            var chosenPts = ptOpts.filter(function (o) { return ptIds.indexOf(o.id) >= 0; });
            if (!chosenPts.length) { toast('请至少选择一个点要素图层', true); return null; }

            var polyOpts = getPolygonLayerOptions(chosenPts);
            var polyId = opts.polyId || zs.selectedPolyId || pickSmartPolyId(polyOpts, chosenPts);
            var field = opts.field || zs.selectedField || 'name';
            var chosenPoly = polyOpts.find(function (o) { return o.id === polyId; });
            if (!chosenPoly || !chosenPoly.features.length) { toast('未找到有效的区域面图层', true); return null; }

            zs.selectedPtIds = chosenPts.map(function (o) { return o.id; });
            zs.selectedPolyId = chosenPoly.id;
            zs.selectedField = field;

            // 1. 先读取全部区域并初始化所有列为 0（保证零值区域 100% 保留）
            var rows = chosenPoly.features.map(function (f, idx) {
                var p = f.properties || {};
                var nm = p[field] != null && String(p[field]).trim() !== '' ? String(p[field]).trim() : ('区域 ' + (idx + 1));
                var counts = {};
                chosenPts.forEach(function (c) { counts[c.id] = 0; });
                return {
                    zoneId: String(f.id || ('z_' + idx)),
                    name: nm,
                    feat: f,
                    counts: counts,
                    total: 0
                };
            });

            // 2. 遍历原始点图层执行精确点面空间连接（不受聚合/热力/缩放影响）
            var totalIn = 0, totalOut = 0, totalPts = 0, overlapPts = 0;
            chosenPts.forEach(function (col) {
                col.features.forEach(function (ptFeat) {
                    var coord = ptFeat && ptFeat.geometry && ptFeat.geometry.coordinates;
                    if (!Array.isArray(coord) || coord.length < 2) return;
                    totalPts++;
                    var insideIdx = [];
                    var boundaryIdx = [];
                    for (var i = 0; i < rows.length; i++) {
                        var st = pointInGeometry(coord, rows[i].feat.geometry);
                        if (st === 2) insideIdx.push(i);
                        else if (st === 1) boundaryIdx.push(i);
                    }
                    var hitIdx = -1;
                    if (insideIdx.length > 0) {
                        hitIdx = insideIdx[0];
                        if (insideIdx.length > 1) overlapPts++;
                    } else if (boundaryIdx.length > 0) {
                        hitIdx = boundaryIdx[0];
                    }
                    if (hitIdx >= 0) {
                        rows[hitIdx].counts[col.id]++;
                        rows[hitIdx].total++;
                        totalIn++;
                    } else {
                        totalOut++;
                    }
                });
            });

            zs.result = {
                cols: chosenPts.map(function (c) { return { id: c.id, label: c.label, color: c.color }; }),
                rows: rows,
                totalIn: totalIn,
                totalOut: totalOut,
                totalPts: totalPts,
                overlapPts: overlapPts,
                polyLabel: chosenPoly.label,
                shortName: chosenPoly.shortName || '区域汇总',
                field: field
            };
            zs.activeZoneId = null;
            renderZoneMapLayers();
            renderZoneTable();
            closeModal();
            if (window.__spatial && window.__spatial.open) window.__spatial.open('zone');
            // v140：自动聚焦到刚生成的汇总区域范围（导入长沙等外地数据时立刻展示当地分级设色图）
            try {
                var allBounds = L.latLngBounds([]);
                Object.keys(zs.layerById).forEach(function (zid) {
                    if (zs.layerById[zid] && zs.layerById[zid].getBounds) allBounds.extend(zs.layerById[zid].getBounds());
                });
                if (allBounds.isValid()) map.fitBounds(allBounds, { padding: [55, 55], maxZoom: 14, animate: false });
            } catch (e) { }
            if (!opts.silent) {
                toast('区域汇总完成：' + rows.length + ' 个区域共计入 ' + totalIn + ' 个设施（区域外 ' + totalOut + ' 个）');
            }
            return zs.result;
        }

        function focusZone(zoneId) {
            if (!zs.result) return false;
            var row = zs.result.rows.find(function (r) { return r.zoneId === zoneId; });
            var lyr = zs.layerById[zoneId];
            if (!row || !lyr) return false;
            zs.activeZoneId = zoneId;
            refreshZoneStyles();
            renderZoneTable();
            try {
                map.fitBounds(lyr.getBounds(), { padding: [50, 50], maxZoom: 15, animate: false });
                lyr.openPopup();
            } catch (e) { }
            return true;
        }

        function clearResult(silent) {
            purgeZoneLabelDom();
            zoneLayer.clearLayers();
            zs.layerById = {};
            zs.result = null;
            zs.activeZoneId = null;
            syncZoneRampUi(0);
            renderZoneTable();
            try { map.closePopup(); } catch (e) { }
            if (!silent) toast('已清除区域汇总临时结果与标注（业务数据不受影响）');
        }

        function exportZoneCsv() {
            var res = zs.result;
            if (!res) return false;
            var header = ['区域'].concat(res.cols.map(function (c) { return c.label; })).concat(['设施总数']);
            var lines = [header.join(',')];
            res.rows.forEach(function (r) {
                var vals = ['"' + String(r.name).replace(/"/g, '""') + '"']
                    .concat(res.cols.map(function (c) { return String(r.counts[c.id] || 0); }))
                    .concat([String(r.total)]);
                lines.push(vals.join(','));
            });
            var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            var safeNm = String(res.shortName || '区域汇总').replace(/[\\/:*?"<>|]+/g, '_');
            a.download = safeNm + '_设施汇总_' + res.rows.length + '区.csv';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
            toast('已导出区域汇总表 CSV');
            return true;
        }

        // ---- 事件绑定 ----
        openCfgBtn.addEventListener('click', openModal);
        if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeModal);
        if (modalCancelBtn) modalCancelBtn.addEventListener('click', closeModal);
        modalBg.addEventListener('click', function (e) { if (e.target === modalBg) closeModal(); });
        ptListEl.addEventListener('change', function (e) {
            var cb = e.target;
            if (!cb || cb.type !== 'checkbox') return;
            var card = cb.closest('.zone-pt-card');
            if (card) card.classList.toggle('checked', cb.checked);
            zs.selectedPtIds = Array.prototype.slice.call(ptListEl.querySelectorAll('input[type="checkbox"]:checked')).map(function (el) { return el.value; });
            renderModalOptions(false);
        });
        if (importPolyBtn) importPolyBtn.addEventListener('click', function () {
            var fileInp = document.getElementById('mark-file');
            if (fileInp) fileInp.click();
            else toast('请通过左侧图层管理「导入」按钮导入区域面 GeoJSON', true);
        });
        polySelEl.addEventListener('change', function () {
            zs.selectedPolyId = this.value;
            var polyOpt = getPolygonLayerOptions().find(function (o) { return o.id === zs.selectedPolyId; });
            populateFieldSelect(polyOpt);
        });
        fieldSelEl.addEventListener('change', function () { zs.selectedField = this.value; });
        if (modalRunBtn) modalRunBtn.addEventListener('click', function () { runSummarize({}); });
        if (exportCsvBtn) exportCsvBtn.addEventListener('click', exportZoneCsv);
        if (clearResBtn) clearResBtn.addEventListener('click', function () { clearResult(false); });

        if (theadEl) theadEl.addEventListener('click', function (e) {
            var th = e.target && e.target.closest ? e.target.closest('[data-zsort]') : null;
            if (!th) return;
            var k = th.getAttribute('data-zsort');
            if (zs.sortCol === k) zs.sortDir = (zs.sortDir === 'desc' ? 'asc' : 'desc');
            else { zs.sortCol = k; zs.sortDir = (k === 'name' ? 'asc' : 'desc'); }
            renderZoneTable();
        });
        if (tbodyEl) tbodyEl.addEventListener('click', function (e) {
            var tr = e.target && e.target.closest ? e.target.closest('tr[data-zid]') : null;
            if (tr) focusZone(tr.getAttribute('data-zid'));
        });
        // Popup 内点击「按位置选择该区设施」→ 一键联动第 16 节面选择 + 属性表交叉核查
        document.addEventListener('click', function (e) {
            var btn = e.target && e.target.closest ? e.target.closest('[data-zone-select]') : null;
            if (!btn || !zs.result) return;
            var zid = btn.getAttribute('data-zone-select');
            var row = zs.result.rows.find(function (r) { return r.zoneId === zid; });
            if (row && window.__spatial && window.__spatial.selectByGeometry) {
                window.__spatial.selectByGeometry(row.feat.geometry, 'public', row.name, true);
            }
        });

        window.__zoneSum = {
            openModal: openModal,
            closeModal: closeModal,
            runSummarize: runSummarize,
            focusZone: focusZone,
            clearResult: clearResult,
            exportZoneCsv: exportZoneCsv,
            pointInGeometry: pointInGeometry,
            getPointLayerOptions: getPointLayerOptions,
            getPolygonLayerOptions: getPolygonLayerOptions,
            syncCrs: function () { if (zs.result) renderZoneMapLayers(); },
            syncTheme: function () { if (zs.result) refreshZoneStyles(); },
            onDataChange: function () {
                if (!modalBg.hidden) renderModalOptions(true);
            },
            getState: function () {
                return {
                    hasResult: !!zs.result,
                    zoneLayerCount: zoneLayer.getLayers().length,
                    activeZoneId: zs.activeZoneId,
                    sortCol: zs.sortCol,
                    sortDir: zs.sortDir,
                    result: zs.result ? {
                        cols: zs.result.cols,
                        rows: zs.result.rows.map(function (r) { return { zoneId: r.zoneId, name: r.name, counts: r.counts, total: r.total }; }),
                        totalIn: zs.result.totalIn,
                        totalOut: zs.result.totalOut,
                        totalPts: zs.result.totalPts,
                        overlapPts: zs.result.overlapPts
                    } : null
                };
            }
        };
    })();

    // ---------------- 13.15 v142：第 19 节独立地图布局与 A4 专题地图出图工作台（含全部 7 项自主优化挑战） ----------------
    (function initLayoutStudio() {
        var studio = document.getElementById('layout-studio');
        var btnOpen = document.getElementById('btn-layout-open');
        var btnQuickPreview = document.getElementById('btn-layout-preview');
        var btnBack = document.getElementById('ly-back');
        var orientBtns = studio ? Array.prototype.slice.call(studio.querySelectorAll('[data-ly-orient]')) : [];
        var templateSel = document.getElementById('ly-template-sel');
        var insertBtns = studio ? Array.prototype.slice.call(studio.querySelectorAll('[data-ly-insert]')) : [];
        var snapBtn = document.getElementById('ly-snap-btn');
        var zoomOutBtn = document.getElementById('ly-zoom-out');
        var zoomInBtn = document.getElementById('ly-zoom-in');
        var zoomValEl = document.getElementById('ly-zoom-val');
        var previewBtn = document.getElementById('ly-preview-btn');
        var exitPreviewBtn = document.getElementById('ly-exit-preview');
        var exportImgBtn = document.getElementById('ly-export-img-btn');
        var printBtn = document.getElementById('ly-print-btn');
        var imgModalBg = document.getElementById('ly-img-modal-bg');
        var imgCloseBtn = document.getElementById('ly-img-close');
        var imgScopeSel = document.getElementById('ly-img-scope');
        var imgElWrap = document.getElementById('ly-img-el-wrap');
        var imgElList = document.getElementById('ly-img-el-list');
        var imgDpiSel = document.getElementById('ly-img-dpi');
        var imgFmtSel = document.getElementById('ly-img-fmt');
        var imgNameInp = document.getElementById('ly-img-name');
        var imgTransChk = document.getElementById('ly-img-trans');
        var imgTransWrap = document.getElementById('ly-img-trans-wrap');
        var imgMetaEl = document.getElementById('ly-img-meta');
        var imgCopyBtn = document.getElementById('ly-img-copy');
        var imgDownloadBtn = document.getElementById('ly-img-download');

        var mapModeEditBtn = document.getElementById('ly-mapmode-edit');
        var mapModePanBtn = document.getElementById('ly-mapmode-pan');
        var scalePresetSel = document.getElementById('ly-scale-preset');
        var fitExtentBtn = document.getElementById('ly-fit-extent');
        var extentModeSel = document.getElementById('ly-extent-mode');
        var rectOpsBox = document.getElementById('ly-rect-ops');
        var drawRectBtn = document.getElementById('ly-draw-rect');
        var polyOpsBox = document.getElementById('ly-poly-ops');
        var polySrcSel = document.getElementById('ly-poly-src');
        var polyFeatSel = document.getElementById('ly-poly-feat');
        var clipModeSel = document.getElementById('ly-clip-mode');
        var basemapSel = document.getElementById('ly-basemap-sel');
        var thematicSel = document.getElementById('ly-thematic-mode');
        var layerChecksEl = document.getElementById('ly-layer-checks');
        var marginRange = document.getElementById('ly-margin-range');
        var marginValEl = document.getElementById('ly-margin-val');

        var stageEl = document.getElementById('ly-stage');
        var paperWrap = document.getElementById('ly-paper-wrap');
        var paperEl = document.getElementById('ly-paper');
        var guideV = document.getElementById('ly-guide-v');
        var guideH = document.getElementById('ly-guide-h');
        var rootEl = document.getElementById('ly-elements-root');
        var elListEl = document.getElementById('ly-el-list');
        var propPanelEl = document.getElementById('ly-prop-panel');
        if (!studio || !paperEl || !rootEl) return;

        var MM_TO_PX = 96 / 25.4; // 标准 96dpi：1 mm ≈ 3.77952756 px
        var lyMap = null;
        var lyTile = null;
        var lyDataGroup = null;
        var lyRectLayer = null;
        var lyClipSvg = null;
        var lyHeatCanvas = null;
        var rectDrawing = false;
        var rectStartLL = null;
        var seqId = 1;

        var ly = {
            open: false,
            orient: 'landscape', // 'landscape' (297x210) | 'portrait' (210x297)
            marginMm: 8,
            zoom: 0.85,
            snap: true,
            preview: false,
            template: 'clean',
            mapMode: 'edit',     // 'edit' | 'pan'
            extentMode: 'current', // 'current' | 'rect' | 'polygon'
            customRect: null,    // Leaflet LatLngBounds
            polySrcId: '',
            polyFeatIdx: 0,
            polySelectedIndices: [0], // v145：支持多区域联合勾选裁剪
            clipMode: 'full',    // 'full' | 'mask' | 'clip'
            basemapIdx: 0,
            thematicMode: 'plain', // 'plain' | 'cluster' | 'heat' | 'zone'
            layerIds: {},        // layerKey -> boolean
            elements: [],        // [{ id, type, label, x, y, w, h, z, visible, locked, ... }]
            selectedId: null,
            lastScaleDenom: 25000
        };

        function paperSizeMm() {
            return ly.orient === 'portrait' ? { w: 210, h: 297 } : { w: 297, h: 210 };
        }
        function lyGcjMode() {
            if (ly.basemapIdx < 0) return true;
            var t = TILE_CHAIN[ly.basemapIdx];
            return t ? !!t.gcj : true;
        }
        function lyToCoord(c) {
            var ll = [c[1], c[0]];
            return lyGcjMode() ? ll : gcj2wgs(ll);
        }
        function todayStr() {
            var d = new Date();
            return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        }

        // ---- 1. 动态探测可出图图层与面图层（延续 v140 去硬编码泛化原则） ----
        function availableDataLayers() {
            var list = [];
            var alive = builtinAliveKeys();
            ['school', 'hospital', 'scenic', 'road'].forEach(function (k) {
                if (alive.indexOf(k) < 0) return;
                var feats = layerState[k].data || [];
                if (!feats.length) return;
                list.push({
                    id: 'builtin:' + k,
                    label: (LAYER_CONFIG[k] ? LAYER_CONFIG[k].name : k),
                    geomType: k === 'road' ? 'line' : 'point',
                    color: LAYER_CONFIG[k] ? LAYER_CONFIG[k].color : '#3b82f6',
                    defaultOn: !!layerState[k].visible,
                    features: feats
                });
            });
            var bySrc = {}, srcOrder = [];
            customFeatures.forEach(function (f) {
                if (!f || !f.geometry) return;
                var s = cfSource(f);
                if (!bySrc[s]) { bySrc[s] = []; srcOrder.push(s); }
                bySrc[s].push(f);
            });
            var extraColors = ['#6366f1', '#0ea5e9', '#f59e0b', '#ec4899', '#14b8a6'];
            srcOrder.forEach(function (s, idx) {
                var fs = bySrc[s];
                var firstType = fs[0] && fs[0].geometry ? fs[0].geometry.type : 'Point';
                var gt = (firstType === 'Polygon' || firstType === 'MultiPolygon') ? 'poly' : (firstType === 'LineString' ? 'line' : 'point');
                list.push({
                    id: 'cf_src:' + s,
                    label: s.replace(/\.(geojson|json)$/i, ''),
                    geomType: gt,
                    color: extraColors[idx % extraColors.length],
                    defaultOn: fs.some(cfRowVisible),
                    features: fs
                });
            });
            return list;
        }
        var importedAdminSources = []; // v145：出图面板直接导入的外部行政区划/面边界（完整保留 MultiPolygon）
        function availablePolygonSources() {
            var out = [];
            importedAdminSources.forEach(function (o) {
                if (o && o.features && o.features.length) out.push(o);
            });
            if (window.__zoneSum && window.__zoneSum.getPolygonLayerOptions) {
                var zOpts = window.__zoneSum.getPolygonLayerOptions();
                zOpts.forEach(function (o) {
                    if (!o.isAutoGrid && o.features && o.features.length) {
                        out.push({ id: o.id, label: o.label, features: o.features });
                    }
                });
            }
            return out;
        }
        function activeClipFeatures() {
            if (ly.extentMode !== 'polygon') return [];
            var srcs = availablePolygonSources();
            var src = srcs.find(function (s) { return s.id === ly.polySrcId; }) || srcs[0];
            if (!src || !src.features.length) return [];
            var idxs = Array.isArray(ly.polySelectedIndices) && ly.polySelectedIndices.length
                ? ly.polySelectedIndices
                : [ly.polyFeatIdx || 0];
            var out = [];
            idxs.forEach(function (i) {
                if (i >= 0 && i < src.features.length) out.push(src.features[i]);
            });
            if (!out.length) out.push(src.features[0]);
            return out;
        }
        function activeClipFeature() {
            var list = activeClipFeatures();
            return list.length ? list[0] : null;
        }
        function inferDefaultTitle() {
            var clips = activeClipFeatures();
            if (clips.length) {
                var nms = clips.map(function (f) { return (f.properties && (f.properties.name || f.properties.NAME)) || ''; }).filter(Boolean);
                if (nms.length === 1) return nms[0] + '公共服务设施分布图';
                if (nms.length === 2) return nms[0] + '与' + nms[1] + '公共服务设施分布图';
                if (nms.length > 2) return nms[0] + '等' + nms.length + '区公共服务设施分布图';
            }
            var layers = availableDataLayers().filter(function (l) { return ly.layerIds[l.id]; });
            if (layers.length === 1 && layers[0].id.indexOf('cf_src:') === 0) {
                return layers[0].label + '专题分布图';
            }
            if (ly.thematicMode === 'zone') return '区域公共服务设施数量汇总专题图';
            if (ly.thematicMode === 'heat') return '城市公共服务设施热力分布图';
            if (ly.thematicMode === 'cluster') return '城市公共服务设施点聚合分布图';
            return '城市公共服务设施分布图';
        }

        // ---- 2. 模板与默认元素生成（挑战 7：简洁现代 / 学术标准，均基于 mm 坐标） ----
        function buildTemplateElements(tpl) {
            var ps = paperSizeMm();
            var m = ly.marginMm;
            var innerW = ps.w - m * 2;
            var innerH = ps.h - m * 2;
            var isPort = (ly.orient === 'portrait');
            var titleStr = inferDefaultTitle();
            var srcStr = '数据来源：高德开放平台 POI / 用户导入 GeoJSON · 底图：' + (ly.basemapIdx >= 0 && TILE_CHAIN[ly.basemapIdx] ? TILE_CHAIN[ly.basemapIdx].name : '无底图');
            var authorStr = '制图：佘磊   日期：' + todayStr();

            if (tpl === 'academic') {
                // 学术标准模板：双线外图框 + 顶居中宋体大标题 + 上部主地图框 + 右下双列图例 + 左下比例尺 + 右上罗盘指北针 + 底部来源与制图人
                return [
                    { id: 'el_border', type: 'border', label: '外图框', x: m, y: m, w: innerW, h: innerH, z: 1, visible: true, locked: false, borderStyle: 'double', borderWidth: 3, borderColor: '#1e293b' },
                    { id: 'el_title', type: 'title', label: '地图标题', x: m + 4, y: m + 3, w: innerW - 8, h: 13, z: 30, visible: true, locked: false, text: titleStr, fontSize: 18, color: '#0f172a', bold: true, align: 'center', fontFamily: 'Georgia, "Noto Serif SC", serif', bg: 'transparent' },
                    { id: 'el_map', type: 'map', label: '主地图框', x: m + 4, y: m + 18, w: innerW - 8, h: innerH - 34, z: 10, visible: true, locked: false, borderColor: '#334155', borderWidth: 1 },
                    { id: 'el_north', type: 'north', label: '指北针', x: ps.w - m - 22, y: m + 22, w: 15, h: 18, z: 40, visible: true, locked: false, northStyle: 'compass', color: '#0f172a' },
                    { id: 'el_legend', type: 'legend', label: '图例', x: ps.w - m - (isPort ? 58 : 66), y: ps.h - m - (isPort ? 56 : 50), w: (isPort ? 52 : 60), h: (isPort ? 38 : 32), z: 42, visible: true, locked: false, legLayout: 'cols-2', title: '图 例', hiddenItems: {} },
                    { id: 'el_scale', type: 'scalebar', label: '比例尺', x: m + 8, y: ps.h - m - 32, w: 48, h: 14, z: 41, visible: true, locked: false },
                    { id: 'el_source', type: 'source', label: '数据来源', x: m + 4, y: ps.h - m - 13, w: Math.round(innerW * 0.62), h: 9, z: 35, visible: true, locked: false, text: srcStr, fontSize: 9.5, color: '#475569', bold: false, align: 'left', fontFamily: 'inherit', bg: 'transparent' },
                    { id: 'el_text', type: 'text', label: '制图信息', x: m + Math.round(innerW * 0.64), y: ps.h - m - 13, w: innerW - Math.round(innerW * 0.64) - 4, h: 9, z: 36, visible: true, locked: false, text: authorStr, fontSize: 9.5, color: '#334155', bold: false, align: 'right', fontFamily: 'inherit', bg: 'transparent' }
                ];
            }
            // 默认简洁现代模板：单线框 + 左上清雅标题 + 大地图框 + 左下比例尺 + 右下横向/单列图例 + 右上尖箭指北针
            return [
                { id: 'el_border', type: 'border', label: '外图框', x: m, y: m, w: innerW, h: innerH, z: 1, visible: true, locked: false, borderStyle: 'solid', borderWidth: 1.5, borderColor: '#334155' },
                { id: 'el_title', type: 'title', label: '地图标题', x: m + 4, y: m + 3, w: innerW - 8, h: 12, z: 30, visible: true, locked: false, text: titleStr, fontSize: 17, color: '#0f172a', bold: true, align: 'center', fontFamily: 'inherit', bg: 'transparent' },
                { id: 'el_map', type: 'map', label: '主地图框', x: m + 4, y: m + 16, w: innerW - 8, h: innerH - 30, z: 10, visible: true, locked: false, borderColor: '#64748b', borderWidth: 1 },
                { id: 'el_north', type: 'north', label: '指北针', x: ps.w - m - 21, y: m + 20, w: 14, h: 17, z: 40, visible: true, locked: false, northStyle: 'arrow', color: '#0f172a' },
                { id: 'el_legend', type: 'legend', label: '图例', x: ps.w - m - (isPort ? 52 : 58), y: ps.h - m - 48, w: (isPort ? 46 : 52), h: 32, z: 42, visible: true, locked: false, legLayout: 'cols-1', title: '图例', hiddenItems: {} },
                { id: 'el_scale', type: 'scalebar', label: '比例尺', x: m + 8, y: ps.h - m - 30, w: 46, h: 14, z: 41, visible: true, locked: false },
                { id: 'el_source', type: 'source', label: '数据来源', x: m + 4, y: ps.h - m - 11, w: Math.round(innerW * 0.65), h: 8, z: 35, visible: true, locked: false, text: srcStr, fontSize: 9.5, color: '#475569', bold: false, align: 'left', fontFamily: 'inherit', bg: 'transparent' },
                { id: 'el_text', type: 'text', label: '制图信息', x: m + Math.round(innerW * 0.67), y: ps.h - m - 11, w: innerW - Math.round(innerW * 0.67) - 4, h: 8, z: 36, visible: true, locked: false, text: authorStr, fontSize: 9.5, color: '#475569', bold: false, align: 'right', fontFamily: 'inherit', bg: 'transparent' }
            ];
        }

        // ---- 3. 动态图例项计算（19.4.4：自动匹配普通点/聚合/热力/区域汇总/边界） ----
        function computeLegendItems() {
            var items = [];
            var layers = availableDataLayers().filter(function (l) { return ly.layerIds[l.id]; });
            if (ly.thematicMode === 'heat') {
                items.push({ key: 'heat_ramp', kind: 'ramp', label: '设施空间热力（稀疏 → 密集）', css: 'linear-gradient(90deg, #3b82f6, #22d3ee, #22c55e, #facc15, #ef4444)' });
            } else if (ly.thematicMode === 'zone') {
                items.push({ key: 'zone_ramp', kind: 'ramp', label: '区域设施总数（少 → 多）', css: 'linear-gradient(90deg, #cde2d6, #8ab8a8, #3d8b7d, #1f5f5b)' });
            }
            layers.forEach(function (l) {
                if (ly.thematicMode === 'heat' && l.geomType === 'point') return;
                items.push({
                    key: l.id,
                    kind: l.geomType,
                    label: l.label + (ly.thematicMode === 'cluster' && l.geomType === 'point' ? '（聚合）' : ''),
                    color: l.color
                });
            });
            var clipF = activeClipFeature();
            if (clipF) {
                items.push({ key: 'clip_boundary', kind: 'poly', label: '制图区域边界', color: '#be185d' });
            }
            if (window.__spatial && window.__spatial.getState) {
                var spSt = window.__spatial.getState();
                if (spSt.activeType === 'buffer') {
                    items.push({ key: 'sp_buf', kind: 'poly', label: '缓冲区范围（' + Math.round(spSt.radiusMeters) + ' m）', color: '#db2777' });
                }
            }
            return items;
        }

        // ---- 4. 真实比例尺计算（19.4.5：严格依据中心纬度与地图框毫米宽度，不受纸张预览缩放影响） ----
        function computeRealScale() {
            if (!lyMap) return { denom: 25000, barMm: 24, label: '500 m', segs: 4 };
            var mapElObj = ly.elements.find(function (e) { return e.type === 'map'; });
            var mapWMm = mapElObj ? mapElObj.w : 200;
            var sizePx = lyMap.getSize();
            if (!sizePx || sizePx.x <= 10) return { denom: 25000, barMm: 24, label: '500 m', segs: 4 };
            var c = lyMap.getCenter();
            var z = lyMap.getZoom();
            // Web Mercator 地面分辨率（米/CSS像素）
            var metersPerPx = 156543.03392 * Math.cos(c.lat * Math.PI / 180) / Math.pow(2, z);
            var groundMetersAcross = metersPerPx * sizePx.x;
            var paperMetersAcross = mapWMm / 1000;
            var denom = Math.max(100, Math.round(groundMetersAcross / (paperMetersAcross || 0.2)));
            ly.lastScaleDenom = denom;

            // 挑选整洁的比例尺条实际长度（目标纸上宽度 22~38mm）
            var targetGroundM = (denom * 0.030); // 约 30mm 对应实地米数
            var niceSteps = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000];
            var chosenM = niceSteps[0];
            for (var i = 0; i < niceSteps.length; i++) {
                if (niceSteps[i] <= targetGroundM * 1.35) chosenM = niceSteps[i];
            }
            var barMm = Math.max(12, Math.min(40, (chosenM / denom) * 1000));
            var lbl = chosenM >= 1000 ? ((chosenM / 1000) + ' km') : (chosenM + ' m');
            return { denom: denom, barMm: barMm, label: lbl, segs: 4 };
        }
        function applyTargetScale(denom) {
            if (!lyMap || !denom || denom < 500) return;
            var mapElObj = ly.elements.find(function (e) { return e.type === 'map'; });
            var mapWMm = mapElObj ? mapElObj.w : 200;
            var sizePx = lyMap.getSize();
            if (!sizePx || sizePx.x <= 10) return;
            var c = lyMap.getCenter();
            var targetGroundAcross = denom * (mapWMm / 1000);
            var targetMpp = targetGroundAcross / sizePx.x;
            var z = Math.log2((156543.03392 * Math.cos(c.lat * Math.PI / 180)) / targetMpp);
            lyMap.setZoom(Math.max(4, Math.min(18, z)), { animate: false });
            refreshScaleElements();
        }

        // ---- 5. 3 款矢量指北针 SVG（挑战 3） ----
        function northSvgHtml(style, color) {
            var col = color || '#0f172a';
            if (style === 'compass') {
                return '<svg viewBox="0 0 60 72" width="100%" height="100%"><text x="30" y="14" text-anchor="middle" font-size="13" font-weight="800" fill="' + esc(col) + '">N</text>' +
                    '<circle cx="30" cy="43" r="21" fill="none" stroke="' + esc(col) + '" stroke-width="1.6"/>' +
                    '<polygon points="30,22 36,43 30,39" fill="' + esc(col) + '"/>' +
                    '<polygon points="30,22 24,43 30,39" fill="none" stroke="' + esc(col) + '" stroke-width="1.4"/>' +
                    '<polygon points="30,64 36,43 30,47" fill="none" stroke="' + esc(col) + '" stroke-width="1.4"/>' +
                    '<polygon points="30,64 24,43 30,47" fill="' + esc(col) + '" opacity=".35"/></svg>';
            }
            if (style === 'minimal') {
                return '<svg viewBox="0 0 60 72" width="100%" height="100%"><text x="30" y="16" text-anchor="middle" font-size="15" font-weight="800" fill="' + esc(col) + '">N</text>' +
                    '<line x1="30" y1="22" x2="30" y2="64" stroke="' + esc(col) + '" stroke-width="2.4" stroke-linecap="round"/>' +
                    '<polyline points="20,34 30,22 40,34" fill="none" stroke="' + esc(col) + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
            }
            return '<svg viewBox="0 0 60 72" width="100%" height="100%"><text x="30" y="15" text-anchor="middle" font-size="14" font-weight="800" fill="' + esc(col) + '">N</text>' +
                '<polygon points="30,20 42,62 30,52" fill="' + esc(col) + '"/>' +
                '<polygon points="30,20 18,62 30,52" fill="#ffffff" stroke="' + esc(col) + '" stroke-width="1.8"/></svg>';
        }

        // ---- 6. 独立布局地图渲染 + 真实几何边界裁剪/掩膜（支持多行政区联合无损显示裁剪） ----
        function updateClipMaskOverlay() {
            if (!lyMap || !lyClipSvg) return;
            var clips = activeClipFeatures();
            if (!clips.length) {
                lyClipSvg.innerHTML = '';
                return;
            }
            var sz = lyMap.getSize();
            var W = sz.x || 600, H = sz.y || 400;
            lyClipSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
            var polyPath = '';
            clips.forEach(function (clipF) {
                if (!clipF || !clipF.geometry) return;
                var polys = clipF.geometry.type === 'MultiPolygon' ? clipF.geometry.coordinates : [clipF.geometry.coordinates];
                polys.forEach(function (rings) {
                    rings.forEach(function (ring) {
                        if (!ring || ring.length < 3) return;
                        for (var i = 0; i < ring.length; i++) {
                            var pt = lyMap.latLngToContainerPoint(lyToCoord(ring[i]));
                            polyPath += (i === 0 ? 'M' : 'L') + pt.x.toFixed(1) + ',' + pt.y.toFixed(1) + ' ';
                        }
                        polyPath += 'Z ';
                    });
                });
            });
            if (!polyPath) { lyClipSvg.innerHTML = ''; return; }
            var maskHtml = '';
            if (ly.clipMode === 'clip' || ly.clipMode === 'mask') {
                var outerRect = 'M-20,-20 L' + (W + 20) + ',-20 L' + (W + 20) + ',' + (H + 20) + ' L-20,' + (H + 20) + ' Z ';
                var fill = ly.clipMode === 'clip' ? '#ffffff' : 'rgba(255,255,255,0.72)';
                maskHtml += '<path d="' + outerRect + polyPath + '" fill="' + fill + '" fill-rule="evenodd" stroke="none"/>';
            }
            // 始终保留清晰的目标区域行政边界线
            maskHtml += '<path d="' + polyPath + '" fill="none" stroke="#be185d" stroke-width="2.2" stroke-linejoin="round"/>';
            lyClipSvg.innerHTML = maskHtml;
        }

        function redrawLayoutHeat(pts) {
            if (!lyMap || !lyHeatCanvas) return;
            var sz = lyMap.getSize();
            var w = Math.max(1, Math.ceil(sz.x / 3)), h = Math.max(1, Math.ceil(sz.y / 3));
            lyHeatCanvas.width = w; lyHeatCanvas.height = h;
            lyHeatCanvas.style.width = sz.x + 'px'; lyHeatCanvas.style.height = sz.y + 'px';
            var ctx = lyHeatCanvas.getContext('2d', { willReadFrequently: true });
            ctx.clearRect(0, 0, w, h);
            if (!pts || !pts.length) return;
            var r = 10, total = 16;
            var bc = document.createElement('canvas'); bc.width = bc.height = total * 2;
            var bctx = bc.getContext('2d');
            var gr = bctx.createRadialGradient(total, total, 2, total, total, total);
            gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
            bctx.fillStyle = gr; bctx.fillRect(0, 0, total * 2, total * 2);
            ctx.globalAlpha = pts.length > 200 ? 0.25 : 0.42;
            pts.forEach(function (c) {
                var p = lyMap.latLngToContainerPoint(lyToCoord(c));
                ctx.drawImage(bc, Math.round(p.x / 3 - total), Math.round(p.y / 3 - total));
            });
            ctx.globalAlpha = 1;
            var palC = document.createElement('canvas'); palC.width = 1; palC.height = 256;
            var pg = palC.getContext('2d');
            var g2 = pg.createLinearGradient(0, 0, 0, 256);
            [[0, 'rgba(59,130,246,0)'], [0.25, '#3b82f6'], [0.5, '#22d3ee'], [0.72, '#22c55e'], [0.88, '#facc15'], [1, '#ef4444']].forEach(function (s) { g2.addColorStop(s[0], s[1]); });
            pg.fillStyle = g2; pg.fillRect(0, 0, 1, 256);
            var lut = pg.getImageData(0, 0, 1, 256).data;
            var img = ctx.getImageData(0, 0, w, h);
            var d = img.data;
            for (var i = 0; i < d.length; i += 4) {
                var a = d[i + 3];
                if (a > 6) { var k = a * 4; d[i] = lut[k]; d[i + 1] = lut[k + 1]; d[i + 2] = lut[k + 2]; d[i + 3] = Math.min(225, Math.round(a * 1.15)); }
                else d[i + 3] = 0;
            }
            ctx.putImageData(img, 0, 0);
        }

        function syncLayoutBasemap() {
            if (!lyMap) return;
            if (lyTile) { try { lyMap.removeLayer(lyTile); } catch (e) { } lyTile = null; }
            if (ly.basemapIdx >= 0 && TILE_CHAIN[ly.basemapIdx]) {
                var t = TILE_CHAIN[ly.basemapIdx];
                lyTile = L.tileLayer(t.url, {
                    maxZoom: t.maxZoom || 20, maxNativeZoom: t.maxZoom || 20,
                    subdomains: t.subs || '1234', attribution: '',
                    crossOrigin: 'anonymous'
                }).addTo(lyMap);
            }
            renderLayoutDataLayers();
            updateClipMaskOverlay();
        }

        function renderLayoutDataLayers() {
            if (!lyMap || !lyDataGroup) return;
            lyDataGroup.clearLayers();
            var layers = availableDataLayers().filter(function (l) { return ly.layerIds[l.id]; });
            var heatPts = [];

            // 区域汇总分级设色专题模式
            if (ly.thematicMode === 'zone' && window.__zoneSum && window.__zoneSum.getState) {
                var zSt = window.__zoneSum.getState();
                if (zSt.hasResult && zSt.result) {
                    var maxT = Math.max.apply(null, zSt.result.rows.map(function (r) { return r.total; }).concat([1]));
                    var zOpts = window.__zoneSum.getPolygonLayerOptions();
                    var allFeats = [];
                    zOpts.forEach(function (o) { (o.features || []).forEach(function (f) { allFeats.push(f); }); });
                    zSt.result.rows.forEach(function (row) {
                        var feat = allFeats.find(function (f) { return String(f.id) === row.zoneId || (f.properties && f.properties.name === row.name); });
                        if (!feat || !feat.geometry) return;
                        var polys = feat.geometry.type === 'MultiPolygon' ? feat.geometry.coordinates : [feat.geometry.coordinates];
                        var lls = polys.map(function (rings) { return rings.map(function (rg) { return rg.map(lyToCoord); }); });
                        var ratio = row.total / maxT;
                        var stops = ['#cde2d6', '#8ab8a8', '#3d8b7d', '#1f5f5b'];
                        var col = row.total === 0 ? '#f5f0e6' : stops[ratio <= 0.25 ? 0 : (ratio <= 0.55 ? 1 : (ratio <= 0.82 ? 2 : 3))];
                        L.polygon(lls.length === 1 ? lls[0] : lls, {
                            color: '#1f5f5b', weight: 1.5, fillColor: col, fillOpacity: row.total === 0 ? 0.14 : (0.28 + ratio * 0.34), interactive: false
                        }).addTo(lyDataGroup);
                    });
                }
            }

            layers.forEach(function (l) {
                if (l.geomType === 'point') {
                    if (ly.thematicMode === 'heat') {
                        l.features.forEach(function (f) {
                            if (f.geometry && Array.isArray(f.geometry.coordinates)) heatPts.push(f.geometry.coordinates);
                        });
                        return;
                    }
                    if (ly.thematicMode === 'cluster' && typeof L.markerClusterGroup === 'function') {
                        var cg = L.markerClusterGroup({
                            maxClusterRadius: 55, showCoverageOnHover: false, zoomToBoundsOnClick: false,
                            iconCreateFunction: function (cl) {
                                var n = cl.getChildCount();
                                var s = n < 10 ? 24 : n < 30 ? 30 : 36;
                                return L.divIcon({
                                    html: '<div style="width:' + s + 'px;height:' + s + 'px;line-height:' + s + 'px;border-radius:50%;text-align:center;color:#fff;font-weight:700;font-size:11px;background:' + l.color + ';border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25)">' + n + '</div>',
                                    className: 'mc-wrap', iconSize: L.point(s, s)
                                });
                            }
                        });
                        l.features.forEach(function (f) {
                            if (f.geometry && Array.isArray(f.geometry.coordinates)) {
                                cg.addLayer(L.circleMarker(lyToCoord(f.geometry.coordinates), { radius: 4.5, color: '#fff', weight: 1.2, fillColor: l.color, fillOpacity: 0.92, interactive: false }));
                            }
                        });
                        cg.addTo(lyDataGroup);
                        return;
                    }
                    l.features.forEach(function (f) {
                        if (f.geometry && Array.isArray(f.geometry.coordinates)) {
                            L.circleMarker(lyToCoord(f.geometry.coordinates), { radius: 4.2, color: '#fff', weight: 1.2, fillColor: l.color, fillOpacity: 0.92, interactive: false }).addTo(lyDataGroup);
                        }
                    });
                } else if (l.geomType === 'line') {
                    l.features.forEach(function (f) {
                        var pts = cfCoordList(f).map(lyToCoord);
                        if (pts.length >= 2) L.polyline(pts, { color: l.color, weight: 2.8, opacity: 0.85, interactive: false }).addTo(lyDataGroup);
                    });
                } else if (l.geomType === 'poly') {
                    l.features.forEach(function (f) {
                        var pts = cfCoordList(f).map(lyToCoord);
                        if (pts.length >= 3) L.polygon(pts, { color: l.color, weight: 1.6, fillColor: l.color, fillOpacity: 0.16, interactive: false }).addTo(lyDataGroup);
                    });
                }
            });

            if (lyHeatCanvas) {
                lyHeatCanvas.style.display = (ly.thematicMode === 'heat') ? 'block' : 'none';
                if (ly.thematicMode === 'heat') redrawLayoutHeat(heatPts);
            }
            refreshLegendElements();
        }

        function mountLayoutMap(mapContainer) {
            if (lyMap) { try { lyMap.remove(); } catch (e) { } lyMap = null; }
            mapContainer.innerHTML = '';
            var canvasDiv = document.createElement('div');
            canvasDiv.className = 'ly-map-canvas';
            mapContainer.appendChild(canvasDiv);

            lyMap = L.map(canvasDiv, {
                center: map.getCenter(),
                zoom: map.getZoom(),
                zoomControl: false,
                attributionControl: false,
                preferCanvas: true,
                zoomSnap: 0.25
            });
            lyDataGroup = L.layerGroup().addTo(lyMap);
            lyRectLayer = L.layerGroup().addTo(lyMap);

            // 热力覆盖画布
            lyHeatCanvas = document.createElement('canvas');
            lyHeatCanvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:480;display:none';
            canvasDiv.appendChild(lyHeatCanvas);

            // 真实几何边界裁剪/掩膜 SVG 层（fill-rule="evenodd"）
            lyClipSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            lyClipSvg.setAttribute('class', 'ly-clip-svg');
            canvasDiv.appendChild(lyClipSvg);

            // 编辑态防穿透透明遮罩（编辑地图框外框时拦住事件，激活态隐藏透传给 Leaflet）
            var shield = document.createElement('div');
            shield.className = 'ly-map-shield';
            mapContainer.appendChild(shield);

            lyMap.on('move zoom moveend zoomend resize', function () {
                updateClipMaskOverlay();
                refreshScaleElements();
                if (ly.thematicMode === 'heat') renderLayoutDataLayers();
            });

            // 自定义矩形框选交互
            lyMap.on('mousedown', function (e) {
                if (!rectDrawing) return;
                rectStartLL = e.latlng;
                lyRectLayer.clearLayers();
            });
            lyMap.on('mousemove', function (e) {
                if (!rectDrawing || !rectStartLL) return;
                lyRectLayer.clearLayers();
                L.rectangle([rectStartLL, e.latlng], { color: '#2563eb', weight: 2, dashArray: '5 4', fillOpacity: 0.12 }).addTo(lyRectLayer);
            });
            lyMap.on('mouseup', function (e) {
                if (!rectDrawing || !rectStartLL) return;
                var b = L.latLngBounds(rectStartLL, e.latlng);
                rectDrawing = false;
                rectStartLL = null;
                try { lyMap.dragging.enable(); } catch (err) { }
                lyRectLayer.clearLayers();
                if (drawRectBtn) drawRectBtn.classList.remove('active');
                if (b.isValid()) {
                    ly.customRect = b;
                    lyMap.fitBounds(b, { padding: [10, 10], animate: false });
                    toast('已按自定义矩形范围更新制图视野');
                }
            });

            syncLayoutBasemap();
            setTimeout(function () {
                if (lyMap) { lyMap.invalidateSize(); updateClipMaskOverlay(); refreshScaleElements(); }
            }, 80);
        }

        function fitLayoutExtent() {
            if (!lyMap) return;
            var clips = activeClipFeatures();
            if (clips.length) {
                var b = L.latLngBounds([]);
                clips.forEach(function (clipF) {
                    if (!clipF || !clipF.geometry) return;
                    var polys = clipF.geometry.type === 'MultiPolygon' ? clipF.geometry.coordinates : [clipF.geometry.coordinates];
                    polys.forEach(function (rings) {
                        (rings[0] || []).forEach(function (c) { b.extend(lyToCoord(c)); });
                    });
                });
                if (b.isValid()) {
                    lyMap.fitBounds(b, { padding: [22, 22], animate: false });
                    updateClipMaskOverlay();
                    refreshScaleElements();
                    return;
                }
            }
            if (ly.extentMode === 'rect' && ly.customRect && ly.customRect.isValid()) {
                lyMap.fitBounds(ly.customRect, { padding: [12, 12], animate: false });
                return;
            }
            lyMap.setView(map.getCenter(), map.getZoom(), { animate: false });
            refreshScaleElements();
        }

        // ---- 7. 毫米级自由排版渲染与拖拽/8向缩放 + 5mm 网格吸附 + 对齐参考线 ----
        function renderElementContent(el, inner) {
            if (el.type === 'map') {
                inner.style.border = (el.borderWidth || 1) + 'px solid ' + (el.borderColor || '#64748b');
                if (!inner.querySelector('.ly-map-canvas')) mountLayoutMap(inner);
                return;
            }
            if (el.type === 'border') {
                inner.innerHTML = '<div class="ly-border-box' + (el.borderStyle === 'double' ? ' double-style' : '') + '" style="border:' +
                    (el.borderWidth || 1.5) + 'px ' + (el.borderStyle || 'solid') + ' ' + (el.borderColor || '#334155') + '"></div>';
                return;
            }
            if (el.type === 'title' || el.type === 'source' || el.type === 'text') {
                var jc = el.align === 'center' ? 'center' : (el.align === 'right' ? 'flex-end' : 'flex-start');
                inner.innerHTML = '<div class="ly-' + el.type + '-box" style="justify-content:' + jc + ';text-align:' + (el.align || 'left') +
                    ';font-size:' + (el.fontSize || 12) + 'px;color:' + esc(el.color || '#0f172a') +
                    ';font-weight:' + (el.bold ? '700' : '400') + ';font-family:' + esc(el.fontFamily || 'inherit') +
                    ';background:' + esc(el.bg || 'transparent') + '">' + esc(el.text || '') + '</div>';
                return;
            }
            if (el.type === 'north') {
                inner.innerHTML = '<div class="ly-north-box">' + northSvgHtml(el.northStyle || 'arrow', el.color || '#0f172a') + '</div>';
                return;
            }
            if (el.type === 'legend') {
                var items = computeLegendItems().filter(function (it) { return !(el.hiddenItems && el.hiddenItems[it.key]); });
                var layCls = el.legLayout === 'cols-2' ? ' cols-2' : (el.legLayout === 'row-h' ? ' row-h' : '');
                var body = items.length ? items.map(function (it) {
                    var sym = it.kind === 'ramp'
                        ? '<span class="ly-leg-ramp" style="background:' + it.css + '"></span>'
                        : (it.kind === 'line'
                            ? '<span class="ly-leg-line" style="background:' + esc(it.color) + '"></span>'
                            : (it.kind === 'poly'
                                ? '<span class="ly-leg-poly" style="border-color:' + esc(it.color) + ';background:' + esc(it.color) + '22"></span>'
                                : '<span class="ly-leg-dot" style="background:' + esc(it.color) + '"></span>'));
                    return '<span class="ly-leg-item">' + sym + '<span>' + esc(it.label) + '</span></span>';
                }).join('') : '<span class="ly-leg-item" style="color:#94a3b8">暂无图例项</span>';
                inner.innerHTML = '<div class="ly-legend-box"><div class="ly-leg-title">' + esc(el.title || '图例') + '</div><div class="ly-leg-items' + layCls + '">' + body + '</div></div>';
                return;
            }
            if (el.type === 'scalebar') {
                var sc = computeRealScale();
                var segW = (sc.barMm / sc.segs).toFixed(2) + 'mm';
                var segs = '';
                for (var i = 0; i < sc.segs; i++) segs += '<span class="ly-scale-seg" style="width:' + segW + '"></span>';
                inner.innerHTML = '<div class="ly-scale-box">' +
                    '<div class="ly-scale-ratio">1 : ' + sc.denom.toLocaleString() + '</div>' +
                    '<div class="ly-scale-bar" style="width:' + sc.barMm.toFixed(2) + 'mm">' + segs + '</div>' +
                    '<div class="ly-scale-ticks" style="width:' + sc.barMm.toFixed(2) + 'mm"><span>0</span><span>' + esc(sc.label) + '</span></div>' +
                    '</div>';
            }
        }

        function refreshScaleElements() {
            ly.elements.forEach(function (el) {
                if (el.type !== 'scalebar') return;
                var node = rootEl.querySelector('[data-ly-id="' + el.id + '"] > .ly-el-inner');
                if (node) renderElementContent(el, node);
            });
        }
        function refreshLegendElements() {
            ly.elements.forEach(function (el) {
                if (el.type !== 'legend') return;
                var node = rootEl.querySelector('[data-ly-id="' + el.id + '"] > .ly-el-inner');
                if (node) renderElementContent(el, node);
            });
        }

        function applyElBoxStyle(node, el) {
            node.style.left = el.x + 'mm';
            node.style.top = el.y + 'mm';
            node.style.width = el.w + 'mm';
            node.style.height = el.h + 'mm';
            node.style.zIndex = String(el.z || 10);
            node.classList.toggle('selected', ly.selectedId === el.id);
            node.classList.toggle('locked', !!el.locked);
            node.classList.toggle('hidden-el', !el.visible);
            node.classList.toggle('map-pan-active', el.type === 'map' && ly.mapMode === 'pan');
        }

        function renderAllElements(preserveMap) {
            var existingMapNode = preserveMap ? rootEl.querySelector('[data-ly-type="map"]') : null;
            if (existingMapNode && existingMapNode.parentNode) existingMapNode.parentNode.removeChild(existingMapNode);
            rootEl.innerHTML = '';

            var handlesHtml = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(function (d) {
                return '<i class="ly-handle ' + d + '" data-ly-handle="' + d + '"></i>';
            }).join('');

            ly.elements.forEach(function (el) {
                var node;
                if (el.type === 'map' && existingMapNode && existingMapNode.getAttribute('data-ly-id') === el.id) {
                    node = existingMapNode;
                    rootEl.appendChild(node);
                    applyElBoxStyle(node, el);
                    var mapInner = node.querySelector('.ly-el-inner');
                    if (mapInner) mapInner.style.border = (el.borderWidth || 1) + 'px solid ' + (el.borderColor || '#64748b');
                    return;
                }
                node = document.createElement('div');
                node.className = 'ly-el';
                node.setAttribute('data-ly-id', el.id);
                node.setAttribute('data-ly-type', el.type);
                node.innerHTML = '<div class="ly-el-inner"></div>' + handlesHtml;
                rootEl.appendChild(node);
                applyElBoxStyle(node, el);
                renderElementContent(el, node.querySelector('.ly-el-inner'));
            });
            renderElementList();
            renderPropPanel();
            if (lyMap) setTimeout(function () { if (lyMap) { lyMap.invalidateSize(); updateClipMaskOverlay(); refreshScaleElements(); } }, 40);
        }

        function renderElementList() {
            if (!elListEl) return;
            var sorted = ly.elements.slice().sort(function (a, b) { return (b.z || 0) - (a.z || 0); });
            elListEl.innerHTML = sorted.map(function (el) {
                var act = (ly.selectedId === el.id) ? ' active' : '';
                return '<div class="ly-el-item' + act + '" data-ly-pick="' + esc(el.id) + '">' +
                    '<span class="ly-el-name" title="' + esc(el.label) + '">' + (el.locked ? '🔒 ' : '') + esc(el.label) + '</span>' +
                    '<div class="ly-el-acts">' +
                    '<button type="button" class="ly-el-act" data-ly-act="vis" title="显隐">' + (el.visible ? '显' : '隐') + '</button>' +
                    '<button type="button" class="ly-el-act" data-ly-act="lock" title="锁定防误拖">' + (el.locked ? '解' : '锁') + '</button>' +
                    '<button type="button" class="ly-el-act" data-ly-act="top" title="置于顶层">顶</button>' +
                    '<button type="button" class="ly-el-act" data-ly-act="bot" title="置于底层">底</button>' +
                    '<button type="button" class="ly-el-act" data-ly-act="del" title="删除">×</button>' +
                    '</div></div>';
            }).join('');
        }

        function renderPropPanel() {
            if (!propPanelEl) return;
            var el = ly.elements.find(function (e) { return e.id === ly.selectedId; });
            if (!el) {
                propPanelEl.innerHTML = '<div class="ly-note">点击画布或列表中的任意元素编辑位置、尺寸与样式</div>';
                return;
            }
            var html = '<div class="ly-prop-grid">' +
                '<div class="ly-field"><label>X (mm)</label><input type="number" data-ly-prop="x" value="' + el.x + '" step="1"></div>' +
                '<div class="ly-field"><label>Y (mm)</label><input type="number" data-ly-prop="y" value="' + el.y + '" step="1"></div>' +
                '<div class="ly-field"><label>宽 W (mm)</label><input type="number" data-ly-prop="w" value="' + el.w + '" min="8" step="1"></div>' +
                '<div class="ly-field"><label>高 H (mm)</label><input type="number" data-ly-prop="h" value="' + el.h + '" min="5" step="1"></div>' +
                '</div>';

            if (el.type === 'title' || el.type === 'source' || el.type === 'text') {
                html += '<div class="ly-field"><label>文字内容</label><textarea rows="2" data-ly-prop="text">' + esc(el.text || '') + '</textarea></div>' +
                    '<div class="ly-prop-grid">' +
                    '<div class="ly-field"><label>字号 (px)</label><input type="number" data-ly-prop="fontSize" value="' + (el.fontSize || 12) + '" min="8" max="42"></div>' +
                    '<div class="ly-field"><label>文字颜色</label><input type="color" data-ly-prop="color" value="' + esc(el.color || '#0f172a') + '"></div>' +
                    '</div>' +
                    '<div class="ly-prop-grid">' +
                    '<div class="ly-field"><label>对齐</label><select class="ly-select" data-ly-prop="align"><option value="left"' + (el.align === 'left' ? ' selected' : '') + '>左对齐</option><option value="center"' + (el.align === 'center' ? ' selected' : '') + '>居中</option><option value="right"' + (el.align === 'right' ? ' selected' : '') + '>右对齐</option></select></div>' +
                    '<div class="ly-field"><label>字重</label><select class="ly-select" data-ly-prop="bold"><option value="1"' + (el.bold ? ' selected' : '') + '>加粗</option><option value="0"' + (!el.bold ? ' selected' : '') + '>常规</option></select></div>' +
                    '</div>';
            } else if (el.type === 'north') {
                html += '<div class="ly-prop-grid">' +
                    '<div class="ly-field"><label>指北针样式（挑战3）</label><select class="ly-select" data-ly-prop="northStyle">' +
                    '<option value="arrow"' + (el.northStyle === 'arrow' ? ' selected' : '') + '>经典尖箭</option>' +
                    '<option value="compass"' + (el.northStyle === 'compass' ? ' selected' : '') + '>指南罗盘</option>' +
                    '<option value="minimal"' + (el.northStyle === 'minimal' ? ' selected' : '') + '>极简北标</option></select></div>' +
                    '<div class="ly-field"><label>颜色</label><input type="color" data-ly-prop="color" value="' + esc(el.color || '#0f172a') + '"></div></div>';
            } else if (el.type === 'border') {
                html += '<div class="ly-prop-grid">' +
                    '<div class="ly-field"><label>图框样式（挑战5）</label><select class="ly-select" data-ly-prop="borderStyle">' +
                    '<option value="solid"' + (el.borderStyle === 'solid' ? ' selected' : '') + '>单线框</option>' +
                    '<option value="double"' + (el.borderStyle === 'double' ? ' selected' : '') + '>双线框</option></select></div>' +
                    '<div class="ly-field"><label>边框线宽</label><input type="number" data-ly-prop="borderWidth" value="' + (el.borderWidth || 1.5) + '" min="1" max="8" step="0.5"></div></div>' +
                    '<div class="ly-field"><label>边框颜色</label><input type="color" data-ly-prop="borderColor" value="' + esc(el.borderColor || '#334155') + '"></div>';
            } else if (el.type === 'legend') {
                var allLegItems = computeLegendItems();
                html += '<div class="ly-prop-grid">' +
                    '<div class="ly-field"><label>图例标题</label><input type="text" data-ly-prop="title" value="' + esc(el.title || '图例') + '"></div>' +
                    '<div class="ly-field"><label>排布方式（挑战4）</label><select class="ly-select" data-ly-prop="legLayout">' +
                    '<option value="cols-1"' + (el.legLayout === 'cols-1' ? ' selected' : '') + '>单列</option>' +
                    '<option value="cols-2"' + (el.legLayout === 'cols-2' ? ' selected' : '') + '>双列</option>' +
                    '<option value="row-h"' + (el.legLayout === 'row-h' ? ' selected' : '') + '>横向</option></select></div></div>' +
                    '<div class="ly-field"><label>图例项显隐</label><div class="ly-checks">' +
                    allLegItems.map(function (it) {
                        var on = !(el.hiddenItems && el.hiddenItems[it.key]);
                        return '<label class="ly-chk-row"><input type="checkbox" data-ly-leg-item="' + esc(it.key) + '"' + (on ? ' checked' : '') + '>' + esc(it.label) + '</label>';
                    }).join('') + '</div></div>';
            } else if (el.type === 'map') {
                html += '<div class="ly-note">当前为「' + (ly.mapMode === 'pan' ? '激活地图框（可平移缩放内部地图）' : '编辑地图框（可拖拽调整外框）') + '」模式，可在左侧随时切换。</div>';
            }
            propPanelEl.innerHTML = html;
        }

        // ---- 拖拽与 8 方向缩放（含 5mm 网格吸附 + 对齐参考线） ----
        var dragOp = null;
        function snapCoord(val, targets) {
            if (!ly.snap) return { v: Math.round(val * 10) / 10, guide: null };
            for (var i = 0; i < targets.length; i++) {
                if (Math.abs(val - targets[i]) <= 2.2) return { v: targets[i], guide: targets[i] };
            }
            return { v: Math.round(val / 5) * 5, guide: null };
        }
        rootEl.addEventListener('pointerdown', function (e) {
            if (ly.preview) return;
            var elNode = e.target.closest('.ly-el');
            if (!elNode) return;
            var id = elNode.getAttribute('data-ly-id');
            var el = ly.elements.find(function (x) { return x.id === id; });
            if (!el) return;
            ly.selectedId = id;
            ly.elements.forEach(function (x) {
                var n = rootEl.querySelector('[data-ly-id="' + x.id + '"]');
                if (n) n.classList.toggle('selected', x.id === id);
            });
            renderElementList();
            renderPropPanel();

            if (el.locked || (el.type === 'map' && ly.mapMode === 'pan')) return;
            var handle = e.target.getAttribute('data-ly-handle');
            dragOp = {
                id: id, el: el, node: elNode,
                kind: handle ? 'resize' : 'move', handle: handle || '',
                startX: e.clientX, startY: e.clientY,
                ox: el.x, oy: el.y, ow: el.w, oh: el.h
            };
            e.preventDefault();
        });
        document.addEventListener('pointermove', function (e) {
            if (!dragOp) return;
            var dxMm = (e.clientX - dragOp.startX) / (MM_TO_PX * ly.zoom);
            var dyMm = (e.clientY - dragOp.startY) / (MM_TO_PX * ly.zoom);
            var el = dragOp.el;
            var ps = paperSizeMm();
            var xTargets = [ps.w / 2, ly.marginMm, ps.w - ly.marginMm];
            var yTargets = [ps.h / 2, ly.marginMm, ps.h - ly.marginMm];
            ly.elements.forEach(function (o) {
                if (o.id === el.id || !o.visible) return;
                xTargets.push(o.x, o.x + o.w);
                yTargets.push(o.y, o.y + o.h);
            });

            var gv = null, gh = null;
            if (dragOp.kind === 'move') {
                var sx = snapCoord(dragOp.ox + dxMm, xTargets);
                var sy = snapCoord(dragOp.oy + dyMm, yTargets);
                el.x = Math.max(0, Math.min(ps.w - el.w, sx.v));
                el.y = Math.max(0, Math.min(ps.h - el.h, sy.v));
                gv = sx.guide; gh = sy.guide;
            } else {
                var h = dragOp.handle;
                var nx = dragOp.ox, ny = dragOp.oy, nw = dragOp.ow, nh = dragOp.oh;
                if (h.indexOf('e') >= 0) nw = Math.max(10, dragOp.ow + dxMm);
                if (h.indexOf('s') >= 0) nh = Math.max(6, dragOp.oh + dyMm);
                if (h.indexOf('w') >= 0) { var r = dragOp.ox + dragOp.ow; nx = Math.min(r - 10, dragOp.ox + dxMm); nw = r - nx; }
                if (h.indexOf('n') >= 0) { var b = dragOp.oy + dragOp.oh; ny = Math.min(b - 6, dragOp.oy + dyMm); nh = b - ny; }
                if (ly.snap) { nx = Math.round(nx); ny = Math.round(ny); nw = Math.round(nw); nh = Math.round(nh); }
                el.x = nx; el.y = ny; el.w = nw; el.h = nh;
            }
            applyElBoxStyle(dragOp.node, el);
            if (guideV) { guideV.hidden = (gv == null); if (gv != null) guideV.style.left = gv + 'mm'; }
            if (guideH) { guideH.hidden = (gh == null); if (gh != null) guideH.style.top = gh + 'mm'; }
        });
        document.addEventListener('pointerup', function () {
            if (!dragOp) return;
            var wasMap = (dragOp.el.type === 'map');
            dragOp = null;
            if (guideV) guideV.hidden = true;
            if (guideH) guideH.hidden = true;
            renderPropPanel();
            if (wasMap && lyMap) {
                lyMap.invalidateSize();
                updateClipMaskOverlay();
                refreshScaleElements();
            }
        });

        // ---- 8. 面板控件同步与打印输出（严格单页 A4 PDF） ----
        function applyPaperZoom() {
            if (paperWrap) paperWrap.style.transform = 'scale(' + ly.zoom.toFixed(2) + ')';
            if (zoomValEl) zoomValEl.textContent = Math.round(ly.zoom * 100) + '%';
        }
        function applyPaperOrient(orient) {
            ly.orient = (orient === 'portrait') ? 'portrait' : 'landscape';
            paperEl.classList.toggle('portrait', ly.orient === 'portrait');
            paperEl.classList.toggle('landscape', ly.orient === 'landscape');
            paperEl.setAttribute('data-orient', ly.orient);
            orientBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-ly-orient') === ly.orient); });
            ly.elements = buildTemplateElements(ly.template);
            renderAllElements(false);
            syncPrintPageCss();
        }
        function syncPrintPageCss() {
            var tag = document.getElementById('ly-print-page-style');
            if (!tag) {
                tag = document.createElement('style');
                tag.id = 'ly-print-page-style';
                document.head.appendChild(tag);
            }
            tag.textContent = '@page { size: A4 ' + ly.orient + '; margin: 0; }';
        }
        function renderLeftControls() {
            var layers = availableDataLayers();
            layers.forEach(function (l) {
                if (typeof ly.layerIds[l.id] !== 'boolean') ly.layerIds[l.id] = l.defaultOn;
            });
            if (layerChecksEl) {
                layerChecksEl.innerHTML = layers.map(function (l) {
                    var on = !!ly.layerIds[l.id];
                    return '<label class="ly-chk-row"><input type="checkbox" data-ly-layer="' + esc(l.id) + '"' + (on ? ' checked' : '') + '>' +
                        '<span class="ly-leg-dot" style="background:' + esc(l.color) + '"></span><span>' + esc(l.label) + '</span></label>';
                }).join('');
            }
            var pSrcs = availablePolygonSources();
            if (!pSrcs.some(function (s) { return s.id === ly.polySrcId; })) {
                ly.polySrcId = pSrcs[0] ? pSrcs[0].id : '';
            }
            if (polySrcSel) {
                polySrcSel.innerHTML = pSrcs.map(function (s) {
                    return '<option value="' + esc(s.id) + '"' + (s.id === ly.polySrcId ? ' selected' : '') + '>' + esc(s.label) + '</option>';
                }).join('');
            }
            renderPolyFeatSelect();
            if (basemapSel) basemapSel.value = String(ly.basemapIdx);
            if (thematicSel) thematicSel.value = ly.thematicMode;
            if (extentModeSel) extentModeSel.value = ly.extentMode;
            if (clipModeSel) clipModeSel.value = ly.clipMode;
            if (rectOpsBox) rectOpsBox.hidden = (ly.extentMode !== 'rect');
            if (polyOpsBox) polyOpsBox.hidden = (ly.extentMode !== 'polygon');
        }
        var polyFeatListEl = document.getElementById('ly-poly-feat-list');
        var polyAllBtn = document.getElementById('ly-poly-all');
        var polyOneBtn = document.getElementById('ly-poly-one');
        var polyImportBtn = document.getElementById('ly-poly-import-btn');
        var polyImportFile = document.getElementById('ly-poly-import-file');

        function renderPolyFeatSelect() {
            var pSrcs = availablePolygonSources();
            var src = pSrcs.find(function (s) { return s.id === ly.polySrcId; }) || pSrcs[0];
            if (!src || !src.features.length) {
                if (polyFeatSel) polyFeatSel.innerHTML = '';
                if (polyFeatListEl) polyFeatListEl.innerHTML = '';
                return;
            }
            var valid = (Array.isArray(ly.polySelectedIndices) ? ly.polySelectedIndices : []).filter(function (i) {
                return i >= 0 && i < src.features.length;
            });
            if (!valid.length) valid = [0];
            ly.polySelectedIndices = valid;
            ly.polyFeatIdx = valid[0];

            if (polyFeatSel) {
                polyFeatSel.innerHTML = src.features.map(function (f, idx) {
                    var nm = (f.properties && (f.properties.name || f.properties.NAME || f.properties['名称'])) || ('区域 ' + (idx + 1));
                    return '<option value="' + idx + '"' + (idx === ly.polyFeatIdx ? ' selected' : '') + '>' + esc(nm) + '</option>';
                }).join('');
            }
            if (polyFeatListEl) {
                polyFeatListEl.innerHTML = src.features.map(function (f, idx) {
                    var nm = (f.properties && (f.properties.name || f.properties.NAME || f.properties['名称'])) || ('区域 ' + (idx + 1));
                    var chk = valid.indexOf(idx) >= 0 ? ' checked' : '';
                    return '<label class="ly-chk-row" title="' + esc(nm) + '"><input type="checkbox" data-ly-poly-idx="' + idx + '"' + chk + '><span>' + esc(nm) + '</span></label>';
                }).join('');
            }
        }

        function setPreviewMode(on) {
            ly.preview = !!on;
            studio.classList.toggle('preview-mode', ly.preview);
            if (exitPreviewBtn) exitPreviewBtn.hidden = !ly.preview;
            if (previewBtn) previewBtn.classList.toggle('active', ly.preview);
            setTimeout(function () { if (lyMap) { lyMap.invalidateSize(); updateClipMaskOverlay(); } }, 60);
        }

        function triggerPrintPdf() {
            syncPrintPageCss();
            document.body.classList.add('layout-printing');
            var done = false;
            function doPrint() {
                if (done) return;
                done = true;
                if (lyMap) { lyMap.invalidateSize(); updateClipMaskOverlay(); refreshScaleElements(); }
                window.print();
                setTimeout(function () { document.body.classList.remove('layout-printing'); }, 800);
            }
            // 等待瓦片加载就绪 + 2.5s 防死机超时兜底（gis-code-guard 门禁）
            if (lyTile && lyTile.isLoading && lyTile.isLoading()) {
                lyTile.once('load', doPrint);
                setTimeout(doPrint, 2500);
            } else {
                setTimeout(doPrint, 120);
            }
        }
        window.addEventListener('afterprint', function () {
            document.body.classList.remove('layout-printing');
        });

        function openStudio(autoPreview) {
            closeFloatingPanels();
            ly.open = true;
            ly.basemapIdx = typeof tileIdx === 'number' ? tileIdx : 0;
            // 自动继承当前主地图的专题表达模式
            if (window.__zoneSum && window.__zoneSum.getState && window.__zoneSum.getState().hasResult) ly.thematicMode = 'zone';
            else if (window.__vizChart && window.__vizChart.getState) ly.thematicMode = window.__vizChart.getState().vizMode || 'plain';
            else ly.thematicMode = 'plain';
            ly.layerIds = {};
            studio.hidden = false;
            studio.classList.toggle('no-snap', !ly.snap);
            renderLeftControls();
            ly.elements = buildTemplateElements(ly.template);
            ly.selectedId = 'el_map';
            syncPrintPageCss();
            // 自动适配当前浏览器视口缩放纸张，保证完整看见整页 A4
            var sw = Math.max(400, window.innerWidth - 590);
            var sh = Math.max(320, window.innerHeight - 100);
            var ps = paperSizeMm();
            ly.zoom = Math.max(0.5, Math.min(1.0, Math.min(sw / (ps.w * MM_TO_PX), sh / (ps.h * MM_TO_PX))));
            applyPaperZoom();
            renderAllElements(false);
            setPreviewMode(!!autoPreview);
        }
        function closeStudio() {
            setPreviewMode(false);
            ly.open = false;
            studio.hidden = true;
            if (lyMap) { try { lyMap.remove(); } catch (e) { } lyMap = null; }
            lyTile = null; lyDataGroup = null; lyClipSvg = null; lyHeatCanvas = null;
            setTimeout(function () { try { map.invalidateSize(); } catch (e) { } }, 60);
        }

        // ---- 事件绑定 ----
        if (btnOpen) btnOpen.addEventListener('click', function () { openStudio(false); });
        if (btnQuickPreview) btnQuickPreview.addEventListener('click', function () { openStudio(true); });
        if (btnBack) btnBack.addEventListener('click', closeStudio);
        orientBtns.forEach(function (b) { b.addEventListener('click', function () { applyPaperOrient(b.getAttribute('data-ly-orient')); }); });
        if (templateSel) templateSel.addEventListener('change', function () {
            ly.template = this.value || 'clean';
            ly.elements = buildTemplateElements(ly.template);
            renderAllElements(false);
            toast('已套用「' + (ly.template === 'academic' ? '学术标准' : '简洁现代') + '」布局模板');
        });
        insertBtns.forEach(function (b) {
            b.addEventListener('click', function () {
                var tp = b.getAttribute('data-ly-insert');
                var ps = paperSizeMm();
                if (tp === 'map' && ly.elements.some(function (e) { return e.type === 'map'; })) {
                    toast('画布中已存在主地图框', true); return;
                }
                var id = 'el_' + tp + '_' + (seqId++);
                var base = { id: id, type: tp, visible: true, locked: false, z: 50 + seqId };
                if (tp === 'title') Object.assign(base, { label: '地图标题', x: 40, y: 12, w: ps.w - 80, h: 12, text: inferDefaultTitle(), fontSize: 17, color: '#0f172a', bold: true, align: 'center', fontFamily: 'inherit', bg: 'transparent' });
                else if (tp === 'legend') Object.assign(base, { label: '图例', x: ps.w - 66, y: ps.h - 52, w: 54, h: 34, legLayout: 'cols-1', title: '图例', hiddenItems: {} });
                else if (tp === 'scalebar') Object.assign(base, { label: '比例尺', x: 16, y: ps.h - 32, w: 48, h: 14 });
                else if (tp === 'north') Object.assign(base, { label: '指北针', x: ps.w - 30, y: 26, w: 15, h: 18, northStyle: 'arrow', color: '#0f172a' });
                else if (tp === 'source') Object.assign(base, { label: '数据来源', x: 14, y: ps.h - 19, w: 150, h: 9, text: '数据来源：公共服务设施 POI 与导入 GeoJSON', fontSize: 9.5, color: '#475569', bold: false, align: 'left', fontFamily: 'inherit', bg: 'transparent' });
                else if (tp === 'text') Object.assign(base, { label: '自定义文本', x: 20, y: 24, w: 68, h: 10, text: '制图人：佘磊 · ' + todayStr(), fontSize: 10.5, color: '#334155', bold: false, align: 'left', fontFamily: 'inherit', bg: 'rgba(255,255,255,0.8)' });
                else if (tp === 'border') Object.assign(base, { label: '图框', x: ly.marginMm, y: ly.marginMm, w: ps.w - ly.marginMm * 2, h: ps.h - ly.marginMm * 2, z: 2, borderStyle: 'solid', borderWidth: 1.5, borderColor: '#334155' });
                else if (tp === 'map') Object.assign(base, { label: '主地图框', x: 12, y: 24, w: ps.w - 24, h: ps.h - 44, z: 10, borderColor: '#64748b', borderWidth: 1 });
                ly.elements.push(base);
                ly.selectedId = id;
                renderAllElements(tp !== 'map');
            });
        });
        if (snapBtn) snapBtn.addEventListener('click', function () {
            ly.snap = !ly.snap;
            snapBtn.classList.toggle('active', ly.snap);
            studio.classList.toggle('no-snap', !ly.snap);
        });
        if (zoomOutBtn) zoomOutBtn.addEventListener('click', function () { ly.zoom = Math.max(0.5, ly.zoom - 0.1); applyPaperZoom(); });
        if (zoomInBtn) zoomInBtn.addEventListener('click', function () { ly.zoom = Math.min(1.5, ly.zoom + 0.1); applyPaperZoom(); });
        if (previewBtn) previewBtn.addEventListener('click', function () { setPreviewMode(!ly.preview); });
        if (exitPreviewBtn) exitPreviewBtn.addEventListener('click', function () { setPreviewMode(false); });
        if (printBtn) printBtn.addEventListener('click', triggerPrintPdf);

        function setMapInteractMode(m) {
            ly.mapMode = (m === 'pan') ? 'pan' : 'edit';
            if (mapModeEditBtn) mapModeEditBtn.classList.toggle('active', ly.mapMode === 'edit');
            if (mapModePanBtn) mapModePanBtn.classList.toggle('active', ly.mapMode === 'pan');
            var mapNode = rootEl.querySelector('[data-ly-type="map"]');
            if (mapNode) mapNode.classList.toggle('map-pan-active', ly.mapMode === 'pan');
            renderPropPanel();
        }
        if (mapModeEditBtn) mapModeEditBtn.addEventListener('click', function () { setMapInteractMode('edit'); });
        if (mapModePanBtn) mapModePanBtn.addEventListener('click', function () { setMapInteractMode('pan'); });
        if (scalePresetSel) scalePresetSel.addEventListener('change', function () {
            var v = Number(this.value);
            if (v > 0) applyTargetScale(v);
        });
        if (fitExtentBtn) fitExtentBtn.addEventListener('click', fitLayoutExtent);
        if (extentModeSel) extentModeSel.addEventListener('change', function () {
            ly.extentMode = this.value || 'current';
            if (rectOpsBox) rectOpsBox.hidden = (ly.extentMode !== 'rect');
            if (polyOpsBox) polyOpsBox.hidden = (ly.extentMode !== 'polygon');
            if (ly.extentMode === 'polygon') fitLayoutExtent();
            updateClipMaskOverlay();
            refreshLegendElements();
        });
        if (drawRectBtn) drawRectBtn.addEventListener('click', function () {
            setMapInteractMode('pan');
            rectDrawing = !rectDrawing;
            drawRectBtn.classList.toggle('active', rectDrawing);
            if (lyMap) {
                if (rectDrawing) lyMap.dragging.disable();
                else lyMap.dragging.enable();
            }
            if (rectDrawing) toast('请在地图框内按住鼠标左键拖拽自定义制图矩形');
        });
        if (polySrcSel) polySrcSel.addEventListener('change', function () {
            ly.polySrcId = this.value;
            var srcs = availablePolygonSources();
            var src = srcs.find(function (s) { return s.id === ly.polySrcId; });
            // 切换为常德中心城区行政边界时默认全选武陵区+鼎城区，其余源默认选首区
            ly.polySelectedIndices = (src && ly.polySrcId === 'builtin:admin_core')
                ? src.features.map(function (_, i) { return i; })
                : [0];
            ly.polyFeatIdx = 0;
            renderPolyFeatSelect();
            fitLayoutExtent();
            updateClipMaskOverlay();
        });
        if (polyFeatSel) polyFeatSel.addEventListener('change', function () {
            var idx = Number(this.value) || 0;
            ly.polyFeatIdx = idx;
            ly.polySelectedIndices = [idx];
            renderPolyFeatSelect();
            fitLayoutExtent();
            updateClipMaskOverlay();
        });
        if (polyFeatListEl) polyFeatListEl.addEventListener('change', function (e) {
            var cb = e.target;
            if (!cb || cb.type !== 'checkbox') return;
            var checked = [];
            Array.prototype.forEach.call(polyFeatListEl.querySelectorAll('input[data-ly-poly-idx]:checked'), function (el) {
                checked.push(Number(el.getAttribute('data-ly-poly-idx')));
            });
            if (!checked.length) {
                cb.checked = true;
                toast('至少保留勾选 1 个目标区域');
                return;
            }
            ly.polySelectedIndices = checked;
            ly.polyFeatIdx = checked[0];
            if (polyFeatSel) polyFeatSel.value = String(checked[0]);
            fitLayoutExtent();
            updateClipMaskOverlay();
        });
        if (polyAllBtn) polyAllBtn.addEventListener('click', function () {
            var srcs = availablePolygonSources();
            var src = srcs.find(function (s) { return s.id === ly.polySrcId; }) || srcs[0];
            if (!src || !src.features.length) return;
            ly.polySelectedIndices = src.features.map(function (_, i) { return i; });
            ly.polyFeatIdx = 0;
            renderPolyFeatSelect();
            fitLayoutExtent();
            updateClipMaskOverlay();
        });
        if (polyOneBtn) polyOneBtn.addEventListener('click', function () {
            ly.polySelectedIndices = [0];
            ly.polyFeatIdx = 0;
            renderPolyFeatSelect();
            fitLayoutExtent();
            updateClipMaskOverlay();
        });
        if (polyImportBtn && polyImportFile) {
            polyImportBtn.addEventListener('click', function () {
                polyImportFile.value = '';
                polyImportFile.click();
            });
            polyImportFile.addEventListener('change', function () {
                var file = this.files && this.files[0];
                if (!file) return;
                var reader = new FileReader();
                reader.onload = function () {
                    try {
                        var raw = String(reader.result || '');
                        var data;
                        try { data = JSON.parse(raw); } catch (e1) {
                            var a = raw.indexOf('{'), b = raw.lastIndexOf('}');
                            if (a >= 0 && b > a) data = JSON.parse(raw.slice(a, b + 1));
                            else throw e1;
                        }
                        var arr = (data && data.type === 'FeatureCollection' && Array.isArray(data.features)) ? data.features
                            : ((data && data.type === 'Feature') ? [data] : (Array.isArray(data) ? data : []));
                        var polys = arr.filter(function (f) {
                            return f && f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon');
                        });
                        if (!polys.length) {
                            toast('所选文件中未找到 Polygon / MultiPolygon 面边界要素', true);
                            return;
                        }
                        var nm = String(file.name || '导入边界').replace(/\.(geojson|json|js)$/i, '').trim().slice(0, 32) || '导入边界';
                        var srcId = 'ly_imp:' + Date.now();
                        importedAdminSources.unshift({
                            id: srcId,
                            label: nm + '（' + polys.length + ' 个区域 · 出图导入）',
                            features: polys
                        });
                        ly.extentMode = 'polygon';
                        ly.polySrcId = srcId;
                        ly.polySelectedIndices = polys.map(function (_, i) { return i; });
                        ly.polyFeatIdx = 0;
                        renderLeftControls();
                        fitLayoutExtent();
                        updateClipMaskOverlay();
                        toast('已导入外部边界「' + nm + '」（共 ' + polys.length + ' 个区域），可自由勾选联合裁剪');
                    } catch (err) {
                        toast('导入边界失败：不是合法的 GeoJSON 文件', true);
                    }
                };
                reader.readAsText(file, 'utf-8');
            });
        }
        if (clipModeSel) clipModeSel.addEventListener('change', function () {
            ly.clipMode = this.value || 'full';
            updateClipMaskOverlay();
        });
        if (basemapSel) basemapSel.addEventListener('change', function () {
            ly.basemapIdx = Number(this.value);
            syncLayoutBasemap();
        });
        if (thematicSel) thematicSel.addEventListener('change', function () {
            ly.thematicMode = this.value || 'plain';
            renderLayoutDataLayers();
        });
        if (layerChecksEl) layerChecksEl.addEventListener('change', function (e) {
            var cb = e.target;
            var k = cb && cb.getAttribute ? cb.getAttribute('data-ly-layer') : null;
            if (!k) return;
            ly.layerIds[k] = !!cb.checked;
            renderLayoutDataLayers();
        });
        if (marginRange) marginRange.addEventListener('input', function () {
            ly.marginMm = Number(this.value) || 8;
            if (marginValEl) marginValEl.textContent = ly.marginMm + ' mm';
            var ps = paperSizeMm();
            var borderEl = ly.elements.find(function (e) { return e.type === 'border'; });
            if (borderEl) {
                borderEl.x = ly.marginMm; borderEl.y = ly.marginMm;
                borderEl.w = ps.w - ly.marginMm * 2; borderEl.h = ps.h - ly.marginMm * 2;
                var n = rootEl.querySelector('[data-ly-id="' + borderEl.id + '"]');
                if (n) applyElBoxStyle(n, borderEl);
            }
        });

        // 右侧元素列表操作
        if (elListEl) elListEl.addEventListener('click', function (e) {
            var row = e.target.closest('[data-ly-pick]');
            if (!row) return;
            var id = row.getAttribute('data-ly-pick');
            var el = ly.elements.find(function (x) { return x.id === id; });
            if (!el) return;
            var actBtn = e.target.closest('[data-ly-act]');
            if (actBtn) {
                var act = actBtn.getAttribute('data-ly-act');
                if (act === 'vis') el.visible = !el.visible;
                else if (act === 'lock') el.locked = !el.locked;
                else if (act === 'top') el.z = Math.max.apply(null, ly.elements.map(function (x) { return x.z || 1; })) + 1;
                else if (act === 'bot') el.z = Math.max(1, Math.min.apply(null, ly.elements.map(function (x) { return x.z || 10; })) - 1);
                else if (act === 'del') {
                    ly.elements = ly.elements.filter(function (x) { return x.id !== id; });
                    if (ly.selectedId === id) ly.selectedId = null;
                    if (el.type === 'map' && lyMap) { try { lyMap.remove(); } catch (err) { } lyMap = null; }
                    renderAllElements(el.type !== 'map');
                    return;
                }
                var n = rootEl.querySelector('[data-ly-id="' + id + '"]');
                if (n) applyElBoxStyle(n, el);
                renderElementList();
                renderPropPanel();
                return;
            }
            ly.selectedId = id;
            ly.elements.forEach(function (x) {
                var n = rootEl.querySelector('[data-ly-id="' + x.id + '"]');
                if (n) n.classList.toggle('selected', x.id === id);
            });
            renderElementList();
            renderPropPanel();
        });

        // 右侧属性面板双向编辑
        if (propPanelEl) propPanelEl.addEventListener('input', function (e) {
            var t = e.target;
            var el = ly.elements.find(function (x) { return x.id === ly.selectedId; });
            if (!el || !t) return;
            var legKey = t.getAttribute('data-ly-leg-item');
            if (legKey) {
                el.hiddenItems = el.hiddenItems || {};
                el.hiddenItems[legKey] = !t.checked;
                var lNode = rootEl.querySelector('[data-ly-id="' + el.id + '"] > .ly-el-inner');
                if (lNode) renderElementContent(el, lNode);
                return;
            }
            var prop = t.getAttribute('data-ly-prop');
            if (!prop) return;
            if (prop === 'x' || prop === 'y' || prop === 'w' || prop === 'h' || prop === 'fontSize' || prop === 'borderWidth') {
                el[prop] = Number(t.value) || el[prop];
            } else if (prop === 'bold') {
                el.bold = (t.value === '1');
            } else {
                el[prop] = t.value;
            }
            var node = rootEl.querySelector('[data-ly-id="' + el.id + '"]');
            if (node) {
                applyElBoxStyle(node, el);
                if (el.type !== 'map') renderElementContent(el, node.querySelector('.ly-el-inner'));
                else if (lyMap) { lyMap.invalidateSize(); updateClipMaskOverlay(); refreshScaleElements(); }
            }
        });
        if (propPanelEl) propPanelEl.addEventListener('change', function (e) {
            if (e.target && (e.target.tagName === 'SELECT' || e.target.type === 'checkbox')) {
                propPanelEl.dispatchEvent(new Event('input', { bubbles: true }));
            }
        });

        // ---- 9. v143：真 600 DPI 离屏矢量原生合成引擎 + PNG pHYs 二进制元数据注入 + 选择性输出与一键复制 ----
        var CRC32_TABLE = (function () {
            var tbl = new Uint32Array(256);
            for (var n = 0; n < 256; n++) {
                var c = n;
                for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
                tbl[n] = c >>> 0;
            }
            return tbl;
        })();
        function crc32Bytes(buf, start, len) {
            var c = 0xffffffff;
            for (var i = 0; i < len; i++) c = CRC32_TABLE[(c ^ buf[start + i]) & 0xff] ^ (c >>> 8);
            return (c ^ 0xffffffff) >>> 0;
        }
        // 在 PNG IHDR 块（8 + 25 = 33 字节）后精准插入 pHYs 块（写入真实物理分辨率，600 DPI = 23622 px/m）
        function injectPngDpi(arrayBuf, dpi) {
            var src = new Uint8Array(arrayBuf);
            if (src.length < 33 || src[0] !== 0x89 || src[1] !== 0x50 || src[2] !== 0x4e || src[3] !== 0x47) return src;
            var ppm = Math.round((dpi || 600) / 0.0254);
            var phys = new Uint8Array(21); // 4(len=9) + 4('pHYs') + 9(data) + 4(crc)
            var dv = new DataView(phys.buffer);
            dv.setUint32(0, 9);
            phys[4] = 0x70; phys[5] = 0x48; phys[6] = 0x59; phys[7] = 0x73; // 'pHYs'
            dv.setUint32(8, ppm);
            dv.setUint32(12, ppm);
            phys[16] = 1; // unit = meter
            dv.setUint32(17, crc32Bytes(phys, 4, 13));
            var out = new Uint8Array(src.length + phys.length);
            out.set(src.subarray(0, 33), 0);
            out.set(phys, 33);
            out.set(src.subarray(33), 33 + phys.length);
            return out;
        }

        function drawNorthVector(ctx, style, color, x, y, w, h) {
            ctx.save();
            ctx.translate(x, y);
            var sx = w / 60, sy = h / 72;
            ctx.scale(sx, sy);
            ctx.fillStyle = color;
            ctx.strokeStyle = color;
            ctx.font = '800 14px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('N', 30, 10);
            if (style === 'compass') {
                ctx.lineWidth = 1.6;
                ctx.beginPath(); ctx.arc(30, 43, 21, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(30, 22); ctx.lineTo(36, 43); ctx.lineTo(30, 39); ctx.closePath(); ctx.fill();
                ctx.beginPath(); ctx.moveTo(30, 22); ctx.lineTo(24, 43); ctx.lineTo(30, 39); ctx.closePath(); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(30, 64); ctx.lineTo(36, 43); ctx.lineTo(30, 47); ctx.closePath(); ctx.stroke();
                ctx.globalAlpha = 0.35;
                ctx.beginPath(); ctx.moveTo(30, 64); ctx.lineTo(24, 43); ctx.lineTo(30, 47); ctx.closePath(); ctx.fill();
            } else if (style === 'minimal') {
                ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
                ctx.beginPath(); ctx.moveTo(30, 22); ctx.lineTo(30, 64); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(20, 34); ctx.lineTo(30, 22); ctx.lineTo(40, 34); ctx.stroke();
            } else {
                ctx.lineWidth = 1.8;
                ctx.beginPath(); ctx.moveTo(30, 20); ctx.lineTo(42, 62); ctx.lineTo(30, 52); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath(); ctx.moveTo(30, 20); ctx.lineTo(18, 62); ctx.lineTo(30, 52); ctx.closePath(); ctx.fill(); ctx.stroke();
            }
            ctx.restore();
        }

        function renderLayoutToCanvas(opts) {
            opts = opts || {};
            var reqDpi = Number(opts.dpi) || 600;
            var dpi = reqDpi;
            var scope = opts.scope || 'page'; // 'page' | 'map' | 'custom'
            var transparent = !!opts.transparent && (opts.format === 'image/png');
            var ps = paperSizeMm();
            var mapObj = ly.elements.find(function (e) { return e.type === 'map'; });

            var originXMm = 0, originYMm = 0, outWMm = ps.w, outHMm = ps.h;
            if (scope === 'map' && mapObj) {
                originXMm = mapObj.x; originYMm = mapObj.y; outWMm = mapObj.w; outHMm = mapObj.h;
            }
            // v144：移动端 / Safari 画布像素硬上限保护（防止 >1677万像素导致静默空白或崩溃）
            var isMobileOrSafari = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '') ||
                (/^((?!chrome|android).)*safari/i.test(navigator.userAgent || ''));
            var maxAreaPx = isMobileOrSafari ? 15500000 : 42000000;
            var pxPerMm = dpi / 25.4;
            var cw = Math.max(16, Math.round(outWMm * pxPerMm));
            var ch = Math.max(16, Math.round(outHMm * pxPerMm));
            var downgraded = false;
            if (cw * ch > maxAreaPx) {
                var scaleDown = Math.sqrt(maxAreaPx / (cw * ch));
                dpi = Math.max(150, Math.floor(dpi * scaleDown));
                pxPerMm = dpi / 25.4;
                cw = Math.max(16, Math.round(outWMm * pxPerMm));
                ch = Math.max(16, Math.round(outHMm * pxPerMm));
                downgraded = true;
            }
            var k = pxPerMm / MM_TO_PX; // 相对 96dpi 屏幕像素的矢量高清倍率（600 DPI 时 k = 6.25）
            var canvas = document.createElement('canvas');
            canvas.width = cw; canvas.height = ch;
            var ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('浏览器显存不足，无法创建 ' + cw + '×' + ch + ' 画布，请降低 DPI 重试');
            if (!transparent) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, cw, ch);
            }

            var includeIds = opts.includeIds || null;
            var els = ly.elements.slice().sort(function (a, b) { return (a.z || 0) - (b.z || 0); }).filter(function (el) {
                if (!el.visible) return false;
                if (scope === 'map') return el.type === 'map';
                if (scope === 'custom' && includeIds) return !!includeIds[el.id];
                return true;
            });

            var corsSkipped = false;
            els.forEach(function (el) {
                var ex = (el.x - originXMm) * pxPerMm;
                var ey = (el.y - originYMm) * pxPerMm;
                var ew = el.w * pxPerMm;
                var eh = el.h * pxPerMm;

                if (el.type === 'border') {
                    ctx.save();
                    ctx.strokeStyle = el.borderColor || '#334155';
                    var bw = Math.max(1, (el.borderWidth || 1.5) * k);
                    if (el.borderStyle === 'double') {
                        ctx.lineWidth = Math.max(1, bw * 0.42);
                        ctx.strokeRect(ex + bw * 0.25, ey + bw * 0.25, ew - bw * 0.5, eh - bw * 0.5);
                        var gap = Math.max(2 * k, bw * 1.15);
                        ctx.strokeRect(ex + gap, ey + gap, ew - gap * 2, eh - gap * 2);
                    } else {
                        ctx.lineWidth = bw;
                        ctx.strokeRect(ex + bw / 2, ey + bw / 2, ew - bw, eh - bw);
                    }
                    ctx.restore();
                    return;
                }

                if (el.type === 'map' && lyMap) {
                    ctx.save();
                    ctx.beginPath(); ctx.rect(ex, ey, ew, eh); ctx.clip();
                    ctx.fillStyle = '#f8fafc';
                    ctx.fillRect(ex, ey, ew, eh);

                    var sz = lyMap.getSize();
                    var sx = ew / (sz.x || 1), sy = eh / (sz.y || 1);

                    // 1) 合规绘制已加载且支持 CORS 的底图瓦片（未开放 CORS 时安全跳过不污染整图）
                    if (ly.basemapIdx >= 0) {
                        var mapDom = lyMap.getContainer();
                        var mapRect = mapDom.getBoundingClientRect();
                        var tiles = mapDom.querySelectorAll('img.leaflet-tile-loaded');
                        for (var ti = 0; ti < tiles.length; ti++) {
                            var img = tiles[ti];
                            if (!img.complete || !img.naturalWidth) continue;
                            try {
                                // 先用 1x1 临时画布探测是否跨域污染，严禁污染主 600DPI 画布
                                var probe = document.createElement('canvas'); probe.width = probe.height = 1;
                                var pctx = probe.getContext('2d');
                                pctx.drawImage(img, 0, 0, 1, 1);
                                pctx.getImageData(0, 0, 1, 1);
                                var tr = img.getBoundingClientRect();
                                var tx = ex + ((tr.left - mapRect.left) / (mapRect.width || 1)) * ew;
                                var ty = ey + ((tr.top - mapRect.top) / (mapRect.height || 1)) * eh;
                                var tw = (tr.width / (mapRect.width || 1)) * ew;
                                var th = (tr.height / (mapRect.height || 1)) * eh;
                                ctx.drawImage(img, tx, ty, tw, th);
                            } catch (eCors) {
                                corsSkipped = true;
                            }
                        }
                    }

                    // 2) 高 DPI 原生矢量绘制业务图层（区域汇总分级 / 热力 / 道路 / 面 / 点）
                    var layers = availableDataLayers().filter(function (l) { return ly.layerIds[l.id]; });
                    if (ly.thematicMode === 'zone' && window.__zoneSum && window.__zoneSum.getState) {
                        var zSt = window.__zoneSum.getState();
                        if (zSt.hasResult && zSt.result) {
                            var maxT = Math.max.apply(null, zSt.result.rows.map(function (r) { return r.total; }).concat([1]));
                            var zOpts = window.__zoneSum.getPolygonLayerOptions();
                            var allFeats = [];
                            zOpts.forEach(function (o) { (o.features || []).forEach(function (f) { allFeats.push(f); }); });
                            var stops = ['#cde2d6', '#8ab8a8', '#3d8b7d', '#1f5f5b'];
                            zSt.result.rows.forEach(function (row) {
                                var feat = allFeats.find(function (f) { return String(f.id) === row.zoneId || (f.properties && f.properties.name === row.name); });
                                if (!feat || !feat.geometry) return;
                                var polys = feat.geometry.type === 'MultiPolygon' ? feat.geometry.coordinates : [feat.geometry.coordinates];
                                var ratio = row.total / maxT;
                                var zBrks = zSt.result.breaks;
                                var zIdx = (zBrks && zBrks.length >= 3)
                                    ? (row.total <= zBrks[0] ? 0 : (row.total <= zBrks[1] ? 1 : (row.total <= zBrks[2] ? 2 : 3)))
                                    : (ratio <= 0.25 ? 0 : (ratio <= 0.55 ? 1 : (ratio <= 0.82 ? 2 : 3)));
                                var col = row.total === 0 ? '#f5f0e6' : stops[zIdx];
                                ctx.save();
                                ctx.beginPath();
                                polys.forEach(function (rings) {
                                    rings.forEach(function (rg) {
                                        rg.forEach(function (c, i) {
                                            var p = lyMap.latLngToContainerPoint(lyToCoord(c));
                                            if (i === 0) ctx.moveTo(ex + p.x * sx, ey + p.y * sy);
                                            else ctx.lineTo(ex + p.x * sx, ey + p.y * sy);
                                        });
                                        ctx.closePath();
                                    });
                                });
                                ctx.fillStyle = col;
                                ctx.globalAlpha = row.total === 0 ? 0.14 : (0.28 + ratio * 0.34);
                                ctx.fill('evenodd');
                                ctx.globalAlpha = 0.85;
                                ctx.strokeStyle = '#1f5f5b';
                                ctx.lineWidth = 1.5 * k;
                                ctx.stroke();
                                ctx.restore();
                            });
                        }
                    }

                    if (ly.thematicMode === 'heat' && lyHeatCanvas && lyHeatCanvas.width > 0) {
                        ctx.save(); ctx.globalAlpha = 0.85;
                        ctx.drawImage(lyHeatCanvas, ex, ey, ew, eh);
                        ctx.restore();
                    }

                    layers.forEach(function (l) {
                        if (l.geomType === 'poly') {
                            ctx.save();
                            ctx.strokeStyle = l.color; ctx.fillStyle = l.color; ctx.lineWidth = 1.6 * k;
                            l.features.forEach(function (f) {
                                var pts = cfCoordList(f);
                                if (pts.length < 3) return;
                                ctx.beginPath();
                                pts.forEach(function (c, i) {
                                    var p = lyMap.latLngToContainerPoint(lyToCoord(c));
                                    if (i === 0) ctx.moveTo(ex + p.x * sx, ey + p.y * sy);
                                    else ctx.lineTo(ex + p.x * sx, ey + p.y * sy);
                                });
                                ctx.closePath();
                                ctx.globalAlpha = 0.16; ctx.fill();
                                ctx.globalAlpha = 0.88; ctx.stroke();
                            });
                            ctx.restore();
                        } else if (l.geomType === 'line') {
                            ctx.save();
                            ctx.strokeStyle = l.color; ctx.lineWidth = 2.6 * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.88;
                            l.features.forEach(function (f) {
                                var pts = cfCoordList(f);
                                if (pts.length < 2) return;
                                ctx.beginPath();
                                pts.forEach(function (c, i) {
                                    var p = lyMap.latLngToContainerPoint(lyToCoord(c));
                                    if (i === 0) ctx.moveTo(ex + p.x * sx, ey + p.y * sy);
                                    else ctx.lineTo(ex + p.x * sx, ey + p.y * sy);
                                });
                                ctx.stroke();
                            });
                            ctx.restore();
                        } else if (l.geomType === 'point' && ly.thematicMode !== 'heat') {
                            ctx.save();
                            var pr = 4.2 * k;
                            ctx.fillStyle = l.color; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2 * k;
                            l.features.forEach(function (f) {
                                var c = f.geometry && f.geometry.coordinates;
                                if (!Array.isArray(c)) return;
                                var p = lyMap.latLngToContainerPoint(lyToCoord(c));
                                var px = ex + p.x * sx, py = ey + p.y * sy;
                                if (px < ex - pr || px > ex + ew + pr || py < ey - pr || py > ey + eh + pr) return;
                                ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                            });
                            ctx.restore();
                        }
                    });

                    // 3) 高 DPI 真实几何边界裁剪（Clip）/ 淡化（Mask）与行政边界描边（支持多区域联合）
                    var clipList = activeClipFeatures();
                    if (clipList.length) {
                        if (ly.clipMode === 'clip' || ly.clipMode === 'mask') {
                            ctx.save();
                            ctx.beginPath();
                            ctx.rect(ex - 2, ey - 2, ew + 4, eh + 4);
                            clipList.forEach(function (clipF) {
                                if (!clipF || !clipF.geometry) return;
                                var polys = clipF.geometry.type === 'MultiPolygon' ? clipF.geometry.coordinates : [clipF.geometry.coordinates];
                                polys.forEach(function (rings) {
                                    rings.forEach(function (rg) {
                                        rg.forEach(function (c, i) {
                                            var p = lyMap.latLngToContainerPoint(lyToCoord(c));
                                            if (i === 0) ctx.moveTo(ex + p.x * sx, ey + p.y * sy);
                                            else ctx.lineTo(ex + p.x * sx, ey + p.y * sy);
                                        });
                                        ctx.closePath();
                                    });
                                });
                            });
                            ctx.fillStyle = ly.clipMode === 'clip' ? '#ffffff' : 'rgba(255,255,255,0.72)';
                            ctx.fill('evenodd');
                            ctx.restore();
                        }
                        ctx.save();
                        ctx.beginPath();
                        clipList.forEach(function (clipF) {
                            if (!clipF || !clipF.geometry) return;
                            var polys = clipF.geometry.type === 'MultiPolygon' ? clipF.geometry.coordinates : [clipF.geometry.coordinates];
                            polys.forEach(function (rings) {
                                rings.forEach(function (rg) {
                                    rg.forEach(function (c, i) {
                                        var p = lyMap.latLngToContainerPoint(lyToCoord(c));
                                        if (i === 0) ctx.moveTo(ex + p.x * sx, ey + p.y * sy);
                                        else ctx.lineTo(ex + p.x * sx, ey + p.y * sy);
                                    });
                                    ctx.closePath();
                                });
                            });
                        });
                        ctx.strokeStyle = '#be185d'; ctx.lineWidth = 2.2 * k; ctx.lineJoin = 'round';
                        ctx.stroke();
                        ctx.restore();
                    }

                    ctx.restore();
                    // 地图框外边线
                    ctx.save();
                    ctx.strokeStyle = el.borderColor || '#64748b';
                    ctx.lineWidth = Math.max(1, (el.borderWidth || 1) * k);
                    ctx.strokeRect(ex, ey, ew, eh);
                    ctx.restore();
                    return;
                }

                if (el.type === 'title' || el.type === 'source' || el.type === 'text') {
                    ctx.save();
                    if (el.bg && el.bg !== 'transparent') {
                        ctx.fillStyle = el.bg; ctx.fillRect(ex, ey, ew, eh);
                    }
                    var fs = (el.fontSize || 12) * k;
                    var ff = (el.fontFamily && el.fontFamily !== 'inherit') ? el.fontFamily : '"Noto Sans SC", "Microsoft YaHei", sans-serif';
                    ctx.font = (el.bold ? '700 ' : '400 ') + fs.toFixed(1) + 'px ' + ff;
                    ctx.fillStyle = el.color || '#0f172a';
                    ctx.textBaseline = 'middle';
                    var tx = ex + 6 * k;
                    if (el.align === 'center') { ctx.textAlign = 'center'; tx = ex + ew / 2; }
                    else if (el.align === 'right') { ctx.textAlign = 'right'; tx = ex + ew - 6 * k; }
                    else { ctx.textAlign = 'left'; }
                    ctx.fillText(String(el.text || ''), tx, ey + eh / 2, ew - 10 * k);
                    ctx.restore();
                    return;
                }

                if (el.type === 'north') {
                    ctx.save();
                    ctx.fillStyle = 'rgba(255,255,255,0.85)';
                    ctx.fillRect(ex, ey, ew, eh);
                    drawNorthVector(ctx, el.northStyle || 'arrow', el.color || '#0f172a', ex + ew * 0.08, ey + eh * 0.05, ew * 0.84, eh * 0.9);
                    ctx.restore();
                    return;
                }

                if (el.type === 'scalebar') {
                    var sc = computeRealScale();
                    ctx.save();
                    ctx.fillStyle = 'rgba(255,255,255,0.92)';
                    ctx.strokeStyle = 'rgba(148,163,184,0.45)';
                    ctx.lineWidth = 1 * k;
                    ctx.fillRect(ex, ey, ew, eh); ctx.strokeRect(ex, ey, ew, eh);
                    ctx.fillStyle = '#0f172a';
                    ctx.font = '700 ' + (10 * k).toFixed(1) + 'px sans-serif';
                    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillText('1 : ' + sc.denom.toLocaleString(), ex + ew / 2, ey + eh * 0.24);
                    var barW = Math.min(ew - 12 * k, sc.barMm * pxPerMm);
                    var barH = Math.max(3, 5.5 * k);
                    var bx = ex + (ew - barW) / 2, by = ey + eh * 0.48;
                    var segW = barW / sc.segs;
                    for (var si = 0; si < sc.segs; si++) {
                        ctx.fillStyle = (si % 2 === 0) ? '#0f172a' : '#ffffff';
                        ctx.fillRect(bx + si * segW, by, segW, barH);
                    }
                    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1 * k;
                    ctx.strokeRect(bx, by, barW, barH);
                    ctx.fillStyle = '#334155';
                    ctx.font = (9.5 * k).toFixed(1) + 'px sans-serif';
                    ctx.textAlign = 'left'; ctx.fillText('0', bx, by + barH + 7 * k);
                    ctx.textAlign = 'right'; ctx.fillText(sc.label, bx + barW, by + barH + 7 * k);
                    ctx.restore();
                    return;
                }

                if (el.type === 'legend') {
                    var legItems = computeLegendItems().filter(function (it) { return !(el.hiddenItems && el.hiddenItems[it.key]); });
                    ctx.save();
                    ctx.beginPath(); ctx.rect(ex, ey, ew, eh); ctx.clip();
                    ctx.fillStyle = 'rgba(255,255,255,0.94)';
                    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1 * k;
                    ctx.fillRect(ex, ey, ew, eh); ctx.strokeRect(ex, ey, ew, eh);
                    var pad = 6 * k;
                    ctx.fillStyle = '#0f172a';
                    ctx.font = '700 ' + (11 * k).toFixed(1) + 'px "Noto Sans SC", sans-serif';
                    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
                    ctx.fillText(el.title || '图例', ex + pad, ey + pad);
                    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1 * k;
                    ctx.beginPath(); ctx.moveTo(ex + pad, ey + pad + 14 * k); ctx.lineTo(ex + ew - pad, ey + pad + 14 * k); ctx.stroke();

                    var cols = el.legLayout === 'cols-2' ? 2 : (el.legLayout === 'row-h' ? Math.max(1, Math.min(4, legItems.length)) : 1);
                    var colW = (ew - pad * 2) / cols;
                    var rowH = 14 * k;
                    var startY = ey + pad + 19 * k;
                    ctx.font = (10 * k).toFixed(1) + 'px "Noto Sans SC", sans-serif';
                    ctx.textBaseline = 'middle';
                    legItems.forEach(function (it, idx) {
                        var cIdx = idx % cols, rIdx = Math.floor(idx / cols);
                        var ix = ex + pad + cIdx * colW, iy = startY + rIdx * rowH + rowH * 0.4;
                        if (iy > ey + eh - pad) return;
                        if (it.kind === 'line') {
                            ctx.strokeStyle = it.color; ctx.lineWidth = 2.6 * k;
                            ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ix + 12 * k, iy); ctx.stroke();
                        } else if (it.kind === 'poly') {
                            ctx.fillStyle = it.color + '33'; ctx.strokeStyle = it.color; ctx.lineWidth = 1.2 * k;
                            ctx.fillRect(ix, iy - 4 * k, 11 * k, 8 * k); ctx.strokeRect(ix, iy - 4 * k, 11 * k, 8 * k);
                        } else if (it.kind === 'ramp') {
                            var rg = ctx.createLinearGradient(ix, iy, ix + 16 * k, iy);
                            rg.addColorStop(0, '#3b82f6'); rg.addColorStop(0.5, '#22c55e'); rg.addColorStop(1, '#ef4444');
                            ctx.fillStyle = rg; ctx.fillRect(ix, iy - 3 * k, 16 * k, 6 * k);
                        } else {
                            ctx.fillStyle = it.color; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1 * k;
                            ctx.beginPath(); ctx.arc(ix + 5 * k, iy, 4 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                        }
                        ctx.fillStyle = '#1e293b';
                        ctx.fillText(it.label, ix + (it.kind === 'ramp' ? 20 : 16) * k, iy, colW - 20 * k);
                    });
                    ctx.restore();
                }
            });

            return { canvas: canvas, width: cw, height: ch, dpi: dpi, downgraded: downgraded, corsSkipped: corsSkipped };
        }

        function buildImageBlob(opts) {
            return new Promise(function (resolve, reject) {
                var fmt = opts.format || 'image/png';
                var rendered;
                try {
                    rendered = renderLayoutToCanvas(opts);
                } catch (eRender) {
                    reject(eRender);
                    return;
                }
                var c = rendered.canvas;
                c.toBlob(function (blob) {
                    // 立即释放 600 DPI 离屏大画布内存（防死机门禁）
                    c.width = 0; c.height = 0;
                    if (!blob) { reject(new Error('画布生成图片失败')); return; }
                    if (fmt === 'image/png') {
                        blob.arrayBuffer().then(function (ab) {
                            var withDpi = injectPngDpi(ab, rendered.dpi);
                            resolve({
                                blob: new Blob([withDpi], { type: 'image/png' }),
                                width: rendered.width, height: rendered.height,
                                dpi: rendered.dpi, downgraded: rendered.downgraded, corsSkipped: rendered.corsSkipped
                            });
                        }).catch(reject);
                    } else {
                        resolve({
                            blob: blob, width: rendered.width, height: rendered.height,
                            dpi: rendered.dpi, downgraded: rendered.downgraded, corsSkipped: rendered.corsSkipped
                        });
                    }
                }, fmt, fmt === 'image/png' ? undefined : 0.96);
            });
        }

        function updateImgModalMeta() {
            if (!imgMetaEl) return;
            var dpi = Number(imgDpiSel ? imgDpiSel.value : 600) || 600;
            var scope = imgScopeSel ? imgScopeSel.value : 'page';
            var fmt = imgFmtSel ? imgFmtSel.value : 'image/png';
            var pxPerMm = dpi / 25.4;
            var ps = paperSizeMm();
            var mapObj = ly.elements.find(function (e) { return e.type === 'map'; });
            var wMm = (scope === 'map' && mapObj) ? mapObj.w : ps.w;
            var hMm = (scope === 'map' && mapObj) ? mapObj.h : ps.h;
            var pw = Math.round(wMm * pxPerMm), ph = Math.round(hMm * pxPerMm);
            if (imgElWrap) imgElWrap.hidden = (scope !== 'custom');
            if (imgTransWrap) imgTransWrap.style.display = (fmt === 'image/png') ? '' : 'none';
            imgMetaEl.textContent = '预计输出尺寸：' + pw + ' × ' + ph + ' px' +
                (fmt === 'image/png' ? ('（真 ' + dpi + ' DPI 物理分辨率将写入 PNG 文件头）') : ('（' + dpi + ' DPI）'));
        }
        var imgStatusEl = document.getElementById('ly-img-status');
        function setImgStatus(msg, kind) {
            if (!imgStatusEl) return;
            if (!msg) {
                imgStatusEl.hidden = true;
                imgStatusEl.textContent = '';
                imgStatusEl.className = 'ly-img-status';
                return;
            }
            imgStatusEl.textContent = msg;
            imgStatusEl.className = 'ly-img-status' + (kind === 'ok' ? ' is-ok' : (kind === 'err' ? ' is-err' : ''));
            imgStatusEl.hidden = false;
        }
        function openImgModal() {
            if (!imgModalBg) return;
            var titleEl = ly.elements.find(function (e) { return e.type === 'title'; });
            var baseNm = String((titleEl && titleEl.text) || inferDefaultTitle()).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
            var dpi = Number(imgDpiSel ? imgDpiSel.value : 600) || 600;
            if (imgNameInp) imgNameInp.value = baseNm + '_' + dpi + 'dpi';
            if (imgElList) {
                imgElList.innerHTML = ly.elements.filter(function (e) { return e.visible; }).map(function (e) {
                    return '<label class="ly-chk-row"><input type="checkbox" data-ly-exp-el="' + esc(e.id) + '" checked><span>' + esc(e.label) + '</span></label>';
                }).join('');
            }
            setImgStatus('');
            updateImgModalMeta();
            imgModalBg.hidden = false;
        }
        function closeImgModal() {
            if (imgModalBg) imgModalBg.hidden = true;
        }
        function collectImgExportOpts(forcePng) {
            var scope = imgScopeSel ? imgScopeSel.value : 'page';
            var includeIds = {};
            if (scope === 'custom' && imgElList) {
                Array.prototype.forEach.call(imgElList.querySelectorAll('input[data-ly-exp-el]:checked'), function (cb) {
                    includeIds[cb.getAttribute('data-ly-exp-el')] = true;
                });
            }
            return {
                dpi: Number(imgDpiSel ? imgDpiSel.value : 600) || 600,
                scope: scope,
                includeIds: includeIds,
                format: forcePng ? 'image/png' : (imgFmtSel ? imgFmtSel.value : 'image/png'),
                transparent: !!(imgTransChk && imgTransChk.checked)
            };
        }

        if (exportImgBtn) exportImgBtn.addEventListener('click', openImgModal);
        if (imgCloseBtn) imgCloseBtn.addEventListener('click', closeImgModal);
        if (imgModalBg) imgModalBg.addEventListener('click', function (e) { if (e.target === imgModalBg) closeImgModal(); });
        if (imgScopeSel) imgScopeSel.addEventListener('change', updateImgModalMeta);
        if (imgDpiSel) imgDpiSel.addEventListener('change', function () {
            if (imgNameInp && /_\d+dpi$/i.test(imgNameInp.value)) {
                imgNameInp.value = imgNameInp.value.replace(/_\d+dpi$/i, '_' + this.value + 'dpi');
            }
            updateImgModalMeta();
        });
        if (imgFmtSel) imgFmtSel.addEventListener('change', updateImgModalMeta);
        if (imgDownloadBtn) imgDownloadBtn.addEventListener('click', function () {
            var opts = collectImgExportOpts(false);
            imgDownloadBtn.disabled = true;
            imgDownloadBtn.textContent = '生成中…';
            setImgStatus('正在离屏高清渲染（' + opts.dpi + ' DPI），请稍候…');
            setTimeout(function () {
                buildImageBlob(opts).then(function (res) {
                    var ext = opts.format === 'image/jpeg' ? '.jpg' : (opts.format === 'image/webp' ? '.webp' : '.png');
                    var fname = (String(imgNameInp ? imgNameInp.value : '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\.(png|jpe?g|webp)$/i, '').trim() || ('专题地图_' + res.dpi + 'dpi')) + ext;
                    var a = document.createElement('a');
                    a.href = URL.createObjectURL(res.blob); a.download = fname;
                    document.body.appendChild(a); a.click(); a.remove();
                    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
                    var msg = '已导出 ' + res.width + '×' + res.height + ' px（' + res.dpi + ' DPI）' +
                        (res.downgraded ? '（已按设备显存上限自动安全降档）' : '') +
                        (res.corsSkipped ? '；当前底图未开放跨域，已自动使用矢量专题成图（切 OSM/无底图可完整合成底图）' : '');
                    setImgStatus(msg, 'ok');
                    closeImgModal();
                    toast(msg);
                }).catch(function (err) {
                    var errMsg = '导出失败：' + (err && err.message ? err.message : err);
                    setImgStatus(errMsg, 'err');
                    toast(errMsg, true);
                }).finally(function () {
                    imgDownloadBtn.disabled = false;
                    imgDownloadBtn.textContent = '下载高清图片';
                });
            }, 30);
        });
        if (imgCopyBtn) imgCopyBtn.addEventListener('click', function () {
            var secureOk = (typeof window.isSecureContext === 'undefined') ? true : !!window.isSecureContext;
            if (!secureOk || !navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof window.ClipboardItem === 'undefined') {
                var unsupMsg = '当前打开方式不支持图片剪贴板写入（需 HTTPS 或 localhost/127.0.0.1，file:// 双击打开会被浏览器拦截），请点击「下载高清图片」';
                setImgStatus(unsupMsg, 'err');
                toast(unsupMsg, true);
                return;
            }
            var opts = collectImgExportOpts(true); // 剪贴板强制无损 PNG
            imgCopyBtn.disabled = true;
            imgCopyBtn.textContent = '复制中…';
            setImgStatus('正在生成 ' + opts.dpi + ' DPI 无损 PNG 并写入剪贴板…');

            // v144 关键修复：严禁在 setTimeout 后再调 clipboard.write，必须在点击同步调用栈内直接传入 Promise<Blob>
            // 给 ClipboardItem，否则浏览器 User Activation 瞬态授权过期会直接抛 NotAllowedError。
            var metaHolder = null;
            var writeOnce = function (targetOpts) {
                var blobPromise = buildImageBlob(targetOpts).then(function (res) {
                    metaHolder = res;
                    return res.blob;
                });
                return navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blobPromise })]);
            };

            writeOnce(opts).then(function () {
                var res = metaHolder || { width: 0, height: 0, dpi: opts.dpi };
                var okMsg = '✓ 已复制无损 PNG（' + res.width + '×' + res.height + ' px · ' + res.dpi + ' DPI）到剪贴板，可直接 Ctrl+V 粘贴到 Word / PPT / 微信' +
                    (res.corsSkipped ? '（当前底图未开放跨域，已导出矢量专题成图）' : '');
                setImgStatus(okMsg, 'ok');
                toast(okMsg);
            }).catch(function (err) {
                // 若 600 DPI 因系统剪贴板体积限制被拒，自动降档 300 DPI 再试一次
                if (opts.dpi > 300) {
                    setImgStatus('600 DPI 图片体积超出系统剪贴板上限，正在自动切换 300 DPI 重新复制…');
                    var fallbackOpts = Object.assign({}, opts, { dpi: 300 });
                    return writeOnce(fallbackOpts).then(function () {
                        var res = metaHolder || { width: 0, height: 0, dpi: 300 };
                        var okMsg = '✓ 已自动降档复制无损 PNG（' + res.width + '×' + res.height + ' px · 300 DPI）到剪贴板，可直接 Ctrl+V 粘贴（如需 600 DPI 请点「下载高清图片」）';
                        setImgStatus(okMsg, 'ok');
                        toast(okMsg);
                    });
                }
                throw err;
            }).catch(function (err) {
                var reason = (err && err.message) ? err.message : String(err || '未知错误');
                var failMsg = '复制失败（' + reason + '）：请确认浏览器已授予剪贴板权限，或直接点击「下载高清图片」';
                setImgStatus(failMsg, 'err');
                toast(failMsg, true);
            }).finally(function () {
                imgCopyBtn.disabled = false;
                imgCopyBtn.textContent = '复制到剪贴板';
            });
        });

        window.__layoutStudio = {
            open: openStudio,
            close: closeStudio,
            openImgModal: openImgModal,
            buildImageBlob: buildImageBlob,
            refreshPolygonSources: function () {
                if (ly.open) {
                    renderLeftControls();
                    updateClipMaskOverlay();
                }
            },
            handleEsc: function () {
                if (imgModalBg && !imgModalBg.hidden) { closeImgModal(); return; }
                if (ly.preview) setPreviewMode(false); else closeStudio();
            },
            setOrient: applyPaperOrient,
            setTemplate: function (tpl) {
                ly.template = tpl || 'clean';
                if (templateSel) templateSel.value = ly.template;
                ly.elements = buildTemplateElements(ly.template);
                renderAllElements(false);
            },
            setMapMode: setMapInteractMode,
            setPolygonClip: function (srcId, featIdx, clipMode) {
                ly.extentMode = 'polygon';
                ly.polySrcId = srcId || ly.polySrcId;
                ly.polyFeatIdx = featIdx || 0;
                ly.clipMode = clipMode || 'clip';
                renderLeftControls();
                fitLayoutExtent();
                updateClipMaskOverlay();
                refreshLegendElements();
            },
            setThematic: function (m) {
                ly.thematicMode = m || 'plain';
                if (thematicSel) thematicSel.value = ly.thematicMode;
                renderLayoutDataLayers();
            },
            setPreview: setPreviewMode,
            setZoom: function (z) { ly.zoom = Math.max(0.5, Math.min(1.5, z)); applyPaperZoom(); },
            getState: function () {
                return {
                    open: ly.open,
                    orient: ly.orient,
                    zoom: ly.zoom,
                    preview: ly.preview,
                    mapMode: ly.mapMode,
                    extentMode: ly.extentMode,
                    clipMode: ly.clipMode,
                    thematicMode: ly.thematicMode,
                    scaleDenom: ly.lastScaleDenom,
                    elementCount: ly.elements.length,
                    clipSvgPaths: lyClipSvg ? lyClipSvg.querySelectorAll('path').length : 0,
                    elements: ly.elements.map(function (e) { return { id: e.id, type: e.type, x: e.x, y: e.y, w: e.w, h: e.h, visible: e.visible, locked: e.locked }; })
                };
            }
        };
    })();

    // ---------------- 14. 启动 ----------------
    loadGoneLayers();
    loadGonePois();
    // v116 挑战 2 / 挑战 5：图层顺序记忆 + 折叠记忆 + 拖拽绑定
    applyLayerOrder();
    bindLayerDrag();
    initLayerFold();
    applyPack(themeState.pack);
    if (themeState.on) document.getElementById('petal-wrap').classList.add('on');
    syncSetToggles();
    var loaders = GEO_KEYS.map(function (k) {
        return fetchOrEmbed(k).then(function () {
            layerState[k].data = (DATA[k] && DATA[k].features) || [];
        });
    });
    Promise.all(loaders).then(function () {
        // v116：把历史上整层删除过的图层保持为空，再统一重建
        applyGoneLayers();
        // v117b：再把历史上单点删除过的点位过滤掉（整层删除优先）
        applyGonePois();
        renderBuiltinDelBtns();
        renderRestoreBtn();
        renderPoiRestoreBtn();
        var rBtn = document.getElementById('btn-layer-restore');
        if (rBtn) rBtn.addEventListener('click', restoreGoneLayers);
        var pBtn = document.getElementById('btn-poi-restore');
        if (pBtn) pBtn.addEventListener('click', restoreGonePois);
        buildSearchIndex();
        refreshAllLayers();
        if (typeof syncLayerActions === 'function') syncLayerActions();
        try { if (window.__attrTable && window.__attrTable.syncLive) window.__attrTable.syncLive(); } catch (e) { }
        fitDataView();
        map.invalidateSize();
        console.log('常德市城市公共服务WebGIS系统（Leaflet + OpenStreetMap）初始化完成');
    });
})();


// ================= v123：地图交互期背景模糊降载 =================
// 不依赖 map 实例（它是主 IIFE 的局部变量）：直接吃 Leaflet 加到 body 上的 leaflet-dragging，
// 松手后留 240ms 缓冲（Leaflet 的惯性滑动仍在跑，立即恢复会再逐帧重采样）。
(function () {
    if (!window.MutationObserver) return;
    var busyT = null, was = false;
    function on() {
        if (busyT) { clearTimeout(busyT); busyT = null; }
        document.body.classList.add('nav-busy');
    }
    function off() {
        if (busyT) clearTimeout(busyT);
        busyT = setTimeout(function () {
            document.body.classList.remove('nav-busy');
            busyT = null;
        }, 240);
    }
    var mo = new MutationObserver(function () {
        var now = document.body.classList.contains('leaflet-dragging');
        if (now === was) return;
        was = now;
        if (now) { on(); } else { off(); }
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();

// ================= v93：卡片/面板过渡动画减负（v129 修订：点击触发已移除） =================
// 历史机制：点击面板任意位置时给面板加 .anim-nobf，340ms 内移除 backdrop-filter/光晕，动画退化为纯
// transform/opacity 合成。v108 已移除 jelly 弹跳，开/关动画只剩 opacity/transform，逐帧重算 backdrop
// 压力很小；而点击瞬间剥离磨砂正是用户反馈的「点设置卡片透明度/模糊感跳变」来源。v129 起移除点击捕获
// v145：悬浮球 3 分类 Tab 切换与持久化（视图 / 分析 / 工具，展开高度直降 ~60%）
(function () {
    var fab = document.getElementById('fab');
    var tabsBox = document.getElementById('fab-tabs');
    if (!fab || !tabsBox) return;
    var tabBtns = Array.prototype.slice.call(tabsBox.querySelectorAll('.fab-tab[data-fab-tab]'));
    var paneBtns = Array.prototype.slice.call(fab.querySelectorAll('button[data-fab-pane]'));
    if (!tabBtns.length || !paneBtns.length) return;

    function switchFabTab(tab, persist) {
        var valid = (tab === 'analysis' || tab === 'tools') ? tab : 'view';
        tabBtns.forEach(function (b) {
            var on = b.getAttribute('data-fab-tab') === valid;
            b.classList.toggle('active', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        paneBtns.forEach(function (b) {
            var hide = b.getAttribute('data-fab-pane') !== valid;
            b.classList.toggle('fab-pane-hide', hide);
        });
        if (persist) {
            try { localStorage.setItem('cd_fab_tab', valid); } catch (e) { }
        }
    }

    tabsBox.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('.fab-tab[data-fab-tab]') : null;
        if (!btn) return;
        e.stopPropagation();
        switchFabTab(btn.getAttribute('data-fab-tab'), true);
    });

    var saved = 'view';
    try { saved = localStorage.getItem('cd_fab_tab') || 'view'; } catch (e) { }
    switchFabTab(saved, false);
})();

// v146：Apple Liquid Glass 光标镜面高光追踪（纯白之境主题生效，轻量节流）
(function () {
    var rafPending = false, lx = 0, ly = 0;
    document.addEventListener('pointermove', function (e) {
        if (!document.body.classList.contains('theme-pure')) return;
        lx = e.clientX; ly = e.clientY;
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(function () {
            rafPending = false;
            var els = document.querySelectorAll('#fab.fab-open, #map .settings-panel:not([hidden]), #map .legend-panel:not([hidden]), .spatial-panel:not([hidden]), .attr-drawer:not([hidden])');
            for (var i = 0; i < els.length; i++) {
                var r = els[i].getBoundingClientRect();
                els[i].style.setProperty('--lg-mx', (lx - r.left) + 'px');
                els[i].style.setProperty('--lg-my', (ly - r.top) + 'px');
            }
        });
    }, { passive: true });
})();

// v147：一体化内嵌《Python 程序设计》GeoJSON 地图浏览器工作台（点击顶栏按钮带 LeiBox glass-sweep 液态过渡进入）
(function () {
    var openBtn = document.getElementById('btn-pygis-open');
    var studio = document.getElementById('pygis-studio');
    var backBtn = document.getElementById('pygis-back-btn');
    if (!openBtn || !studio) return;

    function escH(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    // v148：几何类型与常见属性字段全站汉化映射
    var GEOM_ZH = {
        Point: '点', MultiPoint: '多点',
        LineString: '线', MultiLineString: '多线',
        Polygon: '面', MultiPolygon: '多面',
        GeometryCollection: '几何集合'
    };
    var FIELD_ZH = {
        name: '名称', Name: '名称', NAME: '名称',
        address: '地址', type: '类型', kind: '类别', subtype: '子类别',
        adname: '行政区', district: '行政区',
        source: '数据来源', verify: '核验状态', remark: '备注', note: '备注',
        adcode: '行政区划代码', level: '行政级别', center: '中心坐标',
        len_km: '长度(km)', no_name: '无名标识'
    };
    function zhGeom(g) { return GEOM_ZH[g] || g || '几何'; }
    function zhField(k) { return FIELD_ZH[k] || k; }
    function notify(msg, isErr) {
        var el = document.getElementById('map-toast');
        if (!el) return;
        if (el.parentNode !== document.body) document.body.appendChild(el);
        el.textContent = msg;
        el.className = 'map-toast' + (isErr ? ' error' : '');
        el.hidden = false;
        clearTimeout(notify._t);
        notify._t = setTimeout(function () { el.hidden = true; }, isErr ? 5500 : 3200);
    }

    var pyMap = null, pyBm = null, pyBaseMaps = null;
    var pyLayers = {}, pyOrder = [];
    var CHANGDE = [29.045, 111.69];

    // 本地前端兜底解析（支持中文文件名，确保无 Python 后端时图 4 所有按钮同样 100% 响应）
    function parseGeoJSONLocal(rawText, filename) {
        if (!rawText || !rawText.trim()) throw new Error('未找到有效地理要素');
        var data;
        try { data = JSON.parse(rawText); } catch (e) { throw new Error('JSON 语法错误，不是有效的 GeoJSON'); }
        var feats = (data && data.type === 'FeatureCollection' && Array.isArray(data.features)) ? data.features
            : ((data && data.type === 'Feature') ? [data] : []);
        if (!feats.length) throw new Error('未找到有效地理要素');
        var gTypes = [], gSeen = {}, fields = [], fSeen = {};
        var normFeats = [];
        feats.forEach(function (f, i) {
            if (!f || !f.geometry || !f.geometry.type) return;
            var gt = f.geometry.type;
            if (!gSeen[gt]) { gSeen[gt] = true; gTypes.push(gt); }
            var rp = f.properties || {}, cp = {};
            Object.keys(rp).forEach(function (k) {
                if (!fSeen[k]) { fSeen[k] = true; fields.push(k); }
                var v = rp[k];
                cp[k] = (v === null || v === undefined || String(v).trim() === '') ? '暂无数据' : v;
            });
            var hn = (rp.name != null && String(rp.name).trim()) ? String(rp.name).trim()
                : ((rp.Name != null && String(rp.Name).trim()) ? String(rp.Name).trim() : '');
            normFeats.push({
                type: 'Feature', id: String(f.id || ('loc_' + (i + 1))),
                geometry: f.geometry, properties: cp,
                _meta: { hover_name: hn, geom_type: gt, metrics: {} }
            });
        });
        if (!normFeats.length) throw new Error('未找到有效地理要素');
        return {
            summary: {
                layer_id: 'loc_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
                filename: filename,
                feature_count: normFeats.length,
                geometry_types: gTypes,
                property_fields: fields
            },
            style: {
                point_color: '#ef4444', point_radius: 6.5,
                line_color: '#2563eb', line_weight: 2.5,
                polygon_color: '#22c55e', polygon_border: '#166534',
                opacity: 0.8, polygon_fill_opacity: 0.4, visible: true
            },
            geojson: { type: 'FeatureCollection', name: filename, features: normFeats }
        };
    }

    function syncThemeButtons() {
        var seg = document.getElementById('pygis-theme-seg');
        if (!seg) return;
        var cur = document.body.classList.contains('theme-paper') ? 'paper' : 'pure';
        Array.prototype.forEach.call(seg.querySelectorAll('.pygis-seg-btn'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-pack') === cur);
        });
    }

    function ensurePyMap() {
        if (pyMap) { setTimeout(function () { pyMap.invalidateSize(); }, 40); return; }
        pyMap = L.map('pygis-map', { center: CHANGDE, zoom: 12, zoomControl: false, attributionControl: true });
        pyBaseMaps = {
            osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }),
            carto: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, attribution: '&copy; Esri Light Gray' }),
            amap: L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', { subdomains: '1234', maxZoom: 18, attribution: '&copy; 高德地图' })
        };
        pyBm = pyBaseMaps.osm.addTo(pyMap);
        var coordEl = document.getElementById('pygis-coord');
        pyMap.on('mousemove', function (e) {
            if (coordEl) coordEl.textContent = e.latlng.lng.toFixed(5) + ', ' + e.latlng.lat.toFixed(5);
        });
        fetch('/api/layers').then(function (r) { return r.ok ? r.json() : []; }).then(function (list) {
            if (Array.isArray(list)) list.forEach(function (rec, idx) { mountPyRecord(rec, idx === list.length - 1); });
        }).catch(function () { });
    }

    function buildPyPopup(feat) {
        var props = feat.properties || {};
        var meta = feat._meta || {};
        var title = meta.hover_name || props.name || props.Name || '地理要素属性';
        if (title === '暂无数据') title = '地理要素属性';
        var gtype = zhGeom(meta.geom_type || (feat.geometry && feat.geometry.type) || '');
        var keys = Object.keys(props);
        var rows = keys.length ? keys.map(function (k) {
            var raw = props[k];
            var emp = (raw === null || raw === undefined || String(raw).trim() === '' || raw === '暂无数据');
            return '<div class="pw-row"><span class="pw-k">' + escH(zhField(k)) + '</span><span class="pw-v">' + escH(emp ? '暂无数据' : String(raw)) + '</span></div>';
        }).join('') : '<div class="pw-row"><span class="pw-k">属性</span><span class="pw-v">暂无数据</span></div>';
        var metrics = meta.metrics || {};
        Object.keys(metrics).forEach(function (mk) {
            rows += '<div class="pw-row"><span class="pw-k">' + escH(mk.replace(/^_/, '')) + '</span><span class="pw-v">' + escH(metrics[mk]) + '</span></div>';
        });
        return '<div class="pw-box"><div class="pw-t" style="border-left-color:#171717">' + escH(title) + ' <small style="opacity:.6">（' + escH(gtype) + '）</small></div>' + rows + '</div>';
    }

    function createPyLayer(rec) {
        var st = rec.style;
        return L.geoJSON(rec.geojson, {
            pointToLayer: function (_f, ll) {
                return L.circleMarker(ll, {
                    radius: st.point_radius || 6.5,
                    fillColor: st.point_color || '#ef4444',
                    color: '#ffffff', weight: 1.8,
                    opacity: st.opacity, fillOpacity: Math.min(1, st.opacity + 0.1)
                });
            },
            style: function (f) {
                var gt = (f.geometry && f.geometry.type) || '';
                if (gt === 'Point' || gt === 'MultiPoint') {
                    return {
                        color: '#ffffff',
                        weight: 1.8,
                        fillColor: st.point_color || '#ef4444',
                        opacity: st.opacity,
                        fillOpacity: Math.min(1, st.opacity + 0.1)
                    };
                }
                if (gt === 'LineString' || gt === 'MultiLineString') {
                    return { color: st.line_color || '#2563eb', weight: st.line_weight || 2.5, opacity: st.opacity };
                }
                return {
                    color: st.polygon_border || '#166534', weight: 2,
                    opacity: Math.min(1, st.opacity + 0.15),
                    fillColor: st.polygon_color || '#22c55e',
                    fillOpacity: st.polygon_fill_opacity != null ? st.polygon_fill_opacity : 0.4
                };
            },
            onEachFeature: function (f, lyr) {
                lyr.bindPopup(function () { return buildPyPopup(f); }, { maxWidth: 320 });
                var meta = f._meta || {};
                var hn = meta.hover_name || (f.properties && (f.properties.name || f.properties.Name));
                if (hn && hn !== '暂无数据') {
                    lyr.bindTooltip(escH(hn), { sticky: true, direction: 'top', offset: [0, -8], className: 'poi-tip' });
                }
            }
        });
    }

    function applyPyStyle(lid) {
        var entry = pyLayers[lid];
        if (!entry || !pyMap) return;
        var st = entry.rec.style;
        if (st.visible) { if (!pyMap.hasLayer(entry.lyr)) entry.lyr.addTo(pyMap); }
        else { if (pyMap.hasLayer(entry.lyr)) pyMap.removeLayer(entry.lyr); }
        entry.lyr.eachLayer(function (sub) {
            var gt = (sub.feature && sub.feature.geometry && sub.feature.geometry.type) || '';
            if (!sub.setStyle) return;
            if (gt === 'Point' || gt === 'MultiPoint') sub.setStyle({ fillColor: st.point_color, opacity: st.opacity, fillOpacity: Math.min(1, st.opacity + 0.1) });
            else if (gt === 'LineString' || gt === 'MultiLineString') sub.setStyle({ color: st.line_color, opacity: st.opacity });
            else sub.setStyle({ color: st.polygon_border, fillColor: st.polygon_color, opacity: Math.min(1, st.opacity + 0.15), fillOpacity: st.polygon_fill_opacity });
        });
    }

    function renderPySummary(s) {
        var card = document.getElementById('pygis-sum-card');
        var body = document.getElementById('pygis-sum-body');
        var cnt = document.getElementById('pygis-sum-cnt');
        if (!card || !body) return;
        card.hidden = false;
        if (cnt) cnt.textContent = s.feature_count + ' 要素';
        var zhGts = (s.geometry_types || []).map(zhGeom);
        var zhFds = (s.property_fields || []).map(zhField);
        body.innerHTML =
            '<div class="pygis-sum-row"><span>文件</span><span>' + escH(s.filename) + '</span></div>' +
            '<div class="pygis-sum-row"><span>几何类型</span><span>' + escH(zhGts.join(' / ')) + '</span></div>' +
            '<div class="pygis-sum-row"><span>属性字段</span><span>' + escH(zhFds.length ? zhFds.join('、') : '无') + '</span></div>';
    }

    function renderPyList() {
        var box = document.getElementById('pygis-layer-list');
        var tot = document.getElementById('pygis-layer-total');
        if (tot) tot.textContent = String(pyOrder.length);
        if (!box) return;
        if (!pyOrder.length) {
            box.innerHTML = '<div class="pygis-empty">暂未加载 GeoJSON 图层，可上传本地文件或点击上方常德测试包快速体验。</div>';
            return;
        }
        box.innerHTML = pyOrder.map(function (lid) {
            var rec = pyLayers[lid].rec, s = rec.summary, st = rec.style;
            var gts = s.geometry_types || [];
            var zhGts = gts.map(zhGeom);
            var col = gts.some(function (g) { return g.indexOf('Polygon') >= 0; }) ? st.polygon_color
                : (gts.some(function (g) { return g.indexOf('Line') >= 0; }) ? st.line_color : st.point_color);
            var ops = [0.2, 0.5, 0.8].map(function (v) {
                return '<button type="button" class="pygis-op-btn' + (Math.abs(st.opacity - v) < 0.06 ? ' active' : '') + '" data-py-op="' + v + '">' + v + '</button>';
            }).join('');
            return '<div class="pygis-layer-item" data-py-lid="' + escH(lid) + '">' +
                '<div class="pygis-l-top"><label class="pygis-l-chk"><input type="checkbox" data-py-vis="1"' + (st.visible ? ' checked' : '') + '><span>' + escH(s.filename) + '</span></label>' +
                '<div style="display:inline-flex;gap:4px"><button type="button" class="pygis-l-act" data-py-zoom="1" title="缩放到图层范围">⌖</button><button type="button" class="pygis-l-act" data-py-del="1" title="移除图层">×</button></div></div>' +
                '<div class="pygis-l-meta">' + s.feature_count + ' 要素 · ' + escH(zhGts.join('/')) + '</div>' +
                '<div class="pygis-l-ctrl"><div class="pygis-ops"><span>透明度</span>' + ops + '</div>' +
                '<label style="display:inline-flex;align-items:center;gap:4px;font-size:11px;color:#737373">颜色<input type="color" data-py-col="1" value="' + escH(col) + '" style="width:24px;height:22px;border:1px solid #e5e5e5;border-radius:5px;padding:0;cursor:pointer"></label></div></div>';
        }).join('');
    }

    function mountPyRecord(rec, fit) {
        if (!pyMap) ensurePyMap();
        var lid = rec.summary.layer_id;
        var lyr = createPyLayer(rec);
        if (rec.style.visible) {
            lyr.addTo(pyMap);
            var gts = (rec.summary && rec.summary.geometry_types) || [];
            if (gts.some(function (g) { return g.indexOf('Polygon') >= 0; }) && lyr.bringToBack) lyr.bringToBack();
            else if (gts.some(function (g) { return g.indexOf('Point') >= 0; }) && lyr.bringToFront) lyr.bringToFront();
        }
        pyLayers[lid] = { rec: rec, lyr: lyr };
        if (pyOrder.indexOf(lid) < 0) pyOrder.unshift(lid);
        renderPySummary(rec.summary);
        renderPyList();
        if (fit) {
            try { var b = lyr.getBounds(); if (b && b.isValid()) pyMap.fitBounds(b, { paddingTopLeft: [370, 80], paddingBottomRight: [40, 40], maxZoom: 15 }); } catch (e) { }
        }
    }

    function patchPyStyle(lid, body, skipListRender) {
        var entry = pyLayers[lid];
        if (!entry) return;
        // v148：先 0ms 乐观更新前端地图样式，再异步同步 Python 后端，彻底消除点击延迟或无反应
        if (body.visible !== undefined) entry.rec.style.visible = body.visible;
        if (body.opacity !== undefined) {
            entry.rec.style.opacity = body.opacity;
            entry.rec.style.polygon_fill_opacity = Math.round(Math.max(0.08, Math.min(0.85, body.opacity * 0.5)) * 100) / 100;
        }
        if (body.color) {
            entry.rec.style.point_color = entry.rec.style.line_color = entry.rec.style.polygon_color = entry.rec.style.polygon_border = body.color;
        }
        applyPyStyle(lid);
        if (!skipListRender) renderPyList();
        if (String(lid).indexOf('loc_') !== 0) {
            fetch('/api/layers/' + encodeURIComponent(lid) + '/style', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
            }).catch(function () { });
        }
    }

    // v153：恢复原汁原味的 LeiBox 官方 WebGL2 玻璃波浪色散震荡（仅用于两大工具切换，配合 quick 节拍 + 悬停预热）
    function prewarmSweep(el) {
        if (!el) return;
        el.addEventListener('pointerenter', function () {
            if (window.LeiBoxGlass && typeof window.LeiBoxGlass.warmSweep === 'function') {
                try { window.LeiBoxGlass.warmSweep(el); } catch (e) { }
            }
        }, { passive: true });
    }
    prewarmSweep(openBtn);
    prewarmSweep(backBtn);

    function openPyStudio(triggerEl) {
        var show = function () {
            studio.hidden = false;
            syncThemeButtons();
        };
        if (window.LeiBoxGlass && typeof window.LeiBoxGlass.triggerSweep === 'function') {
            window.LeiBoxGlass.triggerSweep(triggerEl || openBtn, show);
        } else { show(); }
        setTimeout(function () {
            ensurePyMap();
            window.dispatchEvent(new Event('resize'));
        }, 260);
    }
    function closePyStudio(triggerEl) {
        var hide = function () { studio.hidden = true; };
        if (window.LeiBoxGlass && typeof window.LeiBoxGlass.triggerSweep === 'function') {
            window.LeiBoxGlass.triggerSweep(triggerEl || backBtn, hide);
        } else { hide(); }
    }

    openBtn.addEventListener('click', function () { openPyStudio(openBtn); });
    if (backBtn) backBtn.addEventListener('click', function () { closePyStudio(backBtn); });

    // v153：左侧贴边停靠栏一键折叠 / 展开
    var pySidebar = document.getElementById('pygis-sidebar');
    var sideToggleTop = document.getElementById('pygis-side-toggle-top');
    var sideCollapseBtn = document.getElementById('pygis-side-collapse');
    var sideExpandTab = document.getElementById('pygis-side-expand-tab');
    function setPySidebarCollapsed(collapsed) {
        if (!pySidebar) return;
        pySidebar.classList.toggle('is-collapsed', !!collapsed);
        if (sideExpandTab) sideExpandTab.hidden = !collapsed;
        setTimeout(function () { if (pyMap) pyMap.invalidateSize(); }, 350);
    }
    if (sideToggleTop) sideToggleTop.addEventListener('click', function () {
        setPySidebarCollapsed(pySidebar && !pySidebar.classList.contains('is-collapsed'));
    });
    if (sideCollapseBtn) sideCollapseBtn.addEventListener('click', function () { setPySidebarCollapsed(true); });
    if (sideExpandTab) sideExpandTab.addEventListener('click', function () { setPySidebarCollapsed(false); });
    var bmSeg = document.getElementById('pygis-bm-seg');
    if (bmSeg) bmSeg.addEventListener('click', function (e) {
        var b = e.target.closest('.pygis-seg-btn[data-bm]');
        if (!b || !pyMap || !pyBaseMaps) return;
        var k = b.getAttribute('data-bm');
        if (!pyBaseMaps[k]) return;
        if (pyBm) pyMap.removeLayer(pyBm);
        pyBm = pyBaseMaps[k].addTo(pyMap);
        Array.prototype.forEach.call(bmSeg.querySelectorAll('.pygis-seg-btn'), function (x) { x.classList.toggle('active', x === b); });
    });
    var thSeg = document.getElementById('pygis-theme-seg');
    if (thSeg) thSeg.addEventListener('click', function (e) {
        var b = e.target.closest('.pygis-seg-btn[data-pack]');
        if (!b) return;
        var pk = b.getAttribute('data-pack');
        // 工作台内部切换主题采用轻快平滑变形，不再触发重型全屏重绘
        if (typeof window.__applyThemePack === 'function') window.__applyThemePack(pk);
        syncThemeButtons();
    });
    var hBtn = document.getElementById('pygis-home-btn');
    if (hBtn) hBtn.addEventListener('click', function () { if (pyMap) pyMap.flyTo(CHANGDE, 12, { duration: 0.65 }); });
    var zi = document.getElementById('pygis-zoom-in'), zo = document.getElementById('pygis-zoom-out');
    if (zi) zi.addEventListener('click', function () { if (pyMap) pyMap.zoomIn(); });
    if (zo) zo.addEventListener('click', function () { if (pyMap) pyMap.zoomOut(); });

    var dz = document.getElementById('pygis-dropzone'), fi = document.getElementById('pygis-file-input'), crsSel = document.getElementById('pygis-crs-sel');
    function uploadPyFile(file) {
        if (!file) return;
        var fname = file.name || '上传图层.geojson';
        var fd = new FormData();
        fd.append('file', file, fname);
        fd.append('source_crs', crsSel ? crsSel.value : 'WGS-84');
        notify('正在解析「' + fname + '」…');
        fetch('/api/upload', { method: 'POST', body: fd })
            .then(function (r) {
                var ct = r.headers.get('content-type') || '';
                if (ct.indexOf('application/json') < 0) throw new Error('NO_BACKEND');
                return r.json().then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (res) {
                if (!res.ok) { notify(res.data.detail || '解析失败', true); return; }
                mountPyRecord(res.data, true);
                notify('成功加载「' + res.data.summary.filename + '」（' + res.data.summary.feature_count + ' 个要素）');
            }).catch(function () {
                // 无 Python 后端时无缝降级本地 FileReader 解析（完整支持中文文件名）
                var reader = new FileReader();
                reader.onload = function () {
                    try {
                        var rec = parseGeoJSONLocal(String(reader.result || ''), fname);
                        mountPyRecord(rec, true);
                        notify('已本地解析加载「' + fname + '」（' + rec.summary.feature_count + ' 个要素）');
                    } catch (eLoc) {
                        notify(eLoc && eLoc.message ? eLoc.message : '解析失败', true);
                    }
                };
                reader.readAsText(file, 'utf-8');
            });
    }
    if (dz && fi) {
        dz.addEventListener('click', function () { fi.value = ''; fi.click(); });
        fi.addEventListener('change', function () { if (this.files && this.files[0]) uploadPyFile(this.files[0]); });
        dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('dragover'); });
        dz.addEventListener('dragleave', function () { dz.classList.remove('dragover'); });
        dz.addEventListener('drop', function (e) { e.preventDefault(); dz.classList.remove('dragover'); if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) uploadPyFile(e.dataTransfer.files[0]); });
    }
    var LOCAL_SAMPLES = {
        districts: { path: 'sample_data/changde_districts_wgs84.geojson', name: '常德武陵鼎城行政边界.geojson' },
        roads: { path: 'sample_data/changde_roads_wgs84.geojson', name: '常德主干道路网.geojson' },
        schools: { path: 'sample_data/changde_schools_wgs84.geojson', name: '常德市区学校设施.geojson' }
    };
    // v153：内存数据兜底转换（即使断服/双击 HTML 离线打开，点击测试包也能 100% 秒加载）
    function convertCoordsGcjToWgsLocal(coords) {
        if (Array.isArray(coords)) {
            if (coords.length >= 2 && typeof coords[0] === 'number' && typeof coords[1] === 'number') {
                if (typeof gcj2wgs === 'function') {
                    var ll = gcj2wgs([coords[1], coords[0]]);
                    return [Number(ll[1].toFixed(6)), Number(ll[0].toFixed(6))];
                }
                return coords;
            }
            return coords.map(convertCoordsGcjToWgsLocal);
        }
        return coords;
    }
    function buildMemoryFallbackSample(k, displayName) {
        var feats = [];
        if (k === 'schools' && DATA && DATA.school && Array.isArray(DATA.school.features)) {
            feats = DATA.school.features.slice(0, 60);
        } else if (k === 'roads' && DATA && DATA.road && Array.isArray(DATA.road.features)) {
            feats = DATA.road.features;
        } else if (k === 'districts' && window.__zoneSum && window.__zoneSum.getPolygonLayerOptions) {
            var zOpts = window.__zoneSum.getPolygonLayerOptions();
            var core = zOpts.find(function (o) { return o.id === 'builtin:admin_core'; });
            if (core && core.features) feats = core.features;
        }
        if (!feats.length) return null;
        var converted = feats.map(function (f) {
            return {
                type: 'Feature',
                id: f.id,
                properties: Object.assign({}, f.properties || {}),
                geometry: { type: f.geometry.type, coordinates: convertCoordsGcjToWgsLocal(f.geometry.coordinates) }
            };
        });
        return parseGeoJSONLocal(JSON.stringify({ type: 'FeatureCollection', features: converted }), displayName);
    }
    Array.prototype.forEach.call(studio.querySelectorAll('.pygis-chip[data-py-sample]'), function (btn) {
        btn.addEventListener('click', function () {
            var k = btn.getAttribute('data-py-sample');
            var info = LOCAL_SAMPLES[k] || { path: '', name: '测试集.geojson' };
            fetch('/api/sample/' + encodeURIComponent(k), { method: 'POST' })
                .then(function (r) {
                    var ct = r.headers.get('content-type') || '';
                    if (ct.indexOf('application/json') < 0) throw new Error('NO_BACKEND');
                    return r.json().then(function (d) { return { ok: r.ok, data: d }; });
                })
                .then(function (res) {
                    if (!res.ok) { notify(res.data.detail || '加载失败', true); return; }
                    mountPyRecord(res.data, true);
                    notify('已加载测试集：' + res.data.summary.filename);
                }).catch(function () {
                    fetch(info.path).then(function (r) {
                        if (!r.ok) throw new Error('HTTP ' + r.status);
                        return r.text();
                    }).then(function (txt) {
                        var rec = parseGeoJSONLocal(txt, info.name);
                        mountPyRecord(rec, true);
                        notify('已加载测试集：' + info.name);
                    }).catch(function () {
                        var memRec = buildMemoryFallbackSample(k, info.name);
                        if (memRec) {
                            mountPyRecord(memRec, true);
                            notify('已离线加载测试集：' + info.name);
                        } else {
                            notify('加载测试集失败，请确认已运行 python app.py', true);
                        }
                    });
                });
        });
    });
    var listEl = document.getElementById('pygis-layer-list');
    if (listEl) {
        listEl.addEventListener('click', function (e) {
            var item = e.target.closest('.pygis-layer-item[data-py-lid]');
            if (!item) return;
            var lid = item.getAttribute('data-py-lid');
            var op = e.target.closest('[data-py-op]');
            if (op) { patchPyStyle(lid, { opacity: parseFloat(op.getAttribute('data-py-op')) }); return; }
            if (e.target.closest('[data-py-zoom]')) {
                var en = pyLayers[lid];
                if (en && pyMap) { var b = en.lyr.getBounds(); if (b && b.isValid()) pyMap.fitBounds(b, { paddingTopLeft: [370, 80], paddingBottomRight: [40, 40], maxZoom: 15 }); }
                return;
            }
            if (e.target.closest('[data-py-del]')) {
                if (String(lid).indexOf('loc_') !== 0) {
                    fetch('/api/layers/' + encodeURIComponent(lid), { method: 'DELETE' }).catch(function () { });
                }
                if (pyLayers[lid] && pyMap) pyMap.removeLayer(pyLayers[lid].lyr);
                delete pyLayers[lid];
                pyOrder = pyOrder.filter(function (x) { return x !== lid; });
                if (!pyOrder.length) {
                    var sumCard = document.getElementById('pygis-sum-card');
                    if (sumCard) sumCard.hidden = true;
                }
                renderPyList();
                notify('已移除图层');
            }
        });
        listEl.addEventListener('input', function (e) {
            if (!e.target.matches('[data-py-col]')) return;
            var item = e.target.closest('.pygis-layer-item[data-py-lid]');
            if (!item) return;
            patchPyStyle(item.getAttribute('data-py-lid'), { color: e.target.value }, true);
        });
        listEl.addEventListener('change', function (e) {
            var item = e.target.closest('.pygis-layer-item[data-py-lid]');
            if (!item) return;
            var lid = item.getAttribute('data-py-lid');
            if (e.target.matches('[data-py-vis]')) patchPyStyle(lid, { visible: !!e.target.checked });
            else if (e.target.matches('[data-py-col]')) patchPyStyle(lid, { color: e.target.value }, true);
        });
    }
    window.__pygisStudio = { open: openPyStudio, close: closePyStudio };
})();

// v150：动态生成真·球面凸透镜红/绿法线梯度置换图（供 #fab-liquid-orb 实现 LeiBox 级真实光学折射）
(function () {
    var imgEl = document.getElementById('fab-orb-map');
    if (!imgEl) return;
    try {
        var S = 128, c = document.createElement('canvas');
        c.width = c.height = S;
        var ctx = c.getContext('2d');
        var img = ctx.createImageData(S, S), d = img.data;
        var half = S / 2;
        for (var y = 0; y < S; y++) {
            for (var x = 0; x < S; x++) {
                var nx = (x - half) / half, ny = (y - half) / half;
                var r = Math.sqrt(nx * nx + ny * ny);
                var dx = 0, dy = 0;
                if (r < 1) {
                    // 凸透镜边缘强折射、中心平滑无畸变
                    var power = Math.pow(r, 2.2) * (1 - Math.pow(r, 6));
                    dx = -nx * power;
                    dy = -ny * power;
                }
                var idx = (y * S + x) * 4;
                d[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)));
                d[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)));
                d[idx + 2] = 128;
                d[idx + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        imgEl.setAttribute('href', c.toDataURL('image/png'));
    } catch (e) { }
})();

// v152：LeiBox GlassTabs 亚像素精准对齐 + 克制触底反弹阻尼控制器
(function () {
    function mountSlidingPill(container, activeSel) {
        if (!container || container.__lbPillMounted) return;
        container.__lbPillMounted = true;
        container.classList.add('lb-seg-host');
        var pill = document.createElement('span');
        pill.className = 'lb-seg-pill';
        container.insertBefore(pill, container.firstChild);
        var lastActive = null, squishTimer = null;

        function sync(isUserClick) {
            var active = container.querySelector(activeSel);
            if (!active || active.offsetWidth <= 0) { pill.style.opacity = '0'; return; }
            var boxRect = container.getBoundingClientRect();
            var actRect = active.getBoundingClientRect();
            var x = actRect.left - boxRect.left - (container.clientLeft || 0);
            var y = actRect.top - boxRect.top - (container.clientTop || 0);
            var btns = Array.prototype.slice.call(container.querySelectorAll('button'));
            var idx = btns.indexOf(active);
            var atEdge = (idx === 0 || idx === btns.length - 1);
            pill.classList.toggle('is-edge', atEdge);
            pill.style.opacity = '1';
            pill.style.width = actRect.width.toFixed(2) + 'px';
            pill.style.height = actRect.height.toFixed(2) + 'px';
            pill.style.transform = 'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, 0)';
            if (isUserClick && atEdge && lastActive && lastActive !== active) {
                clearTimeout(squishTimer);
                pill.classList.remove('is-squish');
                squishTimer = setTimeout(function () {
                    pill.classList.add('is-squish');
                    setTimeout(function () { pill.classList.remove('is-squish'); }, 170);
                }, 170);
            }
            lastActive = active;
        }
        container.addEventListener('click', function () { setTimeout(function () { sync(true); }, 16); });
        window.addEventListener('resize', function () { sync(false); });
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(function () { sync(false); });
        }
        if (typeof MutationObserver !== 'undefined') {
            new MutationObserver(function () { requestAnimationFrame(function () { sync(false); }); })
                .observe(container, { attributes: true, subtree: true, attributeFilter: ['class'] });
        }
        setTimeout(function () { sync(false); }, 60);
    }
    mountSlidingPill(document.getElementById('fab-tabs'), '.fab-tab.active');
    mountSlidingPill(document.getElementById('pack-switch'), '.pack-item.sel');
    mountSlidingPill(document.getElementById('pygis-bm-seg'), '.pygis-seg-btn.active');
    mountSlidingPill(document.getElementById('pygis-theme-seg'), '.pygis-seg-btn.active');
})();






















