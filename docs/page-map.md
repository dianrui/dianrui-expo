# 页面对照表（aofeine-yz → dianrui-expo）

参照项目根：`D:\projects\aofeine-yz\src\views\`
目标项目根：`D:\projects\dianrui-expo\app\(dashboard)\`

状态：`todo` 待重做 / `doing` 进行中 / `done` 已按契约重写 / `missing` 目标端缺页面 / `blocked` 后端不可用仅做空态

## OAM · 电站管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 国内首页 | `oam/powerstation/platform-homepage/index.vue` | `/oam/home` | `oam/home.tsx` | todo |
| 电站看板 | `oam/powerstation/station-dashboard/index.vue` | `/oam/station-dashboard` | `oam/station-dashboard.tsx` | todo |
| 电站列表 | `oam/powerstation/station/index.vue` | `/oam/station` | `oam/station.tsx` | todo |
| 电站新增/编辑 | `oam/powerstation/station/edit.vue` | `/oam/station-edit` | `oam/station-edit.tsx` | todo |
| 设备列表 | `oam/powerstation/device/index.vue` | `/oam/device` | `oam/device.tsx` | todo |
| 设备编辑 | `oam/powerstation/device/edit.vue` | `/oam/device-edit` | `oam/device-edit.tsx` | todo |
| 组串信息 | `oam/powerstation/string/index.vue` | `/oam/string` | `oam/string.tsx` | todo |
| 组串详情 | `oam/powerstation/string/edit.vue` | `/oam/string-detail` | `oam/string-detail.tsx` | todo |
| 实时监测 | `oam/powerstation/monitor/index.vue` | `/oam/realtime` | `oam/realtime.tsx` | blocked |
| 设备监测 | `oam/powerstation/device-monitor/index.vue` | `/oam/device-monitor` | `oam/device-monitor.tsx` | blocked |
| 获取电站（华为） | `oam/powerstation/huawei/powerstation/index.vue` | `/oam/huawei/powerstation` | `oam/huawei/powerstation.tsx` | todo |
| 获取设备（华为） | `oam/powerstation/huawei/device/index.vue` | `/oam/huawei/device` | `oam/huawei/device.tsx` | todo |

## OAM · 统计报表

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 发电量统计 | `oam/statistical/power-generation/index.vue` | `/oam/statistics/power-generation` | `oam/statistics/power-generation.tsx` | todo |
| 发电曲线 | `oam/statistical/curve/index.vue` | `/oam/statistics/curve` | `oam/statistics/curve.tsx` | todo |
| 减排统计 | `oam/statistical/emission/index.vue` | `/oam/statistics/emission` | `oam/statistics/emission.tsx` | todo |
| 运维目标报表 | `oam/statistical/objectives-report/index.vue` | `/oam/statistics/objectives-report` | `oam/statistics/objectives-report.tsx` | todo |
| 运维目标看板 | `oam/statistical/objectives-panel/index.vue` | `/oam/statistics/objectives-panel` | `oam/statistics/objectives-panel.tsx` | todo |
| 告警统计 | `oam/statistical/alarm/index.vue` | `/oam/statistics/alarm` | `oam/statistics/alarm.tsx` | missing |
| 工单统计 | `oam/statistical/work-order/index.vue` | `/oam/statistics/work-order` | `oam/statistics/work-order.tsx` | missing |
| 收益统计 | `oam/statistical/earning/index.vue` | `/oam/statistics/earning` | `oam/statistics/earning.tsx` | missing |

## OAM · 运维（DevOps）

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 告警消缺工单 | `oam/devops/work-order/alarm/list.vue` | `/oam/work-orders?type=ALARM_LOSS_ORDER` | `oam/work-orders/index.tsx` | todo |
| 巡检/组串工单 | `oam/devops/work-order/index.vue` | `/oam/work-orders?type=INSPECTION_ORDER` | `oam/work-orders/inspection.tsx` | todo |
| 工单详情 | `oam/devops/work-order/detail.vue` | `/oam/work-orders/detail` | `oam/work-orders/detail.tsx` | todo |
| 工单编辑 | `oam/devops/work-order/edit.vue` | `/oam/work-orders/edit` | `oam/work-orders/edit.tsx` | todo |
| 告警工单详情 | `oam/devops/work-order/alarm/detail.vue` | `/oam/work-orders/alarm-detail` | `oam/work-orders/alarm-detail.tsx` | todo |
| 一键派单 | `oam/devops/work-order/alarm/dispatch.vue` | `/oam/work-orders/dispatch` | `oam/work-orders/dispatch.tsx` | todo |
| 工单时间线 | `oam/devops/work-order-timeline/index.vue` | `/oam/work-orders/timeline` | `oam/work-orders/timeline.tsx` | todo |
| 巡检记录 | `oam/devops/maintenance/index.vue` | `/oam/work-orders/maintenance` | `oam/work-orders/maintenance.tsx` | todo |
| 组串工单编辑 | `oam/devops/work-order/string-order.vue` | — | — | missing |

## OAM · 系统管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 结算组织 | `oam/system/settlement-organ/index.vue` | `/oam/system/settlement-organ` | `oam/system/settlement-organ.tsx` | todo |
| 账号管理 | `oam/system/account/index.vue` | `/oam/system/account` | `oam/system/account.tsx` | todo |
| 账号编辑 | `oam/system/account/edit.vue` | `/oam/system/account-edit` | `oam/system/account-edit.tsx` | todo |
| 角色管理 | `oam/system/role/index.vue` | `/oam/system/role` | `oam/system/role.tsx` | todo |
| 角色编辑 | `oam/system/role/edit.vue` | `/oam/system/role-edit` | `oam/system/role-edit.tsx` | todo |
| 字典管理 | `oam/system/dictionary/index.vue` | `/oam/system/dictionary` | `oam/system/dictionary.tsx` | todo |
| 字典值 | `oam/system/dictionary-value/index.vue` | `/oam/system/dictionary-value` | `oam/system/dictionary-value.tsx` | todo |
| 登录日志 | `oam/system/log-login/index.vue` | `/oam/system/login-log` | `oam/system/login-log.tsx` | todo |
| 操作日志 | `oam/system/log-action/index.vue` | `/oam/system/action-log` | `oam/system/action-log.tsx` | missing |

## OAM · 告警管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 告警分类 | `oam/alarm/classification/index.vue` | `/oam/alarm/classification` | `oam/alarm/classification.tsx` | todo |
| 分类映射 | `oam/alarm/classification-mapping/index.vue` | `/oam/alarm/mapping` | `oam/alarm/mapping.tsx` | todo |

## OAM · 诊断分析

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 电站清洗分析 | `oam/analysis/cleaning/index.vue` | `/analysis/cleaning` | `analysis/cleaning.tsx` | todo |
| 电站分析 | `oam/analysis/powerstation/index.vue` | `/oam/analysis/power-station` | `oam/analysis/power-station.tsx` | todo |
| 组串健康度 | `oam/analysis/string-health/index.vue` | `/oam/analysis/string-health` | `oam/analysis/string-health.tsx` | todo |
| 组串/逆变器分析 | `oam/analysis/string-analysis/index.vue` | `/oam/analysis/string-analysis` | `oam/analysis/string-analysis.tsx` | todo |
| 区域分析 | `oam/analysis/area/index.vue` | `/oam/analysis/area` | `oam/analysis/area.tsx` | todo |
| 逆变器分析 | `oam/analysis/inverter/index.vue` | `/oam/analysis/inverter` | `oam/analysis/inverter.tsx` | todo |
| 异常组串分析 | `oam/analysis/unusual-string/index.vue` | `/oam/analysis/unusual-string` | `oam/analysis/unusual-string.tsx` | todo |

## 营账 · 电站管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 电站列表 | `power-station/list/index.vue` | `/charging/stations` | `charging/stations.tsx` | todo |
| 设备列表 | `power-station/pages/device-list/index.vue` | `/charging/devices` | `charging/devices.tsx` | todo |
| 设备信息 | `power-station/device/edit.vue` | `/charging/device-edit` | `charging/device-edit.tsx` | missing |
| 组串信息 | `power-station/table-page.vue` | `/charging/string` | `charging/string.tsx` | missing |
| 实时监测 | `power-station/device/realtime.vue` | `/charging/realtime` | `charging/realtime.tsx` | missing |
| 设备监测 | `power-station/device/monitor.vue` | `/charging/device-monitor` | `charging/device-monitor.tsx` | missing |

## 营账 · 电费管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 用电量确认单 | `power-station/charge/energy.vue` | `/charging/energy` | `charging/energy.tsx` | todo |
| 确认单详情 | `power-station/charge/energy-detail.vue` | `/charging/energy-detail` | `charging/energy-detail.tsx` | todo |
| 电费账单 | `power-station/charge/billing.vue` | `/charging/billing` | `charging/billing.tsx` | todo |
| 账单详情 | `power-station/charge/bill-detail.vue` | `/charging/billing-detail` | `charging/billing-detail.tsx` | todo |
| 账龄统计 | `power-station/pages/charge-aging/index.vue` | `/charging/aging` | `charging/aging.tsx` | todo |
| 违约金管理 | `power-station/pages/charge-liquidated/index.vue` | `/charging/liquidated` | `charging/liquidated.tsx` | missing |
| 计费管理 | `power-station/pages/charge-setting/index.vue` | `/charging/setting` | `charging/setting.tsx` | missing |
| 上网电量结算 | `power-station/pages/charge-ongrid/index.vue` | `/charging/ongrid` | `charging/ongrid.tsx` | missing |

## 营账 · 统计报表 / 系统配置 / 系统管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 发电量统计 | `power-station/stat/power-generation.vue` | `/charging/power-generation` | `charging/power-generation.tsx` | missing |
| 电价配置 | `power-station/pages/config-price/index.vue` | `/charging/price` | `charging/price.tsx` | missing |
| 购电方信息 | `power-station/pages/config-grid/index.vue` | `/charging/grid-connection` | `charging/grid-connection.tsx` | todo |
| 结算组织 | `power-station/pages/system-organ/index.vue` | `/charging/settlement-organ` | `charging/settlement-organ.tsx` | todo |
| 账号管理 | `power-station/pages/system-account/index.vue` | `/charging/account` | `charging/account.tsx` | missing |
| 角色管理 | `power-station/pages/system-role/index.vue` | `/charging/role` | `charging/role.tsx` | todo |
| 操作日志 | `power-station/table-page.vue` | `/charging/action-log` | `charging/action-log.tsx` | todo |
| 登录日志 | `power-station/table-page.vue` | `/charging/login-log` | `charging/login-log.tsx` | todo |

## 通用

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
| 登录 | `_core/authentication/login.vue` | `/signin` | `signin.tsx` | todo |
| 注册 | `_core/authentication/register.vue` | `/signup` | `signup.tsx` | todo |
| 个人中心 | `_core/profile/index.vue` | `/profile` | `profile.tsx` | todo |
| 分析工作台 | `dashboard/analytics/index.vue` | `/`（首页） | `index.tsx` | todo |

## 不在范围

模板自带演示页（`calendar`、`cards`、`charts`、`form-elements`、`basic-tables`、`images`、`videos`、`progress`、`alerts`、`avatars`、`badge`、`blank`、`buttons`、`documents`、`landing`、`error-404`、`migration`）不属于 aofeine 功能，且 `docs/migration-status.md` 已标注为最终清理对象；本轮不重写，待业务页完成后再删除。
