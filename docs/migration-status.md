# aofeine → Dianrui 迁移状态

源项目:`D:\projects\aofeine-yz`(Vue 3 + Vben Admin + Ant Design Vue,约 60,689 行、160 个视图)
目标:`D:\projects\dianrui-expo`(Expo SDK 57 + Expo Router + Tamagui)

## 已迁移页面

### OAM 运维平台(`platform=oam`)

| 源模块 | 目标路由 | 说明 |
|---|---|---|
| 诊断分析 / 电站清洗分析 | `/analysis/cleaning` | 地区/电站树、逐日损失电量、组串污染度、AI 建议、地区报告 |
| 电站管理 / 电站列表 | `/oam/station` | 列表、详情、搜索、分页、同步 SN、删除 |
| 电站管理 / 新增编辑 | `/oam/station-edit?id=` | 新增/编辑、电站类别、枚举芯片 |
| 电站管理 / 设备列表 | `/oam/device` | 设备类型页签、筛选、状态、分页、删除 |
| 电站管理 / 设备详情 | `/oam/device-detail?id=` | 基础信息、动态参数(只读) |
| 电站管理 / 组串信息 | `/oam/string` | 设备列表 + 展开组串明细 |
| 电站管理 / 实时监测 | `/oam/realtime` | 省/市/电站树、设备分组、电表电量/逆变器实时指标 |
| 电站管理 / 设备监测 | `/oam/device-monitor` | 电站/设备选择、电表/逆变器实时指标 |
| 电站管理 / 国内首页 | `/oam/home` | 电站/容量/当年/当月发电量（实时 `/statistics`）、全国省市看板（`/progress`）与下钻（`/progress/site`）、运维经理漏斗 |
| 统计报表 / 发电曲线 | `/oam/statistics/curve` | 电站选择、基准日期、逐日发电量曲线 |
| 告警管理 / 告警分类 | `/oam/alarm/classification` | 名称搜索、级别标签、分页 |
| 告警管理 / 分类映射 | `/oam/alarm/mapping` | 名称/型号筛选、分页 |
| 统计报表 / 减排统计 | `/oam/statistics/emission` | 日/月/年粒度、日期、地区 |
| 系统管理 / 字典管理 | `/oam/system/dictionary` | 树扁平化、搜索、字典值下钻 |
| 系统管理 / 字典值 | `/oam/system/dictionary-value?keyId=` | 按 keyId 查询、分页 |
| 系统管理 / 登录日志 | `/oam/system/login-log` | 账号/姓名/类型筛选 |
| 系统管理 / 角色管理 | `/oam/system/role` | 搜索、状态、删除 |
| 系统管理 / 结算组织 | `/oam/system/settlement-organ` | 纳税人识别号、银行账户 |

### 营账平台(`platform=charging`)

| 源模块 | 目标路由 | 说明 |
|---|---|---|
| 电站列表 | `/charging/stations` | 搜索、分页、卡片/网格 |
| 设备列表 | `/charging/devices` | 复用设备页,营账后端 |
| 计费管理 / 账单 | `/charging/billing` | 结算组织/电站/月份/状态/合同约定超时筛选；生成电费账单（确认单核对校验）；一键下载（官方 PDF 打包 zip）；卡片查看/下载/删除/提醒/重签；分页 |
| 账单详情 | `/charging/billing-detail?id=` | 尖峰平谷电费构成 |
| 生成电费账单 | `/charging/billing-generate` | 四步向导（电站穿梭框 / 节能量确认 / 参数确认 / 生成结果），对应线上 `Charge/billing/generate/:id` |
| 电量确认单 | `/charging/energy` | 核对状态、发电/用电/上网电量、异常 |
| 确认单详情 | `/charging/energy-detail?id=` | 汇总指标、电表尖峰平谷读数 |
| 购电方信息 | `/charging/grid-connection` | 购售电方、编码、税率 |
| 系统 / 角色 | `/charging/role` | 复用角色列表 |
| 系统 / 结算组织 | `/charging/settlement-organ` | 复用结算组织 |
| 系统 / 登录日志 | `/charging/login-log` | 复用登录日志 |
| 系统 / 操作日志 | `/charging/action-log` | 120k+ 记录、模块/操作人/状态筛选 |

## 暂未迁移(后端限制)

| 能力 | 证据 |
|---|---|
| OAM 角色编辑 / 权限树 | `GET /aofei-system/role/{id}` → 404 |
| OAM 操作日志 | `t_oper_log_new` MySQL `Communications link failure` |
| OAM 工单 / 巡检 | 接口 0 条或 500 |
| OAM 实时监测 | `/aofei-online-monitor/...` → 404 |
| 华为云电站 / 设备 | 接口 200 但 0 条 |
| OAM 告警统计 / 收益统计 / 工单统计 | 接口 500 |
| 营账电价 / 电价类型数据 | 电价 0 条(类型 7 个) |

## 架构约定

- **登录**:`POST /auth-server/doLogin`,支持 oam / charging;token 原值放 `Authorization`(不带 Bearer),24h。
- **平台**:登录选择平台 → [lib/api/client.ts](../lib/api/client.ts) 设置请求头 `x-aofei-platform`,并决定原生端域名;Web 走 [scripts/dev-proxy.cjs](../scripts/dev-proxy.cjs)。
- **响应**:统一解包 `{code,data,msg}`;分页接口用 `requestBody` 保留 `total`;401 清会话。
- **导航**:[navigation/navItems.ts](../navigation/navItems.ts) 按平台过滤(`mainNav` = OAM,`chargingNav` = 营账)。
- **表格**:宽屏 `DataTable` 表格、窄屏卡片;分页统一 `TablePager`。

