# 页面重写 Agent 作业书

> 每个页面重写子任务都按本文件执行。目标：**结构与 `aofeine-yz` 对应 `.vue` 一致，控件全部来自 Tamagui kit，数据逻辑保持不变。**

## 1. 必读顺序

1. `docs/ui-structure-spec.md` —— 结构契约（骨架、映射表、表格契约、Tamagui 约定）。
2. `docs/page-map.md` —— 找到你负责的「参考文件 → 目标文件」。
3. 参考页 `.vue` 全文（`D:\projects\aofeine-yz\src\views\...`）——**结构以它为准**。
4. 目标页 `.tsx` 现状 —— 保留其中的 `@/lib/api/*` 调用、类型、参数拼装、校验与分页逻辑。
5. 范例页：`app/(dashboard)/oam/system/role.tsx`（列表 + 筛选 + 工具栏 + 弹窗 + 列设置，写法照抄）。

## 2. 改动范围

- 只改分配给你的目标 `.tsx`（必要时可新建同目录子组件）。
- 不改 `components/**`、`lib/**`、`navigation/**`、其他页面。
- 缺少 kit 能力时：先看 `components/kit/*` 是否已有可复用组件；仍缺则**在报告里列出**，用最接近的现有组件临时替代（不要新造一套自绘控件）。

## 3. 结构对齐检查清单

- [ ] 页面外壳：`PageShell`（title/description/extra 与参考一致）。
- [ ] 列表页：`FilterCard`（字段数量、label、placeholder、顺序同参考）→ `TableCard`（tabs / `TableToolbar` / `DataTable` / `TablePager`）。
- [ ] 表格：列名、列顺序、宽度、对齐、操作列按钮文案与参考一致；空态「暂无数据」。
- [ ] 详情页：`Descriptions` 分组，label 文案同参考。
- [ ] 编辑页：`FormItem` 顺序、必填项、按钮文案（取消/保存）同参考。
- [ ] 弹窗：`AppModal` / `ConfirmModal`（删除二次确认），标题与按钮文案同参考。
- [ ] 文案用中文，与参考页完全一致（含「重 置」「查 询」这类空格写法可统一为「重置」「查询」）。
- [ ] 不新增参考页没有的区块、按钮、指标。

## 4. 控件替换检查清单

- [ ] 输入框 → `AppInput`；多行 → `AppTextArea`；下拉 → `AppSelect`（Tamagui Select）。
- [ ] 复选 → `Checkbox`；开关 → `Switch`；单选 → `Radio`（均为 Tamagui 实现）。
- [ ] 日期 → `DateField`（date/month/datetime）。
- [ ] 弹窗 → `AppModal`；删除确认 → `ConfirmModal`；右侧抽屉 → `AppDrawer`。
- [ ] 标签 → `Tag`；指标 → `MetricCard`/`Statistic`；进度 → `KitProgress`；头像 → `KitAvatar`。
- [ ] 页面里不再出现 `react-native` 的 `Modal`、`Pressable` 自绘下拉、`Platform.OS === 'web' && window.confirm`（改用 `ConfirmModal`）。
- [ ] 不写 `style={{}}`；颜色只用 token 或 `brandColor`。

## 5. 数据与行为

- 接口、参数、错误提示、分页大小（默认 10）、刷新/导出/密度/列设置行为保持可用；行为可以简化为统一 `Alert`/`notice` 文案，但**不能删功能**。
- 加载态用 `Spinner` 或表格 loading 遮罩；错误用 `Alert`（现有组件）展示。

## 6. 验收

```bash
npx tsc --noEmit     # 你负责的文件必须 0 error；他人并行文件的错请忽略并在报告注明
npm run audit        # 必须在仓库根执行且通过
```

## 7. 报告格式

- 文件：改了哪些
- 结构：`PageShell` / `FilterCard` / `TableCard` 区块与参考页的对应关系（一句话）
- 控件：列出用到的 kit 组件
- 未完成/缺口：缺的 kit 能力、参考页有但本轮未实现的功能
- 校验：`tsc` 结果、`audit` 结果
