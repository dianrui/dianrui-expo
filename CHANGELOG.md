# Changelog

## [Unreleased]

### Added
- 手机端：「选择电站」改为**次级页** —— 新增 `/select-station` 与 `context/StationSelectContext.tsx`，`StationSelectField` / `StationPicker` 在手机上跳页选择、选完回填；`StationSelectModal` 增加 `embedded` 模式复用同一套搜索/表格/分页内容，桌面端保持原弹窗。
- 手机端（第九批）：toast 迁移**全量完成**（63 个页面，内联 `notice` 归零）；设备编辑、账号编辑补「下一项」聚焦链（共 4 个表单 9 处 `inputRef`）。
- 手机端（第九批）：toast 迁移扩大到 **60 个页面**（含 Notice 对象形式、自动消失 effect 一并清理）；电站编辑补「下一项」聚焦链（名称 → 负责人 → 手机号 → 业主电话），手机号/容量/经纬度改对应键盘。
- 手机端（第九批）：**全局 toast** —— 新增 `context/ToastContext.tsx`（`toast.success/error/warning/info` + `useNotice()`），浮在底部导航之上，滚动到任何位置都能看到保存/删除结果。
- 手机端（第九批）：**断网横幅** —— 接入 `@react-native-community/netinfo`，断网时顶部常驻提示「网络已断开，部分数据可能不是最新的」，恢复后自动消失。
- 手机端（第九批）：**错误态全覆盖** —— `ErrorState` 支持复用页面注册的刷新回调（`usePageRefresh`），53 个页面的纯文案错误提示批量替换，现在 **59 个页面**的错误都带「重试」，剩余纯 Alert 错误为 0。
- 手机端（第九批）：**表单体验** —— 登录页账号→密码「下一项」聚焦、手机号键盘、密码自动填充；设备编辑的面积/参数值改数字键盘；电站/账号编辑校验失败自动滚回顶部（`ScrollControlContext`）。
- 手机端：按钮高度 44 → **38px**（`PHONE_BUTTON_HEIGHT`），左右内边距略收，配 hitSlop 保持 46px 可点区域。
- 手机端：筛选改到**次级页** —— `FilterCard` 在手机上收敛为「筛选（n）+ 已选条件 + 查询」一条，点「筛选」进入 `/filters`，填完点「查询」返回并应用；`FilterGrid` 在次级页不折叠。48 个使用 `FilterCard` 的列表页零改动自动生效，桌面端保持原样。
- Android 图标：用 `assets/images/logo.png` 重新生成启动图标 —— 传统方形 / 圆形 / 自适应前景 / 单色 / Expo 配置图标（五档密度），由 `scripts/generate-android-icons.py` 生成；替换掉原来的占位图。
- 手机端（第八批）：角色编辑接入吸底操作栏（`FormActions` 共 5 页）；营账设备列表空态支持「重新加载」；设备监控之外的页面硬编码色清理为主题 token，剩余硬编码色确认只出现在大屏、摄像头占位与 AntD 语义色等刻意固定场景。
- 手机端（第八批）：`ErrorState` 再覆盖 3 个列表（营账设备、用电量确认单、电费账单等，共 7 处）；`maxFontSizeMultiplier` 覆盖页面标题、指标栅格、列表卡片标签（共 6 处）。
- 手机端（第八批）：「加载更多」再接入巡检记录、组串健康两页，累计 **33 个列表页**；其余 16 页为前端内存分页（数据已全量加载），无需追加加载。
- 手机端（第八批）：统一错误态 `components/kit/ErrorState.tsx`（错误卡片 + 重试按钮），设备列表、电站列表（运维/营账）、电费账单、工单列表已替换；空态 `DataTable` 支持 `emptyAction`，设备/工单列表空态可一键「重新加载」。
- 手机端（第八批）：字体缩放上限 —— 按钮与底部导航文字加 `maxFontSizeMultiplier`，系统字体放大时不再撑破卡片；顶栏图标与 Lucide 默认色改为主题 token，暗色下不再用写死的深灰。
- 手机端（第八批）：工单编辑接入吸底操作栏（`FormActions`），长表单不用滚到底保存。
- 手机端（第七批）：图表全屏 —— `ChartCard` 在图表卡右上角增加「全屏」按钮，全屏层重新渲染同一份图表（按新宽度重绘，点按取值可用）。
- 手机端（第七批）：会话级筛选保持 —— 新增 `lib/useSessionState.ts`，设备列表 / 工单列表切页返回后筛选条件仍在（滚动位置此前已按路由记忆）。
- 手机端（第七批）：「加载更多」推广到 31 个列表页（剩余 18 个为 `setPage`+effect 或二次分页逻辑的页面，处理方式已写入 `docs/mobile.md`）。
- 手机端（第六批）：「加载更多」推广到电站列表（运维/营账）、电费账单、角色管理，累计 6 个列表页；均支持追加加载并显示「已显示 x/y」。
- 手机端（第五批）：列表「加载更多」—— `TablePager` 新增 `onLoadMore` / `loadedCount`，手机端改为追加加载并显示「已显示 x/y」，设备列表与工单列表已接入（桌面端仍是页码分页）。
- 手机端（第四批）：`DateField` 的 `date` 模式在手机上改用**系统日期选择器**（iOS 底部弹层滚轮 / Android 系统对话框），`month` / `datetime` 与桌面端保持原自绘面板；依赖 `@react-native-community/datetimepicker@9.1.0`。
- 手机端（第四批）：未保存拦截推广到**电站编辑**（与设备编辑一致：改动未保存返回时弹确认，保存成功不拦）。
- 手机端（第三批）：图片上传支持**拍照 / 相册 / 文件**三种来源 —— 新增 `components/kit/ImageSourceSheet.tsx` 与 `lib/imagePicker.ts`（`expo-image-picker`，拍照压缩到 0.7），设备页组串图纸上传接入；Android 清单声明 `CAMERA` 权限，`app.config.js` 补 iOS 权限文案。
- 手机端（第三批）：筛选 chips 可点击清除 —— 点 chip 上的 × 直接清空该筛选项（调用控件自身的 onChange）。
- 手机端（第三批）：看板页补下拉刷新 —— 国内首页、电站看板、实时监测接入 `usePageRefresh`。
- 手机端（第二批）：接入 `expo-haptics` 触感 —— 主按钮 / 危险按钮 / 切换 tab 轻震，Web 自动跳过（`lib/haptics.ts`）。
- 手机端（第二批）：数值格式化工具 `lib/format.ts`（`formatNumber` / `formatPercent` / `formatUnit` / `formatCapacity`），分页器等位置已接入千分位。
- 手机端（第二批）：`EmptyState` 升级为统一空态（`title` / `icon` / `action`），「更多」页无结果时可一键清空搜索。
- 手机端（第二批）：侧栏图标按钮补 `aria-label`，配合顶栏暗色适配。
- 手机端（第二批）：长表单吸底操作条 —— 新增 `FormActions` + `layout/PageActionsBar`，设备编辑 / 电站编辑 / 账号编辑的「取消 / 保存」固定在底部导航之上，不用滚到底。
- 手机端（第二批）：页面骨架屏 —— 8 处「整页转圈」换成 `CardsSkeleton`（首页看板、组串列表、电站分析、发电曲线、账号编辑）。
- 手机端（第二批）：筛选折叠时显示**已生效条件 chips**（`FilterGrid` 自动从筛选行读取值），不用展开也知道列表为什么被过滤。
- 手机端（第二批）：未保存离开拦截 —— `useUnsavedGuard`，设备编辑页改动未保存时返回会弹确认；保存成功后主动跳转不拦截。
- 手机端（第二批）：图表点按取值 —— 4 个图表组件接入 `pointerConfig`，点按显示数值气泡（`ChartPointerLabel`）。
- 手机端（第二批）：滚动位置恢复 —— 外壳按路由记住滚动位置，从详情返回列表回到原处。
- 手机端（第二批）：更多页加搜索框与「最近访问」（本地记录 6 条）。
- 手机端（第二批）：顶栏图标颜色跟随明暗主题，暗色下不再用写死的深灰。
- 手机端：统一其余页面形态 —— `PageBreadcrumb` 在手机上同样渲染标题 H1（设备详情 / 巡检详情 / 角色编辑 / 清洗分析）；`CardBox` 新增 `flatOnPhone`，把工单时间线、电站看板、实时监测（运维/营账）、设备监测、异常组串列表、运维目标看板的列表与空态从卡片里放出来；`oam/device-detail` 隐藏页内「返回」按钮（顶栏已有）。
- 手机端：列表不再套外层卡片 —— `TableCard` 在手机上只输出页签 / 工具栏 / 列表，不再渲染 CardBox；看板次级页的 `ChartCard` 用 `plain` 模式去掉外框，页面 → 列表缩到一层（桌面端保持原样）。
- 手机端：全站移除面包屑 —— `PageShell` 在手机上直接用页面标题当 H1（20/600），桌面/平板仍是「分组 / 页面」面包屑；国内首页同时去掉「光伏大屏」按钮（该入口只保留在桌面）。
- 手机端：顶栏左上角在**非 tab 根页面**改为返回键（`router.back()`，无历史时回落首页 tab），tab 根页面仍是菜单；路由定义抽到 `navigation/tabRoutes.ts`，与底部导航共用一份。
- 手机端：国内首页两块看板改为「入口卡 + 次级页」—— 新增路由 `/oam/boards?tab=province|manager`，筛选与列表都在次级页，省份下钻与经理跳转保持不变；PC Web 仍是原来的并排看板，不受影响。
- 手机端：次级页去掉面包屑与「返回首页」按钮，改为「省份达成明细 / 经理达成明细」直接作为页面根标题（`PageShell hideBreadcrumb`），卡片头同步去掉（`ChartCard hideHeader`），减少一层 UI 层级。
- 手机端：国内首页指标卡改为紧凑布局 —— 「达成率」进度条单独占一行（`达成 98.47%`），2 列卡片在窄屏不再把百分比挤掉。
- 手机端：全国省市发电看板改造 —— 筛选控件从卡片右上角移到内容区整行铺满（44px 触控）；手机上取消 5 秒自动翻页、左右箭头与页码圆点，省份卡单列铺满并展示全部省份。
- 手机端：新增底部导航（首页 / 电站 / 工单 / 我的 / 更多）与「全部功能」九宫格页（`app/(dashboard)/menu.tsx`），50+ 个路由不再只靠侧边抽屉翻找。
- 手机端：新增底部弹层 `components/kit/AppSheet.tsx`，`AppModal` / `AppDrawer` / `ConfigPanel` 在手机上自动切换为底部弹层。
- 手机端：`DataTable` 新增手机列优先级（`mobile: 'primary' | 'secondary' | 'status' | 'hidden'`、`mobileTitle`）、整卡点击 `onRowPress`、卡片骨架屏与「正在刷新…」提示。
- 手机端：新增骨架屏组件（`components/kit/Skeleton.tsx`）与页面级下拉刷新（`context/PageRefreshContext.tsx`，`TableToolbar` 自动注册）。
- 手机端：新增统一断点上下文（`context/BreakpointsContext.tsx`，三档 sm/md/lg）与触控令牌（`theme/layout.ts`，44px 最小触控区）。
- 手机端：新增回归守卫 `npm run audit:mobile`（安全区、弹层形态、列优先级、筛选折叠、写死宽度、`useWindowDimensions` 预算），已挂进 `npm run audit` 与 CI。
- 手机端：新增 `scripts/mobile-shot.cjs` 手机视口截图工具（CDP 真实移动视口 + 横向溢出检测）。
- 手机端：接口层新增 15 秒超时与 GET 自动重试（上传/下载 60 秒），区分超时、取消、断网文案。
- 手机端：`docs/mobile.md` 记录断点、触控、列表、筛选、弹层、图表、网络与自检方式。