## 2026-11 增量（本轮）

| 模块 | 变更 |
|---|---|
| 品牌 | 侧栏 / 登录页改用 `assets/images/logo.png`；站点名称按登录平台区分（营账「电睿营账平台」/ 运维「电睿运维平台」，以 [lib/brand.ts](../lib/brand.ts) 为唯一来源），侧栏、登录页、浏览器标签页、404 页脚同步；`app.config.js` 应用名改为母品牌「电睿」，`audit-pages` 品牌守卫同步 |
| 组串信息 | 新增「疑似配置异常组串」预判弹窗（筛选 / 导出 / 勾选生成工单）、「批量同步组串配置」、设备行多选 |
| 组串信息 | 组串明细新增「历史记录」：按逆变器 SN 查询发电量 / 直流电流曲线，匹配组串编号并汇总最大/平均/最小；新增「工单历史」页签，按电站 + 逆变器 SN + 组串编号匹配组串维护单 |
| 工单 | 预判结果与「异常组串派单」可调用 `createWorkOrderStringHealth` 自动生成工单，一张工单含多个组串任务；组串维护单增加任务汇总 |
| 设备监测 | 摄像头实时流占位（LIVE / 流地址 / 离线态）、设备类型等硬件信息、顶部工具栏（自动刷新 / 刷新 / 网页端全屏） |
| 设备监测 | 逆变器实时页新增转化率卡片（直流输入、交流输出、转化率进度） |
| 设备列表 | 组串配置弹窗支持每个组串上传 JPG/PNG 图纸（≤10MB）、预览、删除，保存回写 `attachmentIdList` |
| 告警策略 | 新增「系统管理 → 告警策略」：按设备 SN 配置白名单 / 最低告警级别（全部、重要及以上、仅紧急）/ 原因；告警派单列表按策略过滤，设备列表与设备监测显示「免告警」标签。策略暂存本机 AsyncStorage，后端告警服务接入后切服务端 |
| 电费账单 | 补齐参考页右上角「生成电费账单」与「一键下载」（按当前筛选一次取满账单 → 逐条取 `getBillsPdf` → [lib/zip.ts](../lib/zip.ts) 无依赖打包 zip）；补结算组织 / 电站 / 合同约定超时筛选、卡片级 查看 / 下载 / 删除 / 提醒客户确认 / 重新签、详情弹窗 系统确认 / 重签 |
| 生成电费账单 | 新增独立向导页 `/charging/billing-generate`（对照线上 `Charge/billing/generate/:id` 的 umi 分包逐段还原）：电站穿梭框（搜索 / 全选 / 15 条一页 / 双向移动）、节能量确认表（状态三分支 + 预览 / 快速核对 / 快速生成）、电价信息表（6 列）、生成结果页；接口 `selectSite?statisticsMonth`、`energySaving`、`generatingEnergy`、`getPriceConfiguration`、`generateBills` 与原站一致；列表页在向导返回时自动重查 |

> 说明：`createWorkOrderStringHealth` 为后端既有但未抓包到请求体的接口，前端按业务字段发送；接口拒绝时在弹窗内原样提示。

## UI 结构对齐（2026-10 第二轮）

以 `aofeine-yz` 的 Ant Design Vue 页面为唯一结构基准，全部业务页重做一遍，控件统一换成 Tamagui：

- 契约:[ui-structure-spec.md](ui-structure-spec.md)（骨架、AntD→kit 映射、表格/表单/间距规则、Tamagui v2 用法）
- 对照表:[page-map.md](page-map.md)（每个参考 `.vue` → 目标路由 → 状态）
- 共享层:`components/kit/**`（PageShell/FilterCard/FilterGrid/TableCard/TableToolbar/DataTable/TablePager/Modal/Drawer/Descriptions/Tag/Statistic/ChartCard/FormItem/DateField …）与 `components/form/**`（Tamagui `Input`/`TextArea`/`Select`/`Checkbox`/`Switch`/`RadioGroup`）
- 交互控件来源:Tamagui 官方组件（`Dialog`/`Sheet`/`Tabs`/`Select`/`Checkbox`/`Switch`/`RadioGroup`/`Progress`/`Avatar`/`Tooltip`/`Popover`）；页面里不再有 `react-native` 的 `Modal`、自绘 `Pressable` 下拉或 `window.confirm`
- 首页 `/` 改为按平台重定向（OAM → `/oam/home`，营账 → `/charging/stations`），模板电商仪表盘已移除

各页已知降级项（AntD 有、kit 暂缺）写在对应页面文件头注释里，主要是：分组表头、可搜索/多选 Select、Tree、RangePicker、ECharts 组合图、zoom 全屏。

## 验证

```bash
npm run typecheck
npm run audit          # 路由 + 品牌守卫 + 首页重定向断言
npm run export:web
npm run web            # 自动启动本地 API 代理
```

CI 见 `.github/workflows/ci.yml`;Pages 部署见 `.github/workflows/deploy-pages.yml`。

## 遗留说明

- 原模板的演示页(Dashboard、Calendar、Forms、Tables、UI Kit、Landing)已删除，界面文案统一为中文；仅保留业务页与中文迁移占位页 `/migration`。
- 应用图标/启动图仍是模板占位图。
- 角色权限编辑、工单、实时监测需后端修复接口后再补。
