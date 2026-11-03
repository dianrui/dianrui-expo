# 页面对照表（aofeine-yz → dianrui-expo）

参照项目根：`D:\projects\aofeine-yz\src\views\`
目标项目根：`D:\projects\dianrui-expo\app\(dashboard)\`

状态：`todo` 待重做 / `doing` 进行中 / `done` 已按契约重写 / `missing` 目标端缺页面 / `blocked` 后端不可用仅做空态

## OAM · 电站管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|国内首页|`oam/powerstation/platform-homepage/index.vue`|`/oam/home`|`oam/home.tsx`| done |
|电站看板|`oam/powerstation/station-dashboard/index.vue`|`/oam/station-dashboard`|`oam/station-dashboard.tsx`| done |
|电站列表|`oam/powerstation/station/index.vue`|`/oam/station`|`oam/station.tsx`| done |
|电站新增/编辑|`oam/powerstation/station/edit.vue`|`/oam/station-edit`|`oam/station-edit.tsx`| done |
|设备列表|`oam/powerstation/device/index.vue`|`/oam/device`|`oam/device.tsx`| done |
|设备编辑|`oam/powerstation/device/edit.vue`|`/oam/device-edit`|`oam/device-edit.tsx`| done |
|组串信息|`oam/powerstation/string/index.vue`|`/oam/string`|`oam/string.tsx`| done |
|组串详情|`oam/powerstation/string/edit.vue`|`/oam/string-detail`|`oam/string-detail.tsx`| done |
|实时监测|`oam/powerstation/monitor/index.vue`|`/oam/realtime`|`oam/realtime.tsx`| done |
|设备监测|`oam/powerstation/device-monitor/index.vue`|`/oam/device-monitor`|`oam/device-monitor.tsx`| done |
|获取电站（华为）|`oam/powerstation/huawei/powerstation/index.vue`|`/oam/huawei/powerstation`|`oam/huawei/powerstation.tsx`| done |
|获取设备（华为）|`oam/powerstation/huawei/device/index.vue`|`/oam/huawei/device`|`oam/huawei/device.tsx`| done |

## OAM · 统计报表

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|发电量统计|`oam/statistical/power-generation/index.vue`|`/oam/statistics/power-generation`|`oam/statistics/power-generation.tsx`| done |
|发电曲线|`oam/statistical/curve/index.vue`|`/oam/statistics/curve`|`oam/statistics/curve.tsx`| done |
|减排统计|`oam/statistical/emission/index.vue`|`/oam/statistics/emission`|`oam/statistics/emission.tsx`| done |
|运维目标报表|`oam/statistical/objectives-report/index.vue`|`/oam/statistics/objectives-report`|`oam/statistics/objectives-report.tsx`| done |
|运维目标看板|`oam/statistical/objectives-panel/index.vue`|`/oam/statistics/objectives-panel`|`oam/statistics/objectives-panel.tsx`| done |
|告警统计|`oam/statistical/alarm/index.vue`|`/oam/statistics/alarm`|`oam/statistics/alarm.tsx`| done |
|工单统计|`oam/statistical/work-order/index.vue`|`/oam/statistics/work-order`|`oam/statistics/work-order.tsx`| done |
|收益统计|`oam/statistical/earning/index.vue`|`/oam/statistics/earning`|`oam/statistics/earning.tsx`| done |

> 运维目标看板支持按经理深链：`/oam/statistics/objectives-panel?chargeperson=倪耿秋`
> （对应参考页 `/Statistical/operationAndMaintenanceTargetPanel/:defaultFullName`）。
> 国内首页「运维经理看板」的经理卡点击后即带该参数进入。

## OAM · 运维（DevOps）

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|告警消缺工单|`oam/devops/work-order/alarm/list.vue`|`/oam/work-orders?type=ALARM_LOSS_ORDER`|`oam/work-orders/index.tsx`| done |
|巡检/组串工单|`oam/devops/work-order/index.vue`|`/oam/work-orders?type=INSPECTION_ORDER`|`oam/work-orders/inspection.tsx`| done |
|工单详情|`oam/devops/work-order/detail.vue`|`/oam/work-orders/detail`|`oam/work-orders/detail.tsx`| done |
|工单编辑|`oam/devops/work-order/edit.vue`|`/oam/work-orders/edit`|`oam/work-orders/edit.tsx`| done |
|告警工单详情|`oam/devops/work-order/alarm/detail.vue`|`/oam/work-orders/alarm-detail`|`oam/work-orders/alarm-detail.tsx`| done |
|一键派单|`oam/devops/work-order/alarm/dispatch.vue`|`/oam/work-orders/dispatch`|`oam/work-orders/dispatch.tsx`| done |
|工单时间线|`oam/devops/work-order-timeline/index.vue`|`/oam/work-orders/timeline`|`oam/work-orders/timeline.tsx`| done |
|巡检记录|`oam/devops/maintenance/index.vue`|`/oam/work-orders/maintenance`|`oam/work-orders/maintenance.tsx`| done |
| 组串工单编辑 | `oam/devops/work-order/string-order.vue` | `/oam/work-orders/string-order?mode=edit` | `oam/work-orders/string-order.tsx` | done |
| 组串工单查看 | `oam/devops/work-order/string-order.vue` | `/oam/work-orders/string-order?id=..&mode=detail` | `oam/work-orders/string-order.tsx` | done |

## OAM · 系统管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|结算组织|`oam/system/settlement-organ/index.vue`|`/oam/system/settlement-organ`|`oam/system/settlement-organ.tsx`| done |
|账号管理|`oam/system/account/index.vue`|`/oam/system/account`|`oam/system/account.tsx`| done |
|账号编辑|`oam/system/account/edit.vue`|`/oam/system/account-edit`|`oam/system/account-edit.tsx`| done |
|角色管理|`oam/system/role/index.vue`|`/oam/system/role`|`oam/system/role.tsx`| done |
|角色编辑|`oam/system/role/edit.vue`|`/oam/system/role-edit`|`oam/system/role-edit.tsx`| done |
|字典管理|`oam/system/dictionary/index.vue`|`/oam/system/dictionary`|`oam/system/dictionary.tsx`| done |
|字典值|`oam/system/dictionary-value/index.vue`|`/oam/system/dictionary-value`|`oam/system/dictionary-value.tsx`| done |
|登录日志|`oam/system/log-login/index.vue`|`/oam/system/login-log`|`oam/system/login-log.tsx`| done |
|操作日志|`oam/system/log-action/index.vue`|`/oam/system/action-log`|`oam/system/action-log.tsx`| done |

## OAM · 告警管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|告警分类|`oam/alarm/classification/index.vue`|`/oam/alarm/classification`|`oam/alarm/classification.tsx`| done |
|分类映射|`oam/alarm/classification-mapping/index.vue`|`/oam/alarm/mapping`|`oam/alarm/mapping.tsx`| done |

## OAM · 诊断分析

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|电站清洗分析|`oam/analysis/cleaning/index.vue`|`/analysis/cleaning`|`analysis/cleaning.tsx`| done |
|电站分析|`oam/analysis/powerstation/index.vue`|`/oam/analysis/power-station`|`oam/analysis/power-station.tsx`| done |
|组串健康度|`oam/analysis/string-health/index.vue`|`/oam/analysis/string-health`|`oam/analysis/string-health.tsx`| done |
|组串/逆变器分析|`oam/analysis/string-analysis/index.vue`|`/oam/analysis/string-analysis`|`oam/analysis/string-analysis.tsx`| done |
|区域分析|`oam/analysis/area/index.vue`|`/oam/analysis/area`|`oam/analysis/area.tsx`| done |
|逆变器分析|`oam/analysis/inverter/index.vue`|`/oam/analysis/inverter`|`oam/analysis/inverter.tsx`| done |
|异常组串分析|`oam/analysis/unusual-string/index.vue`|`/oam/analysis/unusual-string`|`oam/analysis/unusual-string.tsx`| done |

## 营账 · 电站管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|电站列表|`power-station/list/index.vue`|`/charging/stations`|`charging/stations.tsx`| done |
|设备列表|`power-station/pages/device-list/index.vue`|`/charging/devices`|`charging/devices.tsx`| done |
|设备信息|`power-station/device/edit.vue`|`/charging/device-edit`|`charging/device-edit.tsx`| done |
|组串信息|`power-station/table-page.vue`|`/charging/string`|`charging/string.tsx`| done |
|实时监测|`power-station/device/realtime.vue`|`/charging/realtime`|`charging/realtime.tsx`| done |
|设备监测|`power-station/device/monitor.vue`|`/charging/device-monitor`|`charging/device-monitor.tsx`| done |

## 营账 · 电费管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|用电量确认单|`power-station/charge/energy.vue`|`/charging/energy`|`charging/energy.tsx`| done |
|确认单详情|`power-station/charge/energy-detail.vue`（线上以 `p__Charge__energy__look__index` 分包为准）|`/charging/energy-detail?id=`|`charging/energy-detail.tsx`| done |
|电费账单|`power-station/charge/billing.vue`|`/charging/billing`|`charging/billing.tsx`| done |
|账单详情|`power-station/charge/bill-detail.vue`（线上以 `p__Charge__billing__look__index` 分包为准）|`/charging/billing-detail?id=`|`charging/billing-detail.tsx`| done |
|生成电费账单|线上 `Charge/billing/generate/:id`（`p__Charge__billing__generate__index` 分包，四步向导）|`/charging/billing-generate`|`charging/billing-generate.tsx`| done |
|账龄统计|`power-station/pages/charge-aging/index.vue`|`/charging/aging`|`charging/aging.tsx`| done |
|违约金管理|`power-station/pages/charge-liquidated/index.vue`|`/charging/liquidated`|`charging/liquidated.tsx`| done |
|计费管理|`power-station/pages/charge-setting/index.vue`|`/charging/setting`|`charging/setting.tsx`| done |
|计费设置|`power-station/pages/charge-setting/edit.vue`（原站 `/Charge/setting/edit/:id`）|`/charging/setting-edit?id=`|`charging/setting-edit.tsx`| done |
|上网电量结算|`power-station/pages/charge-ongrid/index.vue`|`/charging/ongrid`|`charging/ongrid.tsx`| done |

## 营账 · 统计报表 / 系统配置 / 系统管理

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|发电量统计|`power-station/stat/power-generation.vue`|`/charging/power-generation`|`charging/power-generation.tsx`| done |
|电价配置|`power-station/pages/config-price/index.vue`|`/charging/price`|`charging/price.tsx`| done |
|购电方信息|`power-station/pages/config-grid/index.vue`|`/charging/grid-connection`|`charging/grid-connection.tsx`| done |
|结算组织|`power-station/pages/system-organ/index.vue`|`/charging/settlement-organ`|`charging/settlement-organ.tsx`| done |
|账号管理|`power-station/pages/system-account/index.vue`|`/charging/account`|`charging/account.tsx`| done |
|角色管理|`power-station/pages/system-role/index.vue`|`/charging/role`|`charging/role.tsx`| done |
|操作日志|`power-station/table-page.vue`|`/charging/action-log`|`charging/action-log.tsx`| done |
|登录日志|`power-station/table-page.vue`|`/charging/login-log`|`charging/login-log.tsx`| done |

## 通用

| 参考页 | 参考文件 | 目标路由 | 目标文件 | 状态 |
|---|---|---|---|---|
|登录|`_core/authentication/login.vue`|`/signin`|`signin.tsx`| done |
|注册|`_core/authentication/register.vue`|`/signup`|`signup.tsx`| done |
|个人中心|`_core/profile/index.vue`|`/profile`|`profile.tsx`| done |
|分析工作台|`dashboard/analytics/index.vue`|`/`（首页）|`index.tsx`| done |

## 不在范围

模板自带演示页（`calendar`、`cards`、`charts`、`form-elements`、`basic-tables`、`images`、`videos`、`progress`、`alerts`、`avatars`、`badge`、`blank`、`buttons`、`documents`、`landing`、`error-404`）不属于 aofeine 功能，已随「界面全中文」清理一并删除；`/migration` 保留为中文迁移占位页。
