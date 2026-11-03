# 光伏大屏（智慧能源管理平台）

复刻自原站 `https://gfgj.aofeine.com/Extend/Overview/photovoltaics2`（登录后可见）。
本仓库里有**两套实现**，共用同一份数据契约与同一套素材：

| 形态 | 位置 | 技术 | 适用 |
|---|---|---|---|
| Web 1:1 静态版 | `public/dashboard/photovoltaics2/` | 原生 DOM + 原站 CSS Modules + ECharts 5.6 | 大屏投放、iframe 嵌入、给 RN 版当视觉基线 |
| Expo / RN 版 | `app/overview.tsx` + `lib/overview/*` | Expo Router + react-native-svg + expo-font | App 内（web / iOS / Android）通用 |

入口：`/oam/home` 右上角「光伏大屏」按钮，或直接访问路由 `/overview`。

---

## 1. Web 1:1 静态版

### 运行

```bash
# 任意静态服务器指向该目录即可（不能 file:// 打开，fetch 需要 http）
npx serve public/dashboard/photovoltaics2 -l 8321
# 或
node .recon/gfgj/tools/serve.mjs public/dashboard/photovoltaics2 8321
```

打开 <http://127.0.0.1:8321/>。

部署时随 `expo export -p web` 一起进 `dist/`，线上地址即 `/dashboard/photovoltaics2/`。

### 目录

```
public/dashboard/photovoltaics2/
├── index.html          页面骨架（类名与原站一致，改自原站真实 DOM）
├── style.css           原站 CSS Modules 原样复用（27.5KB，含 Animate.css）
├── compat.css          兼容层：补 antd 5 的 progress / segmented / list 等运行时样式
├── app.js              数据拉取 + 渲染 + ECharts + 序列帧播放 + 数字滚动
├── vendor/
│   ├── echarts.min.js  ECharts 5.6.0（与原站同版本）
│   └── iconfont.js     原站 iconfont symbol（阿里图标库，本地化避免外链）
├── data/
│   ├── china.json      中国省级 GeoJSON（35 个 feature，从原站 bundle 里抽出）
│   ├── data.json       排名数据（原站静态文件）
│   ├── overseasPowerStation.json  海外电站（原站静态文件）
│   └── snapshot.json   接口不可用时的演示快照
└── media/
    ├── static/         bg.jpg / centerMap.png / item1-4.png / marker.png / title-bar.png / logo.png
    ├── fonts/          DIN-Bold / DIN / PangMenZhengDao / YouSheBiaoTiHei
    ├── seq/            面板边框序列帧 75 帧（原站 canvas 动画素材）
    └── seq1/           顶部标题栏序列帧 90 帧
```

### 数据来源与优先级

1. 带 token 调真实接口（`localStorage` 里找 `token` / `Authorization`，或 URL 加 `?token=`）；
2. 失败 → 回落 `data/snapshot.json`（字段与接口完全一致）；
3. 排名与海外电站读 `data/data.json`、`data/overseasPowerStation.json`（原站就是静态文件）。

接口清单见 `lib/api/overview.ts`。

本地开发时 `location.hostname` 是 localhost → 自动指向 `http://localhost:5320`（项目自带的 dev-proxy）。

### 与原站的差异（有意为之）

| 项 | 原站 | 这里 |
|---|---|---|
| antd 组件 | antd 5 运行时 CSS-in-JS | `compat.css` 里等价实现（progress / segmented / typography 省略） |
| WOW.js 入场动画 | WOW.js + Animate.css | 纯 CSS keyframes（视觉一致，少一个依赖） |
| 国际化 | umi locale（中/英） | 只保留中文 |
| 顶栏语言切换 | 有 | 无（改为设置图标占位） |
| 登录态 | 完整登录流程 | 只读 token，没有则用快照 |

---

## 2. Expo / RN 版

### 结构

- `app/overview.tsx` —— 全屏页面。1920×1080 设计稿 + 外层 `transform: scale`，与 Web 版同源同构。
- `lib/api/overview.ts` —— 5 个接口（路径/参数/字段照抄原站）。
- `lib/overview/snapshot.ts` —— 接口失败时的快照。
- `lib/overview/projection.ts` —— 省级点位表。

### 地图怎么做的

原站并没有接 GIS：底图是静态的 2.5D PNG，ECharts 的 `geo` 把面积色设成全透明，
只借用它的投影把 `properties.center` 换算成像素来打点。

RN 端不复刻这层投影计算，而是**把 ECharts 的真实输出固化成表**：
在 Web 版里调 `chart.convertToPixel({ geoIndex: 0 }, center)` 取值，
生成 `lib/overview/projection.ts`（相对坐标 `fx / fy`），RN 直接按百分比绝对定位。
这样两边点位逐像素一致，RN 也不用引入 ECharts。

### 动效对照

