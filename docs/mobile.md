# 手机端（移动端）改造说明

本文件记录 2026-11 这轮「手机端体验优化」定下的规范、已经落地的组件行为，
以及还没做的部分。新增页面请按这里的方式写，否则 `npm run audit:mobile` 会失败。

## 1. 断点：只有三档

| 档位 | 宽度 | 变量 |
|---|---|---|
| 手机 | `< 768` | `isPhone` |
| 平板 | `768 – 1023` | `isTablet` |
| 桌面 | `≥ 1024` | `isDesktop` |

```tsx
import { useBreakpoints } from '@/context/BreakpointsContext'

const { isPhone, isTablet, isDesktop } = useBreakpoints()
```

- 不要再用 `useWindowDimensions()` 判断布局：改造前全项目有 20 多种阈值
  （360/520/600/620/640/768/820/900/1024/1100/1200/1280/1300/1400/1536），
  同一台手机在不同页面会落到不同档位。`audit:mobile` 给 `useWindowDimensions`
  设了用量预算，超过就失败。
- `BreakpointsProvider` 只在**档位变化**时更新 context；安卓键盘弹出改变窗口高度
  不会触发订阅组件重渲染。

## 2. 触控与字号令牌（`theme/layout.ts`）

| 令牌 | 值 | 用途 |
|---|---|---|
| `TOUCH_MIN` | 44 | 最小可点区域（iOS HIG 44 / Material 48） |
| `PHONE_CONTROL_HEIGHT` | 44 | 手机端按钮 / 输入框 / 选择器 / 日期控件高度 |
| `PHONE_BODY_FONT` | 15 | 手机正文 |
| `PHONE_LABEL_FONT` | 13 | 手机辅助文案 |
| `PHONE_PAGE_PADDING` | 16 | 页面左右留白 |
| `TAB_BAR_HEIGHT` | 58 | 底部导航高度（不含安全区） |
| `TOUCH_HIT_SLOP` | 8 | 小图标的命中扩展 |

`AppButton` / `AppInput` / `AppSelect` / `DateField` 已经内置：手机上高度自动抬到
44，字号抬到 15（Web 输入框 16，避免 iOS Safari 聚焦自动放大）。业务代码不用手写
`height={44}`。

## 3. 外壳（`layout/AppLayout.tsx`）

- 根部 `SafeAreaProvider`，外壳用 `useSafeAreaInsets()` 给顶栏加 `paddingTop`、
  给底部导航加 `paddingBottom`，页面滚动容器留出底部导航高度的空白。
- 全站仍只有一个纵向滚动容器，但已支持：
  - 下拉刷新（`context/PageRefreshContext`）
  - iOS 键盘 inset（`automaticallyAdjustKeyboardInsets`）
  - `keyboardShouldPersistTaps="handled"`、`keyboardDismissMode`
- 手机端顶栏只保留「菜单 / 返回、主题 / 通知 / 头像」，外观设置收进头像菜单。
- **手机端不渲染面包屑**：`PageShell` 在 `isPhone` 时直接用页面标题当 H1（20/600），
  桌面 / 平板仍是「分组 / 页面」的面包屑。需要强制走标题形态的页面传
  `hideBreadcrumb`（如看板次级页，PC 上也按根页面处理）。
- 手机端底部导航（`layout/MobileTabBar.tsx`）：首页 / 电站 / 工单（营账为账单）/
  我的 / 更多。侧边抽屉仍保留，供平板与深层跳转使用。
- 抽屉：原生驱动滑入动画、遮罩淡入、86% 屏宽、右上角关闭键、安卓返回键先关抽屉、
  路由变化自动收起。

### 左上角按钮：菜单还是返回

`navigation/tabRoutes.ts` 是底部导航路由的唯一来源，`isTabRootPath()` 只做**精确匹配**：

| 当前路径 | 左上角按钮 |
|---|---|
| `/oam/home`、`/oam/station-dashboard`、`/oam/work-orders`、`/profile`、`/menu`（营账为电站/设备/账单） | 菜单（打开抽屉） |
| 其余一切：`/oam/device`、`/oam/work-orders/detail`、`/oam/boards` 等 | 返回（`router.back()`） |

