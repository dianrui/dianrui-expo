# OAM 页面逐页迁移清单

源:`D:\projects\aofeine-yz/src/router/routes/modules/oam/*`(约 56 个路由)
目标:`D:\projects\dianrui-expo`(Expo Router)

状态:✅ 已迁 · 🟡 占位/部分 · ⏳ 子任务进行中 · ⛔ 后端不可用 · ❌ 未开始

## 电站管理(PowerStation)

| 源路由 | 页面 | 目标 | 状态 |
|---|---|---|---|
| `/PowerStation/platformHomepage` | 国内首页 | `/oam/home` | ✅ |
| `/PowerStation/powerStation` | 电站列表(运维看板) | `/oam/station-dashboard` | ✅ |
| `/PowerStation/powerStationList` | 电站列表(营账) | `/charging/stations` | ✅(营账) |
| `/PowerStation/device` | 设备列表 | `/oam/device` | ✅ |
| `/PowerStation/device/edit/:id` | 设备信息 | `/oam/device-edit` | ✅ |
| `/PowerStation/huawei/powerstation` | 获取电站 | `/oam/huawei/powerstation` | ✅(空态) |
| `/PowerStation/huawei/device` | 获取设备 | `/oam/huawei/device` | ✅(空态) |
| `/PowerStation/powerStation/edit/:id` | 电站信息 | `/oam/station-edit` | ✅ |
| `/PowerStation/string` | 组串信息 | `/oam/string` | ✅ |
| `/PowerStation/string/edit/:id` | 组串详情 | `/oam/string-detail` | ✅ |
| `/PowerStation/RealTimeMonitoring` | 实时监测 | `/oam/realtime` | ✅ |
| `/PowerStation/deviceMonitor` | 设备监测 | `/oam/device-monitor` | ✅ |

## 运维管理(DevOps)

| 源路由 | 页面 | 目标 | 状态 |
|---|---|---|---|
| `/DevOps/workOrder/ALARM_LOSS_ORDER` | 告警消缺工单 | `/oam/work-orders?type=ALARM_LOSS_ORDER` | ✅ |
| `/DevOps/workOrder/INSPECTION_ORDER` | 巡检工单 | `/oam/work-orders?type=INSPECTION_ORDER` | ✅ |
| `/DevOps/workOrder/STRING_UPHOLD_ORDER` | 组串维护工单 | `/oam/work-orders?type=STRING_UPHOLD_ORDER` | ✅ |
| `/DevOps/workOrderTimeline` | 工单时间线 | `/oam/work-orders/timeline` | ✅ |
| `/DevOps/workOrder` | 工单管理 | — | ❌ |
| `/DevOps/maintenance` | 巡检记录 | `/oam/work-orders/maintenance` | ✅(空态) |
| `/DevOps/workOrder/edit/:id` | 编辑工单 | `/oam/work-orders/detail` | 🟡 视图/部分动作 |
| `/DevOps/workOrder/look/:id` | 查看工单 | `/oam/work-orders/detail` | ✅ |
| `/DevOps/workOrderNew/stringEdit/:id` | 编辑组串单 | `/oam/work-orders/detail` | 🟡 |
| `/DevOps/workOrderNew/stringDetail/:id` | 查看组串单 | `/oam/work-orders/detail` | ✅ |
| `/DevOps/workOrderNew/stringAudit/:id` | 审核组串单 | `/oam/work-orders/detail` | 🟡 |
| `/DevOps/workOrderNew/inspectionEdit/:id` | 编辑巡检单 | `/oam/work-orders/inspection?mode=edit` | ✅ |
| `/DevOps/workOrderNew/inspectionDetail/:id` | 查看巡检单 | `/oam/work-orders/inspection` | ✅ |
| `/DevOps/workOrderNew/alarmEdit/:id` | 编辑告警单 | `/oam/work-orders/alarm-detail` | 🟡 |
| `/DevOps/workOrderNew/alarmDetail/:id` | 查看告警单 | `/oam/work-orders/alarm-detail` | ✅ |
| `/DevOps/workOrderNew/alarmAudit/:id` | 审核告警单 | `/oam/work-orders/alarm-detail` | 🟡 |
| `/DevOps/workOrderNew/addInspection` | 新建巡检单 | `/oam/work-orders/edit?type=INSPECTION_ORDER` | ✅ |
| `/DevOps/workOrderNew/alarmDispatch` | 一键派单 | `/oam/work-orders/dispatch` | ✅ |