| 动效 | 原站实现 | Web 版 | RN 版 |
|---|---|---|---|
| 面板边框流光 | 75 张 PNG，canvas 逐帧 `drawImage`（80ms） | 原样：75 帧 canvas 播放 | 75 帧拼成 `panel-sprite.png`（8×10，3520×3120），一个全局 80ms 时钟 + `useSyncExternalStore` 驱动 6 个面板位移取帧 |
| 顶栏装饰 | 90 帧（1920×116）压进 72px 的 canvas | 原样：90 帧播放 | 取首帧静态图（`header-frame.png`） |
| 面板入场 | WOW.js + Animate.css（fadeInLeft / fadeInRight） | 纯 CSS keyframes + 递增 delay | `Reveal` 组件：`Animated` 位移 + 透明度，左/右/上三向、逐块递增 delay |
| 四宫格 | WOW.js `bounceIn` + `data-wow-delay` | CSS `bounceIn` + delay | `Reveal from="scale"`（0.6 → 1.06 → 1），每格 +300ms |
| KPI 数字 | 10 列数字 slot，`translateY(-36×d/191.2rem)` | 同原站实现 | `RollingDigit`：每列 0-9，`Animated` 插值到目标数字位 |
| 排名进度条 | antd Progress 宽度过渡 | `transition: width 1.2s` | `GrowthBar`：`Animated` 宽度 0 → 百分比 |
| 社会贡献光环 | Lottie 导出 SVG，2s 线性无限旋转 | 同原站（内联 SVG + CSS rotate） | `HonorRing`：`Animated.loop` 旋转描边环 |
| 数据刷新 | 实时 2.5min / 曲线 5min / 省份 30min | 同原站三档轮询 | 同原站三档轮询（`setInterval`） |
| 时钟 | 每秒刷新 | 同 | 同 |

> RN 端面板边框用雪碧图而不是 75 个 `require`：Metro 不支持动态路径 require，拼图方案只需 1 个资源（1MB）、
> 1 个 `Image`，且 6 个面板共享同一张位图，避免 75×6 次图片解码。

### 点位一致性怎么保证

原站地图真正"画地图"的是 `media/static/centerMap.png` 这张 2.5D 静态图，
ECharts 的 `geo` 只是透明定位层。RN 端不能跑 ECharts，于是把
`echarts.convertToPixel({ geoIndex: 0 }, province.center)` 在 1920×1080 画布上的**真实输出**
固化成 `lib/overview/projection.ts`（34 个省级点位，`fx/fy` 为相对地图容器的比例）。

容器几何也按实测对齐：原站 `#centerMap` = `(442, 213) 1037×819`，
RN 端 `colCenter` 起点 442、`mapBox` `left:0 / top:141 / 1036×819`（`main` 从 y=72 开始，故 141+72=213）。
验收方式：对渲染结果做亮度包围盒比对，两者地图区域均为 `400,240 - 1428,1028`，逐像素贴合。

### 其他细节差异

---

## 3. 数据契约（与原站一致）

| 用途 | 接口 | 字段 |
|---|---|---|
| 实时功率 + 总/年/月/日发电量 | `GET /api/aofei-statistic/Statistic/PowerGeneration/v2/getRealTimePower` | `power, grossPowerGeneration, annualPowerGeneration, monthlyPowerGeneration, dailyPowerGeneration` |
| 各省电站数（地图） | `GET /api/aofei-online-monitor/onLine_monitor/PowerStation/getStationNumberByProvince` | `[{ province, stationNumber }]` |
| 电站概览四宫格 | `GET /api/aofei-online-monitor/app/informations/getTotalData` | `stationsNum, inverterNum, totalInstallcapacity, day` |
| 发电量历史（按天） | `GET /api/aofei-statistic/Statistic/PowerGeneration/getEnergyMonth?date=YYYY-MM-DD` | `[{ time, energyKwh }]` |
| 发电功率曲线（15 分钟） | `GET /api/aofei-diagnostic-analysis/InverterAnalysis/data_GeneratedPowerOfPowerStationList?time=YYYY-MM-DD` | `[{ time, actualPower }]` |

原站刷新节奏：实时功率 2.5 分钟、省份 30 分钟、曲线 5 分钟（Web 版已复刻，RN 版进页面拉一次）。

社会贡献换算（原站公式，别改）：

```
CO₂ 减排量 = 总发电量 × 0.475 / 1e3 / 1e4   （万吨）
节约标准煤 = 总发电量 × 0.4   / 1e3 / 1e4   （万吨）
等效种植树 = 总发电量 × 0.475 / 18.3 / 40 / 1e4 （万棵）
```

单位进位规则：`kWh → MWh → GWh → TWh` 每 1000 一档，KPI 取整到 2 位小数并**截断**（不是四舍五入，
否则 98765432.1 会显示 98.77 而不是原站的 98.76）。

---

## 4. 素材版权

`media/`、`assets/dashboard/` 下的底图、面板边框序列帧、字体（DIN / 庞门正道 / 优设标题黑）、
iconfont 均取自原站产物，**仅用于本项目内部演示与对照**。对外发布前请替换为自有品牌素材，
或确认已获得授权（字体尤其注意商授权）。
