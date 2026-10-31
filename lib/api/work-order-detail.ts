import { request } from '@/lib/api/client'

/**
 * OAM 工单详情 / 审核 API
 *
 * 源站没有通用的 `GET /v2/workOrder/{id}`，详情与审核都按工单类型拆分
 *（`src/api/oam/devops/index.ts` + `alarm.ts`）：
 *  - 告警消缺单 `orderInverterAlarm`
 *  - 巡检单     `orderInspection`
 *  - 组串维护单 `orderStringUphold`
 * 路径与源站保持一致，仅按 Expo 端约定补上网关前缀 `/api`。
 */

/** 工单类型（后端枚举，详情路径按此区分） */
export type WorkOrderType =
  | 'ALARM_LOSS_ORDER'
  | 'INSPECTION_ORDER'
  | 'STRING_UPHOLD_ORDER'

/** 审核结果：巡检单 / 组串维护单使用 PASS / NOT_PASS */
export type WorkOrderAuditResult = 'NOT_PASS' | 'PASS'

/** 审核结果：告警消缺单使用 PASS / REJECT */
export type AlarmAuditResult = 'PASS' | 'REJECT'

/** 工单详情（字段以源站 DevOpsApi.WorkOrderRow 为准） */
export type WorkOrderDetail = {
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
  createPerson?: null | string
  createdDate?: null | string
  /** 工单说明 */
  description?: null | string
  /** 延期结束时间 */
  extensionEndTime?: null | string
  /** 延期原因 */
  extensionRemark?: null | string
  /** 延期开始时间 */
  extensionStartTime?: null | string
  id: number | string
  /** 组串维护单：异常组串列表 */
  data?: StringUpholdItem[] | null
  /** 组串维护单：并网日期 */
  gridConnectionDate?: null | string
  /** 组串维护单：装机容量（kWp） */
  installCapacity?: null | number
  /** 巡检单：巡检项目列表 */
  itemList?: unknown[] | null
  operationMan?: null | string
  /** 备注 / 下一步建议 */
  remark?: null | string
  /** 摘要 */
  remarkPrompt?: null | string
  /** 组串维护单：报告结束时间 */
  reportEndTime?: null | string
  /** 组串维护单：报告开始时间 */
  reportStartTime?: null | string
  responsiblePerson?: null | string
  /** 组串维护单：年满发小时 */
  serviceHoursYear?: null | number
  siteName?: null | string
  /** 组串维护单：组串容量（kWp） */
  totalCapacity?: null | number
  workOrderAudit?: null | string
  workOrderAuditDesc?: null | string
  workOrderName?: null | string
  workOrderState?: null | string
  workOrderStateDesc?: null | string
  workOrderStepState?: null | string
  workOrderType?: null | string
  workOrderTypeDesc?: null | string
  [key: string]: unknown
}

/** 组串维护单 - 异常组串行（源站 DevOpsApi.StringUpholdItem） */
export type StringUpholdItem = {
  /** 附件相对地址 */
  attachmentUrlList?: string[]
  /** 检查结果 A-E */
  checkResult?: null | string
  checkResultDesc?: null | string
  checkResultRemark?: null | string
  id: number | string
  inverterName?: null | string
  inverterSn?: null | string
  /** 运维可行性 */
  pvType?: null | string
  pvTypeDesc?: null | string
  serviceHours?: null | number
  /** 附件预览地址 */
  showUrlList?: string[]
  /** 组串健康度 0-4 */
  stringHealthLevel?: null | number
  stringHealthLevelDesc?: null | string
  stringName?: null | string
  [key: string]: unknown
}

/** 组串维护单详情（含异常组串列表） */
export type StringUpholdDetail = WorkOrderDetail & {
  data?: StringUpholdItem[] | null
  gridConnectionDate?: null | string
  installCapacity?: null | number
  reportEndTime?: null | string
  reportStartTime?: null | string
  serviceHoursYear?: null | number
  totalCapacity?: null | number
}

/** 工单详情路径段（与源站 `getDetailSegment` 一致） */
const DETAIL_SEGMENT: Record<WorkOrderType, string> = {
  ALARM_LOSS_ORDER: 'orderInverterAlarm',
  INSPECTION_ORDER: 'orderInspection',
  STRING_UPHOLD_ORDER: 'orderStringUphold',
}

const WORK_ORDER_URL = '/api/aofei-work-order/v2/workOrder'