## 诊断分析(Analysis)

| 源路由 | 页面 | 目标 | 状态 |
|---|---|---|---|
| `/Analysis/powerstation` | 电站分析 | `/oam/analysis/power-station` | ✅ |
| `/Analysis/powerPlantCleaningAnalysis` | 电站清洗分析 | `/analysis/cleaning` | ✅ |
| `/Analysis/StringInverterAnalysis` | 电站组串分析 | `/oam/analysis/string-analysis` | ✅ |
| `/Analysis/StringHealth/:defaultSiteId?` | 异常组串派单 | `/oam/analysis/string-health` | ✅ |
| `/Analysis/area` | 区域分析 | `/oam/analysis/area` | ✅(空态) |
| `/Analysis/inverter` | 逆变器分析 | `/oam/analysis/inverter` | ✅ |
| `/Analysis/string` | 异常组串分析 | `/oam/analysis/unusual-string` | 🟡 后端报错 |

## 统计报表(Statistical)

| 源路由 | 页面 | 目标 | 状态 |
|---|---|---|---|
| `/Statistical/powerGeneration` | 发电量统计 | `/oam/statistics/power-generation` | ✅ |
| `/Statistical/curve` | 发电曲线 | `/oam/statistics/curve` | ✅ |
| `/Statistical/operationsObjectivesReport/:defaultFullName?` | 运维目标报表 | `/oam/statistics/objectives-report` | ✅ |
| `/Statistical/operationAndMaintenanceTargetPanel/:defaultFullName?` | 运维目标看板 | `/oam/statistics/objectives-panel`（深链 `?chargeperson=姓名`） | ✅ |
| `/Statistical/emissionReduction` | 减排统计 | `/oam/statistics/emission` | ✅ |
| `/Statistical/alarm` | 告警统计 | — | ⛔ 500 |
| `/Statistical/workOrder` | 工单统计 | — | ⛔ 500 |
| `/Statistical/earning` | 收益统计 | — | ⛔ 500 |

## 系统管理(System)

| 源路由 | 页面 | 目标 | 状态 |
|---|---|---|---|
| `/System/settlementOrgan` | 结算组织 | `/oam/system/settlement-organ` | ✅ |
| `/System/account` | 账号管理 | `/oam/system/account` | ✅ |
| `/System/account/edit/:id` | 编辑账号 | `/oam/system/account-edit` | ✅ |
| `/System/role` | 角色管理 | `/oam/system/role` | ✅ |
| `/System/role/edit/:id` | 编辑角色 | `/oam/system/role-edit` | 🟡 详情 404,支持新增/部分编辑 |
| `/System/log/action` | 操作日志 | — | ⛔ MySQL 异常 |
| `/System/log/login` | 登录日志 | `/oam/system/login-log` | ✅ |
| `/System/dataDictionary` | 字典管理 | `/oam/system/dictionary` | ✅ |
| `/System/dataDictionaryValue/:keyId` | 字典数据 | `/oam/system/dictionary-value` | ✅ |

## 告警管理(AlarmManagement)

| 源路由 | 页面 | 目标 | 状态 |
|---|---|---|---|
| `/AlarmManagement/alarmClassification` | 告警分类 | `/oam/alarm/classification` | ✅ |
| `/AlarmManagement/alarmClassificationMapping` | 分类映射 | `/oam/alarm/mapping` | ✅ |

## 统计

- 总路由:约 56
- 已迁/已覆盖:约 44
- 子任务进行中:0
- 未开始:约 12(其中部分后端不可用)
