# Changelog

## [Unreleased]

### Added
- 电睿品牌：侧栏与登录页改用 `assets/images/logo.png`，站点名称统一为「电睿智能平台」，同步 Expo 配置、404 页脚与品牌守卫。
- 组串信息：新增「疑似配置异常组串」预判弹窗（运维经理/电站/SN/电流阈值筛选、xlsx 导出、勾选生成工单）。
- 组串信息：新增「批量同步组串配置」与设备行多选，行为与源站一致（后台限流异步同步）。
- 组串信息：组串明细新增「历史记录」弹窗，按逆变器 SN 查询发电量 / 直流电流曲线并汇总最大/平均/最小值。
- 组串信息：历史记录弹窗新增「工单历史」页签，按电站 + 逆变器 SN + 组串编号匹配组串维护单，展示状态、负责人、派单/完成时间、检查结果与审核状态。
- 组串信息：预判结果可一键生成组串维护工单，一张工单包含多个组串任务（多任务）。
- 异常组串派单：「一键派单」改为调用 `createWorkOrderStringHealth` 真正生成工单，并提示任务数量。
- 组串维护单：异常组串列表增加任务/逆变器汇总。
- 设备监测：摄像头页签展示实时流占位（LIVE / 流地址 / 离线态），并补充设备类型等硬件信息。
- 设备监测：顶部工具栏（自动刷新 5 分钟开关、刷新、网页端全屏）。
- 设备监测：逆变器实时页新增「逆变器转化率」卡片（直流输入、交流输出、转化率进度）。
- 设备列表 · 组串配置：每个组串支持上传 JPG/PNG 图纸（≤10MB）、缩略图预览与删除，保存时回写 `attachmentIdList`。
- 新增 `components/oam/StringConfigErrorModal.tsx`、`components/oam/StringHistoryModal.tsx`。
- 新增附件上传 / 下载客户端（`uploadImageFile`、`downloadFile`）。

### Changed
- 设备监测按设备 `title` 归一化类型（OAM 接口只返回「计量表 / 逆变器 / 摄像头」等中文标题，没有 `deviceType`），修复整页误落「待接入」空态的问题。
- 组串预判弹窗从组串信息页带入当前电站筛选，减少首屏全量数据等待。