没有历史栈时（深链直接打开详情页）回落到当前平台的首页 tab
（`fallbackTabHref`）。桌面端不受影响，仍然是折叠侧边栏按钮。

### 下拉刷新怎么接

工具栏自带刷新按钮的页面**无需改动**：`TableToolbar` 会把 `onRefresh` 注册给外壳。
自定义页面：

```tsx
import { usePageRefresh } from '@/context/PageRefreshContext'

usePageRefresh(() => load(page, pageSize, filters, activeTitle))
```

不注册的页面不会有下拉手势。

## 4. 列表：`DataTable` 的手机卡片

桌面（`≥1024`）仍是真表格（横向滚动 + 右侧固定操作列 + hover）。
手机走卡片，规则：

```tsx
<DataTable
  columns={columns}
  rows={rows}
  onRowPress={(row) => router.push(`/oam/device-detail?id=${row.id}`)}
/>
```

列上的手机会话标记：

| 标记 | 含义 | 默认行为（不写时） |
|---|---|---|
| `mobile: 'primary'` | 卡片标题 | 标题匹配 `名称/姓名/电站/标题/主题` 的第一列，否则第一列 |
| `mobile: 'status'` | 右上角状态标签 | 标题包含「状态」的第一列 |
| `mobile: 'secondary'` | 副信息（最多 2 个） | 按列顺序自动补足 2 个 |
| `mobile: 'hidden'` | 不在卡片里出现 | 无 |

其余列收进「展开全部字段（n）」，操作列固定在卡片底部。
`mobileTitle` 可以给卡片一个更短的标题（例如表格里叫「设备SN号」，卡片上叫「SN」）。

- 加载中且无数据 → 卡片骨架屏；已有数据刷新 → 底部「正在刷新…」，不闪屏。
- `TablePager` 在手机只显示「上一页 / 当前页 / 下一页」，不再挤 8 个按钮。

### 列表外层不再套卡片

手机端的行本身就是一张白卡，外层再包一层 `TableCard` 会变成「卡片套卡片」。
`TableCard` 在 `isPhone` 时只输出「页签 + 工具栏 + 列表」三个块，不带 CardBox
（底色 / 描边 / 圆角 / 内边距），页面 → 列表只剩一层；桌面端保持原来的白卡。

同理，看板次级页的 `ChartCard` 在手机上用 `plain` 模式（`ChartCard plain`），
只保留内容区、不画外框，避免「白卡里再嵌一组筛选 + 省份卡」。

`FilterCard`（筛选区）不属于列表容器，手机上仍然保留自己的卡片样式。

## 5. 筛选：自动折叠

`FilterGrid` 在手机上默认只露前 2 行，其余收进「展开更多筛选（n）」。
15 个列表页零改动即生效；需要调整：

```tsx
<FilterGrid primaryRows={3} collapsible={false}>…</FilterGrid>
```

## 6. 弹层：手机一律底部弹层

- `AppModal` / `AppDrawer` / `ConfigPanel` 在手机上自动切换为
  `components/kit/AppSheet.tsx`（遮罩淡入、面板上滑、键盘上推、底部安全区）。
- 桌面仍保持居中 Dialog / 右侧抽屉。
- 关闭键 36–44px，输入框 44px。

## 7. 图表：按点位宽度抬画布

`chartCanvasWidth()`（`components/charts/chartKit.ts`）按「点位数 × 最小槽宽」计算
画布：手机 30px/点、桌面 22px/点，超出容器就横向滚动，并在手机上显示滚动条提示。
手机端刻度字号 11/10，桌面 10/9。

## 8. 网络：超时与重试（`lib/api/client.ts`）

- 普通请求 15 秒超时，GET 自动重试 1 次（间隔 400ms）。
- 上传 / 下载 60 秒超时。
- 超时、取消、断网分别给出中文提示，不再无限转圈。

