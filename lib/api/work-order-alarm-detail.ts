import { request } from '@/lib/api/client'

/**
 * OAM 告警消缺工单详情 / 审核 API
 *
 * 路径与 aofeine 源站（gfgj.aofeine.com）的 `AlarmOrderApi` 保持一致，仅按
 * Expo 端约定补上网关前缀 `/api`：
 *  - 详情：GET  /api/aofei-work-order/v2/workOrder/orderInverterAlarm/{id}
 *  - 审核：POST /api/aofei-work-order/v2/workOrder/orderInverterAlarm/audit
 */

const INVERTER_ALARM_URL = '/api/aofei-work-order/v2/workOrder/orderInverterAlarm'

/** 审核结果：通过 / 不通过（与源站 auditAlarmOrder 入参一致） */
export type AlarmOrderAudit = 'PASS' | 'REJECT'

/** 工单告警逆变器行（源站 AlarmOrderApi.Item） */
export type AlarmOrderItem = {
  /** 告警级别编码，URGENT 为紧急（其余按普通处理） */
  alarmLevel?: null | string
  /** 告警级别文案 */
  alarmLevelDesc?: null | string
  /** 告警类型名称 */
  alarmName?: null | string
  /** 告警类型编码 */
  alarmType?: null | string
  /** 附件相对地址（更新时回传用） */
  attachmentUrlList?: string[]
  /** 检查结果 / 修复 */
  checkResult?: null | string
  /** 检查结果备注 */
  checkResultRemark?: null | string
  /** 逆变器名称 */
  devName?: null | string
  id: number | string
  /** 附件预览地址 */
  showUrlList?: string[]
  workOrderId?: null | string
  [key: string]: unknown
}

/** 告警消缺工单详情（源站 AlarmOrderApi.Detail） */
export type AlarmOrderDetail = {
  /** 完成时间 */
  actualProcessingEndTime?: null | string
  actualProcessingStartTime?: null | string
  /** 派单时间 */
  appointTime?: null | string
  /** 审核备注 */
  auditRemark?: null | string
  /** 业主名 */
  contactOwner?: null | string
  /** 业主电话 */
  contactPhone?: null | string
  id: number | string
  /** 告警逆变器列表 */
  itemList?: AlarmOrderItem[] | null
  /** 下一步建议 */
  remark?: null | string
  /** 电站名称 */
  siteName?: null | string
  /** 审核状态：PASS / REJECT / PENDING_AUDIT */
  workOrderAudit?: null | string
  workOrderAuditDesc?: null | string
  workOrderName?: null | string
  workOrderState?: null | string
  workOrderStateDesc?: null | string
  [key: string]: unknown
}

/** 审核入参（源站 auditAlarmOrder） */
export type AlarmOrderAuditPayload = {
  audit: AlarmOrderAudit
  auditRemark?: string
  id: number | string
}

/**
 * 工单明细：基础信息 + 告警逆变器列表。
 *
 * 接口在未登录时返回 HTTP 200 + `{ code: 401, msg: 'NotLogin', data: null }`，
 * 由 client 抛出 ApiError；`data` 为 null 时调用方按“工单不存在”处理。
 */
export function getWorkOrderDetail(id: string) {
  return request<AlarmOrderDetail | null>(
    `${INVERTER_ALARM_URL}/${encodeURIComponent(id)}`
  )
}

/** 审核工单：`audit` 取 PASS / REJECT */
export function auditWorkOrder(data: AlarmOrderAuditPayload) {
  return request<AlarmOrderDetail | null>(`${INVERTER_ALARM_URL}/audit`, {
    body: data,
    method: 'POST',
  })
}
