# 组件用法

**点瑞** 是一个 Expo 应用（不是独立的组件库）。统一用 `tsconfig.json` 里的路径别名从 `@/components/...` 引入。

```bash
npm install
npm run web
```

## 主题

```tsx
import { useThemeMode } from '@/context/ThemeContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

const { resolvedTheme, setColorMode, toggleTheme } = useThemeMode()
const { brandColor, config, setBrandPreset, setDensity } = useTemplateConfig()
```

- `useThemeMode` —— `light` | `dark` | `system`（持久化）
- `useTemplateConfig` —— 品牌色、密度、吸顶头部、内容最大宽度
- 强调色优先用 `brandColor`，不要写死绿色/蓝色

页头右侧的 **⚙** 面板可在运行时预览主题与品牌色。

## 布局外壳

```tsx
import { AppLayout } from '@/layout/AppLayout'
```

由 `app/(dashboard)/_layout.tsx` 使用，提供侧栏、页头、外观面板和内容内边距。

登录/注册页使用：

```tsx
import { AuthLayout } from '@/components/auth/AuthLayout'
```

## 弹窗、抽屉与菜单（Tamagui）

所有浮层都用 Tamagui 基础组件 —— 不使用 RN `Modal`、`Pressable` 遮罩或手写下拉面板：

| 需求 | 使用 |
|---|---|
| 居中弹窗 | `@/components/kit/Modal` 的 `AppModal` / `ConfirmModal`（Tamagui `Dialog`） |
| 右侧抽屉 | `@/components/kit/Drawer` 的 `AppDrawer`（Tamagui `Sheet`） |
| 页头 / 卡片菜单 | Tamagui `Popover`（`Popover.Trigger` + `Popover.Content`） |
| 分段切换 | Tamagui `Tabs`（`Tabs.List` + `Tabs.Tab`） |

`Popover` 与 `Dialog` 会挂到 Tamagui 根节点，因此 Web 与原生都能直接使用主题 token。

## 按钮

```tsx
import { AppButton } from '@/components/ui/Button'

<AppButton variant="primary" size="md" onPress={...}>保存</AppButton>
<AppButton variant="outline" size="sm">取消</AppButton>
```

主按钮使用当前品牌色。所有尺寸高度都是 **32px**（`xs` / `sm` / `md` 只在内边距与字号上有差别），与 32px 的 `AppInput` / `DateField` 对齐，按钮不会比旁边的输入框更高。表格行内可用 `height={28}`。

## 图标