/** 工单类型对应的详情路径段；未知类型返回空串 */
export function getDetailSegment(workOrderType?: null | string) {
  return DETAIL_SEGMENT[workOrderType as WorkOrderType] ?? ''
}

/**
 * 工单详情
 *
 * 详情接口必须带类型：原站按类型拆分，通用接口不存在。
 * 未登录时 envelope 仍可能是 HTTP 200 + `{ code: 401, data: null }`，
 * 由 client 抛出 ApiError，调用方按错误态处理。
 */
export function getWorkOrderDetail(
  id: string,
  workOrderType: WorkOrderType
) {
  const segment = getDetailSegment(workOrderType)
  if (!segment) {
    throw new Error(`未知的工单类型：${workOrderType || '(空)'}`)
  }
  return request<WorkOrderDetail | null>(
    `${WORK_ORDER_URL}/${segment}/${encodeURIComponent(id)}`
  )
}

/** 组串维护单详情（含异常组串列表，路径与通用详情一致） */
export function getStringUpholdDetail(id: string) {
  return request<StringUpholdDetail | null>(
    `${WORK_ORDER_URL}/orderStringUphold/${encodeURIComponent(id)}`
  )
}

/** 审核巡检单（POST /orderInspection/audit，audit 取值 PASS / NOT_PASS） */
export function auditInspectionOrder(data: {
  audit: WorkOrderAuditResult
  auditRemark?: string
  id: number | string
}) {
  return request<WorkOrderDetail | null>(`${WORK_ORDER_URL}/orderInspection/audit`, {
    body: data,
    method: 'POST',
  })
}

/** 审核组串维护单（POST /orderStringUphold/audit） */
export function auditStringUphold(data: {
  audit: WorkOrderAuditResult
  auditRemark?: string
  id: number | string
}) {
  return request<WorkOrderDetail | null>(
    `${WORK_ORDER_URL}/orderStringUphold/audit`,
    {
      body: data,
      method: 'POST',
    }
  )
}

/** 审核告警消缺单（POST /orderInverterAlarm/audit，audit 取值 PASS / REJECT） */
export function auditAlarmOrder(data: {
  audit: AlarmAuditResult
  auditRemark?: string
  id: number | string
}) {
  return request<WorkOrderDetail | null>(
    `${WORK_ORDER_URL}/orderInverterAlarm/audit`,
    {
      body: data,
      method: 'POST',
    }
  )
}

/**
 * 审核工单（按类型分发到对应的审核接口）
 *
 * 源站 `detail.vue` 统一调用 `auditInspectionOrder`，组串维护单实际应走
 * `orderStringUphold/audit`；这里按类型分发，避免把审核提交到错误接口。
 * 告警消缺单的 `NOT_PASS` 对应后端枚举 `REJECT`。
 */
export function auditWorkOrder(params: {
  audit: WorkOrderAuditResult
  auditRemark?: string
  id: number | string
  type: WorkOrderType
}) {
  const { audit, auditRemark, id, type } = params
  if (type === 'ALARM_LOSS_ORDER') {
    return auditAlarmOrder({
      audit: audit === 'PASS' ? 'PASS' : 'REJECT',
      auditRemark,
      id,
    })
  }
  if (type === 'STRING_UPHOLD_ORDER') {
    return auditStringUphold({ audit, auditRemark, id })
  }
  return auditInspectionOrder({ audit, auditRemark, id })
}

/** 组串维护单保存入参（源站 DevOpsApi.StringUpholdUpdatePayload） */
export type StringUpholdUpdatePayload = {
  contactOwner?: string
  contactPhone?: string
  id: number | string
  list: Array<{
    attachmentUrlList: string[]
    checkResult?: null | string
    checkResultRemark?: string
    id: number | string
  }>
  remark?: string
}

/**
 * 保存组串维护单（源站 `updateStringUphold`：
 * POST /v2/workOrder/orderStringUphold/update）。
 *
 * 提交业主信息、每个异常组串的检查结果 / 其他说明 / 附件，以及「下一步建议」；
 * 与参考页一致，未做本地假成功，失败由页面展示后端原文。
 */
export function updateStringUphold(data: StringUpholdUpdatePayload) {
  return request<StringUpholdDetail | null>(
    `${WORK_ORDER_URL}/orderStringUphold/update`,
    { body: data, method: 'POST' }
  )
}