### Added
- aofeine real login with OAM / charging platform switch, token persistence, and route guard.
- API client (`lib/api`) matching aofeine's envelope and raw `Authorization` token semantics.
- Local web API proxy (`scripts/dev-proxy.cjs`) for the backend's CORS preflight behaviour.
- OAM 电站清洗分析 page: region/station tree, daily trend, string pollution, AI report.
- OAM 电站管理: station list/detail, search, pagination, SN sync, delete.
- OAM 设备列表: device-type tabs, filters, pagination, state tags, delete.
- OAM 告警管理: alarm classification and classification-mapping tables.
- OAM 统计分析: emission-reduction statistics with granularity/date/area filters.
- OAM 系统管理: dictionary keys and values (tree-flattened list + value drill-down).
- OAM 系统管理: login log with account/name/login-type filters and pagination.
- OAM 系统管理: role list with search, state, pagination, and delete.
- OAM 系统管理: settlement organization list with tax IDs and bank accounts.
- OAM 电站管理: create/edit form with category options, enum chips, and save.
- Charging module start: platform-aware sidebar and 营账 station list with search/pagination.
- Charging devices: reuses the device list against the public backend (1,040+ inverters).
- Charging billing: bill list with status/month filters and pagination.
- Charging energy: energy-confirmation list with check status, generation/consumption, and alarms.
- Charging billing detail: bill metadata plus peak/flat/valley charge breakdown.
- Charging energy detail: summary metrics and per-meter tip/peak/flat/valley readings.
- Charging grid connection: buyer/seller, company codes, meter numbers, and tax rate.
- Charging system: role, settlement organization, and login-log lists via shared gated pages.
- Charging action log: 120k+ records with module/operator/status filters.
- OAM device detail: basic device info and dynamic parameter values, linked from the device list.
- OAM string info: device list with expandable per-inverter string details.
- OAM realtime monitoring: province/city/station tree, device groups, gauge energy and inverter live metrics.
- OAM device monitoring: station/device picker with gauge/inverter live metrics (other device types show a pending note).
- OAM domestic home: station/capacity/inverter KPIs, top provinces, recent stations, quick links.
- OAM generation curve: station picker and per-day generation chart from the real curve API.
- OAM account management: real role tabs (13 roles), account list/filters, reset password, delete.
- OAM station analysis: per-station generation table and inverter power chart.
- OAM string analysis: per-station string analysis with filters/pagination.
- OAM string health dispatch: batches, health-level filters, summaries, selection and draft dispatch.
- OAM objectives report: manager/station/year filters, annual/monthly views, KPIs, CSV export.
- OAM work-order timeline: station/date filters and date-grouped timeline cards.
- OAM station list now uses the operations dashboard (province/city/station tree + station KPI panel), replacing the charging-style CRUD list in the menu.
- OAM work orders: alarm/inspection/string-maintenance tabs with filters and pagination.
- OAM power generation statistics and objectives target panel.
- OAM area analysis, inverter analysis, unusual-string analysis, and maintenance records pages.
- OAM edit flows: device create/edit, string detail/edit, account create/edit, role create/edit (role detail is 404 upstream).
- OAM work-order detail pages: generic detail, alarm detail, one-click dispatch, inspection view/edit/audit.
- OAM work-order create/edit form, Huawei cloud station/device pages, and charging aging statistics.
- UI cleanup: removed duplicate page titles and all "数据来自 …" subtitles across pages.
- OAM 国内首页 rebuilt to match the source dashboard: metric cards, province board with drill-down, manager funnel cards, using the source dataset and assets.
- OAM 国内首页 now reads the live dashboard APIs (`/statistics`, `/progress`, `/progress/operationManager`, `/progress/site`) with a 30-minute auto refresh, so 当年/当月发电量 track the original site instead of a frozen snapshot.
- Navigation rebuilt from the OAM platform menu; unported pages open a shared migration placeholder.
- Sign-in prefills optional dev credentials from gitignored `EXPO_PUBLIC_*` variables only.
- 国内首页「运维经理看板」的经理卡可点击：跳转运维目标看板并预选该经理，对应参考页 `/Statistical/operationAndMaintenanceTargetPanel/:defaultFullName` 深链（本地走 `?chargeperson=姓名`）。
- 运维目标看板接受 `chargeperson` / `fullName` 查询参数；姓名不在「运维经理」下拉列表时仍按该姓名查询，并把它补进下拉选项。

### Changed
- 异常组串派单左栏改用参考站同一个区域树接口 `power_station/v3/getAreaTreePowerStationList`（`areaLevel=2` + 当前批次）：「异常组串数量」取接口顶层 `total`（随批次变化），省/市/电站节点显示各自的异常组串数 `count`，并支持 `defaultSiteId` 深链选中电站。
- 异常组串派单左栏的电站选择区对齐「电站清洗分析」：标题 + 刷新、带搜索图标的查询框、「异常组串数量」提示条、复选外观的**单选**电站树（省/市节点只负责展开收起），同一时刻只能选中一个电站。
- 电站组串分析左栏的电站选择区对齐「电站清洗分析」：标题 + 刷新、带搜索图标的查询框、「异常组串数量」提示条、复选外观的**单选**电站树（省/市节点只负责展开收起），同一时刻只能选中一个电站；树默认折叠，重新查询时保留用户已展开的层级。
- 运维目标看板按参考页重做电站卡：柱状「发电完成」+ 虚线「发电目标」组合图、圆环达成率、概览四项指标右对齐（原来是指标卡栅格），情况说明备注带 Tooltip。
- 运维目标看板「情况说明」弹窗改为参考页的多类型表格：问题类型 / 说明 / 一键清除，行取自 `abnormal_type` 字典（污染·故障·纠纷），已保存内容取 `siteExceptionFactor/list/{siteUuid}`，保存走 `siteExceptionFactor/save` 且只提交有内容的行；与电站看板的同名弹窗保持一致。
- 新增 `components/charts/BarLineChart.tsx`（柱+折线）与 `components/charts/RingProgress.tsx`（圆环进度）。

### Fixed
- Password inputs on web rendered as plain text because Tamagui ignores `secureTextEntry`; `AppInput` now sets `type="password"` so the 显示/隐藏 toggle works.
- 运维经理看板 funnel: each layer's percentage was drawn on the layer's bottom edge (`centerY + 11`); it now uses the original chart's baseline (`centerY + 3`) and cone geometry, so the values sit in the vertical center of every layer.
- 移动端国内首页：运维经理卡纵向堆叠时信息块被 `flex: 1` 压成 0 高度，漏斗盖住文字；图卡头部操作区（含「导出」）在窄屏溢出被裁掉。
- 移动端运维目标看板：概览指标、省份汇总、电站三项目标在窄屏横向溢出。