## 9. Web 专项（`app/+html.tsx`）

- `viewport-fit=cover`：否则 `env(safe-area-inset-*)` 恒为 0。
- 去掉安卓 Chrome 点击蓝框（`-webkit-tap-highlight-color`）。
- `overscroll-behavior-y: contain`：不让整页橡皮筋抢走页面内滚动。
- `min-height: 100dvh`：地址栏收起时不再留白。

## 10. 自检

```bash
npm run typecheck
npm run audit          # pages + ui + mobile
npm run export:web
```

手机视口截图（需要本地 Chrome / Edge）：

```bash
# 启动 dev server 后
node scripts/mobile-shot.cjs http://localhost:8081/oam/device shot.png 390 844
# 打开抽屉等交互态：第 6 个参数是 aria-label
node scripts/mobile-shot.cjs http://localhost:8081/oam/device drawer.png 390 844 "切换侧边栏"
```

脚本会额外打印 `scrollWidth - innerWidth`，非 0 就说明页面横向溢出。

## 11. 国内首页看板（`app/(dashboard)/oam/home.tsx`）

### 11.1 手机：看板收敛成入口 + 次级页

手机首页只保留两块看板的入口卡（`BoardEntryCard`：标题 + 期间/数量 + 「查看」），
点击进入次级页 `/oam/boards?tab=province|manager`，**筛选和列表都在次级页**：

```
首页（手机）
├─ 指标卡（电站数量 / 装机容量 / 四个发电量指标）
├─ 全国省市发电看板  2026年11月 · 8 个省份 · 满发小时数   [查看 >]
└─ 运维经理看板      2026年11月 · 3 位运维经理            [查看 >]

/oam/boards?tab=province      ← 页面根标题「省份达成明细」
└─ 模式分段 + 月份 + 年/月 + 导出，下面是省份卡（可下钻电站明细）

/oam/boards?tab=manager       ← 页面根标题「经理达成明细」
└─ 月份 + 年/月，下面是经理卡（可跳运维目标看板）
```

**次级页是「根页面」形态**，不要再往上加层级：

- `PageShell` 传 `hideBreadcrumb` → 不渲染面包屑，标题直接作为页面 H1
  （手机端本来就不显示面包屑，这个 prop 是为了让 PC 打开次级页时也按根页面处理）；
- 不再有「返回首页」按钮 —— 顶栏左上角在非 tab 页就是返回键；
- `ChartCard` 传 `hideHeader` → 卡片不再重复一遍标题，只保留内容区。

实现方式：`home.tsx` 导出 `OamHomeScreen({ view })`，`view` 取
`'full' | 'province' | 'manager'`。路由 `app/(dashboard)/oam/boards.tsx` 只是
按 `tab` 参数渲染 `view`，**数据加载、筛选、下钻逻辑全部复用同一份**，
不要为新页面复制一套。`view !== 'full'` 时隐藏指标卡与另一块看板，
并跳过统计接口（`loadStatistics` 里 `if (pageView) return`）。

PC Web 不受影响：`isPhone && !pageView` 才渲染入口卡，桌面继续是并排看板 +
标题栏筛选 + 9 张/页轮播。

### 11.2 手机端的另外三条固定规则

1. **指标卡紧凑布局**：`ProductionStat` 传 `compact` 后变成「标题 / 数值+单位 /
   进度条 + `达成 xx%`」三行。原来是把「达成率：」、进度条、百分比塞在一行，
   2 列卡片每格只有约 110px，百分比会被裁掉。
2. **筛选整行铺满**：手机端不再把控件塞在 `ChartCard` 标题右侧，而是渲染
   `phoneBoardFilters`（模式分段 → 月份 + 年/月 → 导出），控件 44px 高。
3. **省份卡不分页**：手机端 `boardRows = provinceRows`（全量）、
   `provinceCardWidth = '100%'`，不自动轮播、不显示左右箭头与页码圆点；
   桌面/平板仍是 9 张一页 + 自动轮播。

运维经理看板同样把「月份 + 年/月」下移到内容区（`phonePeriodControls`）。

