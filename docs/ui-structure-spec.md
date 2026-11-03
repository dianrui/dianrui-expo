# UI 结构契约（对照 aofeine-yz）

> 唯一参照：`D:\projects\aofeine-yz`（Vue 3 + Vben Admin + Ant Design Vue）。
> 本文件是页面重写的强制契约。**结构以参考页为准，控件用 Tamagui 实现，不自创布局。**

## 0. 三条硬规则

1. **结构照抄参考页**：区块顺序、区块数量、字段/列/操作按钮的名称与顺序，必须与对应 `.vue` 一致。参考页没有的区块不要加。
2. **控件只用 Tamagui**：不得再出现 `Pressable` 自绘控件、`react-native` 的 `Modal`、手写下拉面板。全部走 `components/kit/**` 或 `components/form/**`，其内部实现必须是 Tamagui 组件。
3. **功能不动**：接口调用、参数、校验、分页/筛选逻辑保持现有实现（`lib/api/*`），只替换视图层。

## 0.1 优先级：参考页 > 本文件骨架

本文件的骨架是"参考页用 AntD 表格/表单时"的默认写法。若参考页本身不是表格页（例如 `oam/powerstation/station/index.vue` 是三列卡片栅格 + 9 条/页分页），**按参考页实现**，不要硬套 `TableCard + DataTable`。

## 1. 参考页的三种骨架

### A. 列表页（`oam/components/table-page-layout.vue` / `power-station/components/list-page-view.vue`）

```
Page(title, description, extra=页头操作按钮)
├─ FilterCard            // 仅当有筛选字段；白色圆角卡，p=24(移动 16)
│   └─ Form horizontal   // 标签左对齐 92px，控件均分；1/2/3 列（手机/平板/宽屏）
│      └─ 重置 · 查询(primary)   // 宽屏绝对定位在右上，移动端换行右对齐
├─ TableCard             // 白色圆角卡，body padding 0
│   ├─ Tabs?             // 页签行（如设备类型、工单类型）
│   ├─ Toolbar?          // 批量操作按钮 + 已选择 N 项
│   │   └─ 右侧图标：导出 / 刷新 / 密度 / 列设置
│   └─ Body
│      ├─ Table         // 表头浅色、行 hover、操作列靠左对齐并固定在右侧、空态「暂无数据」
│      └─ Pagination    // 右对齐，第 x-y 条/总共 n 条，每页 10/20/50
```

页面内容外边距：`p-4`（移动）/ `p-5`（≥xl），卡片间距 24（移动 20）。

### B. 详情页

```
Page(title, description, extra=操作)
├─ Card 基本信息      → Descriptions（label/value 网格，3 列，移动 1 列）
├─ Card 分组 N        → Descriptions 或 DataTable（子列表）
└─ 底部操作条?        → 返回 / 编辑 / 删除（右对齐）
```

### C. 新建/编辑页

```
Page(title)
└─ Card 表单卡（分组标题）
   └─ FormItem(label + 必填星号 + 控件 + 错误文案 + 提示)
└─ 底部操作条：取消(默认) · 保存(primary)  // 右对齐，参考页在卡片底部
```

### D. 看板/统计页

```
Page(title, extra=周期切换)
├─ 指标卡行（MetricCard × 3~5，等宽栅格）
├─ FilterCard 或 工具行（单位切换、日期）
└─ ChartCard × N（标题 + 右上操作 + 图表区）
```

## 2. Ant Design → kit 映射（必须 1:1 使用）

| 参考实现 | 本项目 kit | 说明 |
|---|---|---|
| `<Page title description>` + `#extra` | `PageShell` | 页头不再渲染大标题：左侧为「菜单分组 / 页面标题」面包屑（分组见 `navigation/breadcrumb`），描述在其下，`extra` 放右侧页头按钮 |
| `<Card :bordered="false" rounded-xl shadow-sm>` | `CardBox` | 白底、圆角 12、1px 边框、轻阴影 |
| `a-form layout="horizontal"` | `FilterCard` + `FilterRow` | 标签 92px、控件 flex、移动端标签 84px |
| `a-input` | `AppInput`（Tamagui `Input`） | 高 32(中)/28(small)，清空按钮 |
| `a-select` | `AppSelect`（Tamagui `Select` + `Adapt`） | 占位「请选择」，可清空 |
| `a-date-picker` / `RangePicker` | `DateField` | 点击弹出日期面板（Tamagui `Popover`） |
| `a-textarea` | `AppTextArea`（Tamagui `TextArea`） | |
| `a-checkbox` | `Checkbox`（Tamagui `Checkbox` + `Indicator`） | |
| `a-switch` | `Switch`（Tamagui `Switch` + `Thumb`） | |
| `a-radio-group` | `Radio`（Tamagui `RadioGroup`） | 横/纵排布 |
| `a-table` | `DataTable` | 见 §4 表格契约 |
| `a-pagination` | `TablePager` | |
| `a-tabs` | `TableTabs`（Tamagui `Tabs`） | 下划线样式 |
| `a-tag` | `Tag` | success / processing / error / warning / default |
| `a-modal` | `AppModal`（Tamagui `Dialog`） | 标题、内容、footer 按钮 |
| `a-drawer` | `AppDrawer`（Tamagui `Sheet`，右侧） | |
| `a-descriptions` | `Descriptions` | 3 列，label 灰、value 深 |
| `a-statistic` | `MetricCard` / `Statistic` | 标题 + 数值 + 单位/趋势 |
| `a-progress` | `KitProgress`（Tamagui `Progress`） | |
| `a-avatar` | `KitAvatar`（Tamagui `Avatar`） | |
| `a-tooltip` | `Tooltip`（Tamagui `Tooltip`，需 `TooltipProvider`） | |
| `a-empty` | `EmptyState` | 「暂无数据」 |
| `a-spin` | `Spinner`（Tamagui） | |
| `a-alert` | `Alert`（现有，保留） | |