## [1.0.0] — 2026-10-31

### Changed
- Rebranded the app from the Verdant template to **Dianrui**: Expo config (`name`, `slug`, `scheme`), sidebar/auth branding, 404 footer, landing copy, and theme preset key.
- Renamed the default brand preset to `dianrui`; stored `verdant` config values migrate automatically.
- Aligned the project version to `1.0.0` across `package.json`, `app.config.js`, changelog, and generated stats.
- Removed the redundant `app.json`; `app.config.js` is now the single source of truth.
- Removed template-publishing metadata and scripts; the app is private.
- Renamed `npm run stats:template` to `npm run stats`.

### Added
- GitHub Actions CI for typecheck, audits, and static web export.
- GitHub Pages deployment workflow with a base URL derived from `GITHUB_REPOSITORY`.

## [0.2.5] — 2026-09-11

### Fixed
- Basic / documents / recent-orders tables empty on desktop web: nested vertical `ScrollView` (`horizontal={compact}`) collapsed to 0 height — only use horizontal scroll when compact
- Dashboard demographic / traffic pie overflow: contain map + legend rows, scale pie to card width, home footer `pb={24}`

### Added
- `npm run audit:ui` (+ `npm run audit`) gates: demo row data, Dropzone/Calendar/Landing markers, ban on `horizontal={compact}`, `template-stats.json` presence
- `npm run stats:template` writes measured pack size + file/route counts to `docs/template-stats.json`
- Dashboard `TemplateStatsCard` tile (real metrics, light/dark Tamagui card)
- CI + publish workflows run stats refresh + full audit

## [0.2.4] — 2026-09-11

### Fixed
- Text overflow in KPI, metrics, profile fields, alerts, badges, and chat composer
- Tables fill card width on desktop (`BasicTableOne`, `DocumentsTable`); compact horizontal scroll
- Charts size to card width (`useContainerWidth`) instead of viewport
- Monthly Target radial scales to container; image/video grids no longer overflow with % + gap

### Changed
- Landing page redesigned as a richer multi-section marketing layout (hero, features, steps, showcase, FAQ, CTA)

### Added
- Docs note on layout/overflow conventions

## [0.2.3] — 2026-09-10

### Fixed
- Modal / dropdown overlays on web (backdrop dismiss without nested Pressable)
- Landing hero web gradient typing (`backgroundImage` cast for RN ViewStyle)

### Added
- Landing page (`/landing`) and Cards gallery (`/cards`) with ChatTile
- Dashboard traffic pie chart (`TrafficPieCard` + `SimplePieChart`)
- Smoke probe coverage for new routes/components

## [0.2.2] — 2026-09-10

### Changed
- README / docs links use absolute GitHub URLs (fixes broken links on npm & GitHub Packages pages)
- Expanded `docs/components.md` (install, portals, routes, widgets)

## [0.2.1] — 2026-09-10

### Changed
- README rewritten as an open-source project page (install via `create-expo-app`)
- Package prepared for public npm as an Expo template

### Added
- `npm run smoke:template` (pack → scaffold → typecheck + UI inventory)
- Dual publish: npmjs + GitHub Packages (`@rahulsukla/verdant-tamagui-admin-template`)

## [0.2.0] — 2026-09-10

### Changed
- Rebrand UI to **Verdant** (generic admin template); TailAdmin mentioned only as inspiration
- GitHub repo renamed to `verdant-tamagui-admin-template`
- Default brand preset → verdant green (tweakcn Light Green–inspired mood)
- Profile demo data → John Doe with generated dummy avatars/products
- Remove sidebar “Purchase Plan” promo widget
- Fix user dropdown alignment; tighten Demographic + Recent Orders tiles
- Fix modal/dropdown fonts (re-mount Tamagui theme inside RN Modal portals)
- README rewritten (no phase checklist); component docs in `docs/components.md`

### Added
- KPI stat cards on the home dashboard
- Documents table page (`/documents`)
- Progress bars UI page (`/progress`)
- NOTICE notes for tweakcn Apache-2.0 inspiration
- `npm run audit:pages` (nav ↔ routes + UI brand check) wired into CI
- Generated dummy demo images (no TailAdmin stock photos)

## [0.1.0] — 2026-09-10

First public release (Expo + Tamagui admin template with Pages demo/CI).
