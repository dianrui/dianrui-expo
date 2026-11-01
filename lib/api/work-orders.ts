import { requestBody } from '@/lib/api/client'

/**
 * OAM 工单列表 API（告警消缺 / 巡检 / 组串维护）
 *
 * 路径与 aofeine 源站保持一致，仅按 Expo 端约定补上网关前缀 `/api`。
 * 源站只接受 GET（POST 会 405），且 `workOrderType` 是必填枚举，缺省会 500。
 */

/** 工单类型枚举（与源站路由段 / 后端枚举一致） */
export type WorkOrderType =
  | 'ALARM_LOSS_ORDER'
  | 'INSPECTION_ORDER'
  | 'STRING_UPHOLD_ORDER'

/** 工单分页行（字段以源站 WorkOrderRow 为准，额外字段保持可选） */
export type WorkOrderRow = {
  actualProcessingEndTime?: null | string
  actualProcessingStartTime?: null | string
  /** 派单时间 */
  appointTime?: null | string
  /** 业主名 */
  contactOwner?: null | string
  /** 业主电话 */
  contactPhone?: null | string
  createPerson?: null | string
  createdDate?: null | string
  description?: null | string
  /** 延期结束时间 */
  extensionEndTime?: null | string
  /** 延期原因 */
  extensionRemark?: null | string
  /** 延期开始时间 */
  extensionStartTime?: null | string
  id: number | string
  /** 巡检类型（仅巡检单） */
  inspectionType?: null | string
  inspectionTypeDesc?: null | string
  operationMan?: null | string
  /** 工单编号（部分环境返回；缺失时页面回退到 id） */
  number?: null | string
  phone?: null | string
  remark?: null | string
  /** 摘要 */
  remarkPrompt?: null | string
  responsiblePerson?: null | string
  siteName?: null | string
  workOrderAudit?: null | string
  workOrderAuditDesc?: null | string
  workOrderName?: null | string
  /** 工单编号（部分环境返回；缺失时页面回退到 id） */
  workOrderNumber?: null | string
  workOrderState?: null | string
  workOrderStateDesc?: null | string
  workOrderStepState?: null | string
  workOrderType?: null | string
  workOrderTypeDesc?: null | string
  [key: string]: unknown
}

/** 工单分页查询参数（与源站 WorkOrderPageParams 对齐） */
export type WorkOrderPageParams = {
  current: number
  pageSize: number
  inspectionType?: string
  /** 接单人（姓名） */
  operationMan?: string
  /** 工作负责人（姓名） */
  responsiblePerson?: string
  siteName?: string
  workOrderAudit?: string
  workOrderName?: string
  workOrderState?: string
  /** 必填：后端按工单类型查询，缺省会返回 500 */
  workOrderType: WorkOrderType
}

const WORK_ORDER_URL = '/api/aofei-work-order/v2/workOrder/getWorkOrder'

/**
 * 分页查询工单列表
 *
 * 使用 `requestBody` 保留 envelope 的 `total`（源站 Vue 通过
 * `responseReturn: 'body'` 读取同一个字段）。接口未登录时 envelope 仍可能是
 * HTTP 200 + `{ code: 401, data: null }`，由 client 抛出 ApiError；
 * `data` 为 null 时由调用方按空列表处理，不补任何占位行。
 */
export function getWorkOrderPage(params: WorkOrderPageParams) {
  return requestBody<WorkOrderRow[] | null>(WORK_ORDER_URL, {
    params: {
      current: params.current,
      inspectionType: params.inspectionType,
      operationMan: params.operationMan,
      pageSize: params.pageSize,
      responsiblePerson: params.responsiblePerson,
      siteName: params.siteName,
      workOrderAudit: params.workOrderAudit,
      workOrderName: params.workOrderName,
      workOrderState: params.workOrderState,
      workOrderType: params.workOrderType,
    },
  })
}