### Changed
- 节能电费账单详情：与用电量确认单详情共用 `components/charging/ConfirmationSheet.tsx`，按线上 `/Charge/billing/look/:id` 改为「电站名 + 元信息卡（待确认 / 已确认 / 已驳回印章）+ 账单原件 PDF + 用电量确认单跳转」；原来自绘的账单信息 / 电费明细 / 费用汇总区块与 CSV 导出移除（线上这些内容只在 PDF 里）。
- 用电量确认单详情：按线上 `/Charge/energy/look/:id` 重做为「电站名标题 + 元信息卡（右上角核对章：等待核对 / 核对无误）+ 确认单原件」，原件改用 pdfjs 渲染（翻页 / 缩放 / 适合宽度 / 下载 / 新窗口打开）；补齐核对流程（确认弹窗 → `checkingEnergy/{id}`，成功后刷新为「核对无误」）与「前往生成电费账单」入口（未生成账单时）。
- 用电量确认单：补全参考页的筛选字段 —— 结算组织 / 电站 / 核对日期 / 告警状态 / 差异比例，加上原有的月份、核对状态共 7 项，全部随「查询」一起提交（`organUuid` / `siteUuid` / `checkStartTime` `checkEndTime` / `alarm` / `diff`，与参考页 `buildEnergyQuery` 一致）；手机端默认只露月份与核对状态，其余收进「展开更多筛选（5）」。
- 筛选栅格：桌面窗口实测宽度不足 768 时回落两列 —— 1024 宽窗口里筛选卡被右侧「重置 / 查询」让位后只剩 ~440px，硬排三列会把下拉压成只剩一个箭头。
- 品牌：站点名称按登录平台区分 —— 营账平台显示「电睿营账平台」，运维平台显示「电睿运维平台」。登录页切换「登录平台」即时改名，侧栏品牌、登录页 / 404 页脚与浏览器标签页（`expo-router/head`）同步；Expo 应用名改为母品牌「电睿」。
- 手机端：根布局接入 `SafeAreaProvider`，顶栏/抽屉/底部导航/登录页按安全区留白，刘海与 Home Indicator 不再压内容。
- 手机端：顶栏在手机上只保留菜单/主题/通知/头像，外观设置收进头像菜单；控件统一 44px。
- 手机端：`AppButton` / `AppInput` / `AppSelect` / `DateField` 在手机上高度抬到 44px；Web 输入框 16px（修复 iOS Safari 聚焦自动放大）。
- 手机端：`FilterGrid` 在手机上默认折叠为 2 行筛选，其余收进「展开更多筛选（n）」，15 个列表页零改动生效。
- 手机端：`TablePager` 在手机上收敛为「上一页 / 当前页 / 下一页」，不再挤 8 个按钮。
- 手机端：抽屉改为原生驱动滑入动画 + 遮罩淡入 + 右上角关闭 + 安卓返回键关闭 + 路由变化自动收起。
- 手机端：页面外壳支持 iOS `automaticallyAdjustKeyboardInsets`（键盘弹出自动滚动到焦点输入框）。
- 手机端：图表按「点位数 × 最小槽宽」抬高画布（手机 30px/点），超出容器横向滚动，刻度不再叠字。
- 手机端：`+html` 补 `viewport-fit=cover`、`100dvh`、点击高亮与 overscroll 处理。
- 手机端：登录页表单在窄屏上不再横向溢出（滚动容器强制 100% 宽度）。