## 12. 页面一致性规则（全站）

新增页面按这四条写，就不用再单独「适配手机」：

| 规则 | 组件 | 手机端行为 |
|---|---|---|
| 页头标题 | `PageShell` / `PageBreadcrumb` | 不显示面包屑，`title`/`pageTitle` 直接渲染成 H1（20/600） |
| 列表容器 | `TableCard` / `CardBox flatOnPhone` | 不再套白卡，内容直接铺在页面底色上；桌面端保持卡片 |
| 页面返回 | `AppHeader` | 只在顶栏，页内不要再放「返回」按钮（如 `device-detail` 已按此隐藏） |
| 分区卡片 | `CardBox` / `ChartCard` | 仍是卡片（表单分区、图表需要边界），但不要再套「卡片里装列表卡片」 |

### 12.1 表单：吸底操作条 + 未保存拦截

```tsx
// 底部操作条：手机吸底、桌面行内
<FormActions>
  <AppButton variant="default" onPress={back}>取消</AppButton>
  <AppButton variant="primary" onPress={save}>保存</AppButton>
</FormActions>

// 有改动时返回会弹确认
const { dialog } = useUnsavedGuard(dirty, bypassRef)
return <PageShell title="…">{dialog}…</PageShell>
```

`bypassRef` 在保存成功、主动跳转前置为 `true`，避免自己的跳转被拦截。

### 12.2 加载态、空态、筛选

- 页面级加载用骨架屏（`CardsSkeleton` / `ListCardSkeleton` / `TableSkeleton`），
  不要再 `<Spinner />` 铺一整屏；
- 空态统一 `<EmptyState title text icon action />`，带一个「下一步」按钮；
- 筛选折叠时 `FilterGrid` 会自动把已填写的条件渲染成 chips，**点 chip 上的 × 直接清除该项**。

### 12.2.1 手机端筛选：改到次级页

手机上 `FilterCard` 不再内联铺开筛选表单，而是收敛成一条：

```
[ 筛选（2） ]  已选条件 chips…                        [ 查询 ]
```

- 点「筛选」→ 打开 `/filters` 次级页（`app/(dashboard)/filters.tsx`），
  表单完整展示（`FilterGrid` 在次级页里**不折叠**，通过 `FilterPageContext` 控制）；
- 底部吸底「重置 / 查询」；点「查询」调用列表页自己的查询回调并返回；
- 机制：`FilterCard` 把表单与从 `actions` 里解析出的「查询 / 重置」回调注册进
  `context/FilterSessionContext.tsx`；列表页保持挂载，所以状态不会丢。
- 页面侧零改动：48 个使用 `FilterCard` 的列表页自动生效；桌面端仍是内联筛选 + 右上角按钮。
- 次级页没有会话时（例如直接访问 `/filters`）会显示空态与「返回」。

### 12.2.2 手机端「选择电站」：改到次级页

电站选择器同样从弹窗改成次级页 `/select-station`（`app/(dashboard)/select-station.tsx`）：

- 页面侧仍是 `<StationSelectField>` / `<StationPicker>`，手机端点开跳页、选完回填；
- 机制：`context/StationSelectContext.tsx` 保存候选列表与回调，
  页面里用 `StationSelectModal embedded`（同一个组件，去掉弹窗外壳）渲染搜索 + 表格 + 分页；
- 桌面端保持原弹窗（`StationSelectModal` 未传 `embedded`）。

### 12.3 反馈与格式化

- 主按钮 / 危险按钮 / tab 切换带触感：`lib/haptics.ts`（`tapFeedback` / `successFeedback` / `warningFeedback`），Web 自动跳过；
- 数字格式统一走 `lib/format.ts`（`formatNumber` / `formatPercent` / `formatUnit` / `formatCapacity`），不要各页各写 `toFixed`。

### 12.3.1 图片上传：拍照 / 相册 / 文件

现场上传设备铭牌、组串图纸统一用 `ImageSourceSheet`（`components/kit/ImageSourceSheet.tsx`）：