所有图标来自 **[Lucide](https://lucide.dev)**（`lucide-react-native`）—— 图标不要手写 SVG 路径（图表、示意图、插画仍用 `react-native-svg`）。

```tsx
import { Bell, ChevronDown, X } from 'lucide-react-native'
import { NavIcon, UiGlyph, SunIcon, MoonIcon, MenuIcon, CloseIcon } from '@/components/icons'

<Bell size={20} color="#667085" strokeWidth={1.75} />   // 单次使用
<NavIcon name="chart" size={22} color={brandColor} />    // 侧栏 / 导航图标
<UiGlyph name="trash" size={16} color="#d92d20" />       // 行操作图标
```

规则：

- 线宽 `1.75`（密集场景 `1.6`），尺寸随容器（14 / 16 / 18 / 22），颜色取自 `theme/colors` 或品牌色 —— Lucide 不识别 `$token` 字符串。
- 图标按需打包（未使用的图标不会进包），直接按名字引入即可。
- `✕ ⋯ ▾ ‹ › ▶` 这类不是图标字符：请用 `X`、`Ellipsis`、`ChevronDown`、`ChevronLeft/Right`、`Play`。

## 反馈

```tsx
import { Alert } from '@/components/ui/Alert'
import { Tag } from '@/components/kit/Tag'
import { EmptyState } from '@/components/kit/EmptyState'

<Alert variant="success" title="已保存" message="个人资料已更新。" />
<Tag variant="success">运行中</Tag>
<EmptyState text="暂无数据" />
```

## 表单

```tsx
import { AppInput } from '@/components/form/Input'
import { Label } from '@/components/form/Label'
import { AppSelect } from '@/components/form/Select'
import { Checkbox } from '@/components/form/Checkbox'
import { Radio } from '@/components/form/Radio'
import { Switch } from '@/components/form/Switch'
import { AppTextArea } from '@/components/form/TextArea'
import { DateField } from '@/components/kit/DateField'
import { FormItem } from '@/components/kit/FormItem'

<FormItem label="账号" required error={errors.username}>
  <AppInput placeholder="请输入手机号" onChangeText={setUsername} />
</FormItem>
<FormItem label="所属组织">
  <AppSelect options={[{ value: 'a', label: '选项 A' }]} onChange={setValue} />
</FormItem>
<Checkbox label="记住账号" checked={on} onChange={setOn} />
<DateField value={month} onChange={setMonth} mode="month" />
```

`DateField` 已内置中文星期与「年 / 月 / 日」视图，不要另行引入日期库。

## 表格

```tsx
import { DataTable } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell, TableCard } from '@/components/kit/TableShell'
```

| 组件 | 作用 |
|---|---|
| `DataTable` | 列定义 + 空状态 + 固定操作列（Ant Design 语义） |
| `TablePager` | 共 N 条 / 每页条数 / 上一下一页（中文文案，无需再包一层） |
| `TableToolbar` | 导出、刷新、密度、列设置等行内工具栏 |
| `TableTabs` | 表格上方的分段页签 |

列宽有两种用法：不传 `fill` 时列宽是固定的像素值，合计超过容器就横向滚动；传 `fill` 时列宽只是比例基准，表格始终铺满容器宽度（容器变宽整体拉开，变窄按 `minWidth` 从各列余量里扣，压到最小宽度才横向滚动）。列数多、宽度合计不定的列表页建议加 `fill`。

## 图表（react-native-gifted-charts）

```tsx
import { SimpleBarChart } from '@/components/charts/SimpleBarChart'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { BarLineChart } from '@/components/charts/BarLineChart'
import { DualAxisBarLineChart } from '@/components/charts/DualAxisBarLineChart'
import { RingProgress } from '@/components/charts/RingProgress'
import { FunnelChart } from '@/components/FunnelChart'

<SimpleBarChart data={[10, 20, 15, 30]} />
<SimpleAreaChart series={[{ name: '发电量', data: [...], color: brandColor }]} />
```

- 柱状 / 面积 / 柱+折线 / 双轴图统一基于 `react-native-gifted-charts`（`BarChart` + `LineChart`），
  渐变依赖 `expo-linear-gradient`，颜色跟随明暗主题（`useChartColors`）
- `RingProgress`（圆环进度）与 `FunnelChart`（漏斗）仍是定向的 `react-native-svg` 绘制，
  gifted-charts 没有对应图形，不要为了统一而硬套
- 刻度文字用 `ChartAxisLabel` 渲染：gifted-charts 默认按刻度间距裁字，长刻度（`00:00`、`01-01`）会变成 `00…`
- 宽度仍由 `useContainerWidth` 量取，窄容器横向滚动；`height` 表示图表整体高度（`plotHeight` 负责换算绘图区）

## 布局与溢出

卡片、表格、图表都应撑满容器且不溢出：

- 图表通过 `useContainerWidth` 量取父容器宽度，不要用视口宽度
- 表格**只在紧凑模式**才包横向 `ScrollView`，绝不写 `horizontal={compact}`（Web 上嵌套纵向滚动会塌陷为 0 高度）
- 弹性文本行加 `minW={0}` + `numberOfLines`，标签不会顶破卡片

## 个人中心

`ProfileSidebar`（左侧卡片 + 纵向页签）配合 `@/components/profile` 下的 `BaseSetting` / `SecuritySetting` / `PasswordSetting` / `NotificationSetting`，`SettingRow` 是共用的开关行，与 Vue 参考项目的 `_core/profile` 一一对应。

## 文案规范（重要）

界面文案一律中文：

- 标题、按钮、表头、提示、空状态、日期与分页文案都用中文
- 行业单位与字段缩写保留原样：`kWh`、`MWp`、`kVA`、`SN`、`ESN`、`ID`、`IP`、`API`
- 不要使用英文占位文案（如 `Search...`、`No data`、`Save`）
- `npm run audit:ui` 会扫描 `app/`、`components/`、`layout/` 下的可见文案，出现英文即失败

## 页面清单与 UI 审计

```bash
npm run audit:pages   # 导航 href ↔ Expo Router 文件 + 品牌守卫
npm run audit:ui      # 首页重定向、演示页清理、文案中文校验、template-stats.json
npm run audit         # 两个都跑
npm run stats         # 刷新 docs/template-stats.json（npm pack 体积 + 文件统计）
```

CI 在每次 push/PR 时都会跑 typecheck、audit 和静态 Web 导出。

## 新增页面

1. 新建 `app/(dashboard)/my-page.tsx`
2. 在 [`navigation/navItems.ts`](../navigation/navItems.ts) 里挂菜单项
3. 优先复用 `PageBreadcrumb` / `PageShell` 与现有基础组件
4. 跑 `npm run typecheck` 和 `npm run audit`

## 演示素材

`assets/demo/` 下的用户/产品占位图都是**生成的假数据**（并非 TailAdmin 素材），正式上线前请替换为品牌素材。