### Fixed
- 桌面端抽屉（违约金设置 / 外观设置）：`Sheet` 的 `zIndex` 不再取低于遮罩固定层级 99999 的值。此前遮罩盖在抽屉面板之上，导致抽屉一打开整屏置灰、抽屉内容点不动，且点击任意位置都被遮罩接住并关闭抽屉。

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
- 新增「系统管理 → 告警策略」：按设备 SN 配置告警白名单、最低告警级别（全部 / 重要及以上 / 仅紧急）与不可抗力原因，策略保存在本机 AsyncStorage。
- 告警派单列表按告警策略过滤：白名单设备、低于最低级别的告警不再展示，并提示已隐藏条数；设备列表 / 设备监测显示「免告警」标签。
- 新增 `context/AlarmPolicyContext.tsx`，提供 `useAlarmPolicy`（白名单、级别阈值、策略读写）。
- 修复 `Checkbox` 点击文字标签不切换的问题（标签不再拦截点击，整行可点）。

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
- 用电量确认单：卡片正文写成 `flex: 1`（`flex-basis: 0`）后被压成 0 高，7 个字段、状态标签和「总发电量」整段被卡片裁掉；改为 `grow` + `flex-basis: auto`，并让总量贴卡片底部。卡片栅格与卡内字段改按实测宽度分列（手机字段单列、卡片至少 420px），「自发自用电量 / 生成时间 / 核对时间 / 核对人」不再被省略号截断；月份筛选占两列，占位符不再显示成「开…」。
- Password inputs on web rendered as plain text because Tamagui ignores `secureTextEntry`; `AppInput` now sets `type="password"` so the 显示/隐藏 toggle works.
- 运维经理看板 funnel: each layer's percentage was drawn on the layer's bottom edge (`centerY + 11`); it now uses the original chart's baseline (`centerY + 3`) and cone geometry, so the values sit in the vertical center of every layer.
- 移动端国内首页：运维经理卡纵向堆叠时信息块被 `flex: 1` 压成 0 高度，漏斗盖住文字；图卡头部操作区（含「导出」）在窄屏溢出被裁掉。
- 移动端运维目标看板：概览指标、省份汇总、电站三项目标在窄屏横向溢出。
- 侧边栏：运维管理下「告警消缺工单 / 巡检工单 / 组串维护工单」共用 `/oam/work-orders`，原来只按路径匹配导致三条子菜单同时高亮；现在由 `navigation/activeNav.ts` 结合查询参数（`?type=`）与路由归属只点亮一条，点击工单子菜单、进入工单详情 / 派单 / 巡检记录页时高亮都正确。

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