```tsx
<ImageSourceSheet open={open} onClose={close} onSelect={(source) => void runUpload(source)} />
```

- `camera` → `pickFromCamera()`（`lib/imagePicker.ts`，quality 0.7 压缩，需 CAMERA 权限）
- `library` → `pickFromLibrary()`
- `file` → 保持 `expo-document-picker`（Web 只有这一条）

Android 清单已声明 `android.permission.CAMERA`（`android/app/src/main/AndroidManifest.xml`），
iOS 文案在 `app.config.js` 的 `expo-image-picker` 插件里。

### 12.3.2 日期选择：手机走系统选择器

`DateField`（`components/kit/DateField.tsx`）按 `mode` 分流：

| 平台 / 模式 | 交互 |
|---|---|
| 手机 + `date` | **系统日期选择器**：iOS 是底部弹层 + 滚轮，Android 是系统日期对话框 |
| 手机 + `month` / `datetime` | 自绘面板（系统 picker 没有「只选月份」，时间要日期+时间两步） |
| 桌面 / Web | 自绘面板（保持原有 AntD 风格） |

依赖：`@react-native-community/datetimepicker`（SDK 57 对应 9.1.0）。

### 12.4 滚动位置

外壳（`layout/AppLayout.tsx`）按路由记住滚动 offset，从详情返回列表会自动回到原位置。

已经按这套规则改过的页面（除列表页自动生效外）：

- `oam/work-orders/timeline`：可电站列表 / 时间线的空态与分组卡
- `oam/station-dashboard`：电站表格与空态
- `oam/realtime`、`charging/realtime`、`oam/device-monitor`、`charging/device-monitor`：
  直流 / 交流实时表
- `oam/work-orders/string-order`：异常组串列表
- `oam/statistics/objectives-panel`：列表空态
- `oam/device-detail`：页内「返回」按钮在手机上隐藏
- `oam/device-edit`、`oam/station-edit`、`oam/system/account-edit`：吸底操作条
  （`device-edit` 另有未保存拦截）

## 13. 手机端「加载更多」

列表页给 `TablePager` 传 `onLoadMore` + `loadedCount` 后，手机上不再显示翻页按钮，
改为底部「加载更多（已显示 10/128）」；加载完显示「已全部加载（共 128 条）」。
桌面端仍是页码分页。

页面侧只需要把 `load` 支持追加：

```tsx
const load = async (page, size, filters, options?: { append?: boolean }) => {
  const body = await getPage({ current: page, pageSize: size, ...filters })
  const list = body.data ?? []
  if (options?.append) setRows((prev) => [...prev, ...list])
  else setRows(list)
}

<TablePager
  total={total}
  loadedCount={rows.length}
  onLoadMore={() => void load(page + 1, pageSize, filters, { append: true })}
  onPageChange={(next) => void load(next, pageSize, filters)}
/>
```

已接入（31 个列表页）：设备列表、工单列表、电站列表（运维/营账）、电费账单、角色管理（运维/营账）、
用电量确认单、告警分类/映射、告警策略、字典项、组串信息（运维/营账）、区域分析、电站分析、
告警/收益/工单统计、设备分类（营账）、结算组织（营账）、操作日志（运维/营账）、登录日志（运维/营账）、
线路连接、账龄统计、违约金、减排统计、巡检工单。

未覆盖的 18 个页面分两类，需要单独处理：

- `setPage` + `useEffect` 驱动的分页（如 `charging/setting`、`ongrid`、`price`、`oam/realtime`、
  `objectives-report`）：要在 effect 里判断「是翻页还是追加」，加一个 `appendRef` 即可；
- 自带二次分页逻辑的页面（`huawei/*`、`work-orders/timeline`、`dictionary`）：先确认它的
  数据源是否需要累加。

## 14. 图表全屏

`ChartCard` 在传了 `height`（图表卡）时右上角会出现「全屏」按钮，
点开后用 RN `Modal` 全屏渲染同一份 children —— 图表组件会按新容器宽度重新测量重绘，
点按取值等交互照常可用。桌面端、看板页（无 `height`）不受影响。