按钮：`<a-button type="primary|default|text|link" danger size="small|middle">` →
`<AppButton variant="primary|default|text|link|danger" size="sm|md">`，顺序与参考页一致（重置在前，查询/保存在后，右侧对齐）。
所有按钮统一高 **32px**（与 32px 输入框对齐）；`xs` 仅收窄内边距与字号，高度同为 32。

## 3. 栅格与间距

- 卡片间距 24；卡片内边距 24（移动 16）；表格卡 body `8 / 16 / 16`。
- 表单栅格：1 列（<768）、2 列（≥768）、3 列（≥1280），`gap-x: 24`、`gap-y: 20`。
- 数值/表格字号 14；次要说明 12；卡片标题 16/600；页面标题走页头面包屑（末级加深），页面内不再单独渲染 24/600 大标题。
- 断点：移动 <768，宽屏表格 ≥900。

## 4. 表格契约（DataTable）

- 表头：背景 `$gray2`，字重 600，字号 14，上下 padding 12、左右 8。
- 行：上下 padding 12、左右 8，底部分隔线，`hover` 背景 `$backgroundHover`。
- 列：`title / key / width / align / render`；最后一列为「操作」，**内容靠左对齐**（`align` 固定为 `left`），**横向滚动时固定在表格右边缘**（`fixed: 'right'` 由 kit 默认开启，无需页面传递），链接式按钮（`variant="link"`），危险操作用红色。
- 固定列：`fixed: 'right'` 的列钉在右边缘，滚动时始终可见；只有排在最后的连续固定列生效（操作列默认固定）。
- 铺满：`<DataTable fill />` 把卡片可用宽度按列宽比例分给每一列——容器变宽时整体拉开（右侧不留空），变窄时先从各列余量里扣（`minWidth`，不写按 72% 兜底），连最小宽度都放不下才退回横向滚动。窄表格（列宽合计小于容器）应当加 `fill`，表头此时最多折两行。
- 空态：居中「暂无数据」，保持表头。
- 密度：`small`（默认）/ `middle`，影响行 padding。
- 窄屏（<900）：退化为标签-值卡片列表（保持现有实现），不横向滚动。
- 分页：`TablePager` 右对齐；左侧文案「第 x-y 条/总共 n 条」；右侧每页选择 + 上一页/页码/下一页。

## 5. Tamagui 用法约定（v2.7.7）

- 常用原语：`YStack` / `XStack` / `Text`。v2 简写：`items`(=alignItems)、`justify`、`rounded`、`bg`、`px/py`、`gap`。
- 颜色只用主题 token（`$color`、`$gray*`、`$borderColor`、`$backgroundStrong`、`$accentBackground`…）或 `useTemplateConfig().brandColor`；禁止写死 hex（品牌色除外）。
- 禁止 `style={{}}` 内联样式与 `StyleSheet`（布局一律用 props）。
- 交互组件（Select/Checkbox/Switch/RadioGroup/Dialog/Sheet/Tabs/Tooltip/Popover）必须从 `tamagui` 导入，并按其复合 API 组合：

```tsx
<Select value={v} onValueChange={setV}>
  <Select.Trigger width="100%"><Select.Value placeholder="请选择" /></Select.Trigger>
  <Adapt when="sm" platform="touch"><Sheet modal><Adapt.Contents /></Sheet></Adapt>
  <Select.Content><Select.Viewport>
    {options.map(o => <Select.Item key={o.value} value={o.value} index={i}><Select.ItemText>{o.label}</Select.ItemText></Select.Item>)}
  </Select.Viewport></Select.Content>
</Select>
```

- `Dialog` / `Sheet` / `Popover` 自带 Portal，保持 `TamaguiProvider` 在根节点即可。
- `Tooltip` 需要祖先 `TooltipProvider`；在 `AppLayout` 外层补一个。
- 不许出现 `react-native` 的 `Pressable` / `Modal` / `TextInput`：可点击区域直接给 `XStack`/`YStack`/`Text` 加 `onPress`（Tamagui 原生支持 `hoverStyle`/`pressStyle`/`focusStyle`/`disabled`），弹窗用 `Dialog`，抽屉用 `Sheet`，下拉/菜单用 `Popover`，分段切换用 `Tabs`。
- 部分 RN 样式名不属于 Tamagui 的类型面（例如 `flexGrow`/`flexShrink`/`left`/`top`/`minWidth`/`maxWidth`/`zIndex`），请改用简写：`grow`/`shrink`/`l`/`t`/`minW`/`maxW`/`z`。
- 图标一律用 `lucide-react-native`（`strokeWidth` 1.75，颜色取 `theme/colors` 或品牌色，lucide 不认 `$token` 字符串）；手绘 `<Svg>` 只用于图表 / 示意图 / 插画。文字符号 `✕ ⋯ ▾ ‹ › ▶ « »` 属于图标，统一换成 `X` / `Ellipsis` / `ChevronDown` / `ChevronLeft` / `ChevronRight` / `Play` / `ChevronsLeft` / `ChevronsRight`。


## 6. 验收

每个批次完成后必须通过：

```bash
npm run typecheck      # 0 error
npm run audit          # pages + ui 守卫
```

并保证：页面中不再出现 `from 'react-native'` 的 `Modal` / `Pressable` 自绘下拉；
`grep -r "Pressable" app components/form components/kit` 只允许出现在非控件用途（如整行可点）且需说明。