## 15. 会话级状态保持

`lib/useSessionState.ts`：切页 / 切 tab 回来时保留筛选条件（只存内存，重启清空）。
已接入：设备列表（`oam.device.filters`）、工单列表（`oam.workOrders.filters`）。
滚动位置另由外壳按路由记忆。

## 16. 错误态、空态与提示

- 错误：统一用 `components/kit/ErrorState.tsx`（错误卡片 + 「重试」按钮）。
  不传 `onRetry` 时会自动复用页面通过 `usePageRefresh` 注册的加载函数，
  所以列表页不用逐个接线；目前 **59 个页面**已替换，纯 `<Alert variant="error">` 为 0。
- 空态：`EmptyState` 支持 `title / icon / action`；列表页的空态通过
  `DataTable emptyAction` 传入「重新加载」等操作（设备列表、工单列表、营账设备已接入）。
  内容型空态（如「暂无诊断概要」「请选择设备」）不需要操作按钮，保持纯文案。
- 提示：结果反馈统一走全局 toast（`context/ToastContext.tsx`）：
  - `toast.success('保存成功')` / `toast.error(...)` / `toast.warning(...)` / `toast.info(...)`，任意位置可调用；
  - 页面里用 `const [, setNotice] = useNotice()` 即可让原来的 `setNotice('…')` 自动弹 toast（默认 success，可传 `'warning'`）；
  - 已迁移 **全部 63 个页面**，内联 
otice 归零；
  - toast 浮在底部导航之上，滚动到列表中间也能看到（内联 notice 会随内容滚走）。
- 断网：`components/kit/OfflineBanner.tsx`（NetInfo）常驻顶部提示，恢复后自动消失。
- 校验失败：`context/ScrollControlContext.tsx` 提供 `scrollToTop()`，
  表单提交失败时把页面滚回顶部，错误字段不会被滚出视野。
- 键盘：登录页「账号 → 密码」、电站编辑「名称 → 负责人 → 手机号 → 业主电话」串了
  `onSubmitEditing` 聚焦链；手机号用 `phone-pad`，容量/经纬度用 `decimal-pad`。

## 17. 字体缩放与颜色

- 共享组件（按钮、底部导航、页面标题、指标栅格、列表卡片标签）都设了
  `maxFontSizeMultiplier`（1.2 / 1.3），系统字体放大不会撑破布局；
- 图标颜色统一走 `theme/colors` 的 gray token，暗色主题下自动变亮；
- 剩余硬编码色只出现在三处**刻意固定**的场景：光伏大屏 `overview.tsx`（深色大屏）、
  设备监测的摄像头占位块（始终深色）、AntD 语义色（`#52c41a` 等状态色），不需要跟主题变。

## 18. 还没做的（有意留到下一轮）

- **列表虚拟化**：接口按 10 条/页分页（或已全量加载后前端分页），`FlatList` 收益有限。
- **剩余 16 个分页页**：均为前端内存分页（数据已全量加载），加「加载更多」没有意义。
- **左右滑动关闭抽屉 / 弹层**：需要在 `react-native-gesture-handler` 上重做手势，
  当前用遮罩点击 + 安卓返回键。
- **拍照上传**：✅ 已接入（`expo-image-picker` + `ImageSourceSheet`，Android 已声明 CAMERA），
  iOS 侧需在真机首次构建时确认相机权限文案生效。
- **原生日期选择器**：✅ 已接入（`date` 模式走系统 picker；`month` / `datetime` 仍是自绘面板）。
- **图表全屏**：✅ 已接入（`ChartCard` 全屏按钮，竖屏按屏宽重绘）。
- **底部 Tab 换成 Expo Router `Tabs`**：需要把 4 个 tab 路由迁进 `(tabs)` 分组，
  会改变现有 URL 与导航结构（50+ 路由、审计脚本、深链都受影响），风险高于收益；
  目前用「滚动位置 + 会话筛选」近似达到同样的体验。
