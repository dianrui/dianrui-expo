import { request } from '@/lib/api/client'

/**
 * 巡检单详情 / 编辑 / 审核 API
 *
 * 路径与 aofeine 源站（gfgj.aofeine.com）保持一致：
 *  - 详情 GET  /aofei-work-order/v2/workOrder/orderInspection/{id}
 *  - 保存 POST /aofei-work-order/v2/workOrder/orderInspection/update
 *  - 审核 POST /aofei-work-order/v2/workOrder/orderInspection/audit
 * 仅按 Expo 端约定补上网关前缀 `/api`。
 */

/** 巡检项目（巡检单详情里的 itemList 元素） */
export type InspectionItem = {
  /** 附件相对地址（保存时原样回传，不由前端拼接） */
  attachmentUrlList?: string[]
  /** 检查结果文本：正常 / 异常 */
  checkResult?: null | string
  /** 检查结果字典 code：normal / exception */
  checkResultCode?: null | string
  /** 检查结果字典 id：正常 1 / 异常 2（以字典接口为准） */
  checkResultId?: null | number
  /** 异常原因（检查结果为异常时填写） */
  checkResultRemark?: null | string
  /** 检查范围（具体巡检项） */
  checkItem?: null | string
  /** 巡检项目（巡检类型下的项目名） */
  checkType?: null | string
  id: number | string
  remark?: null | string
  /** 附件预览地址 */
  showUrlList?: string[]
  [key: string]: unknown
}

/** 巡检单详情（工单详情接口按类型返回的数据） */
export type InspectionOrderDetail = {
  actualProcessingEndTime?: null | string
  actualProcessingStartTime?: null | string
  /** 派单时间 */
  appointTime?: null | string
  /** 摘要附件（相对地址，新建巡检单时上送，最多 3 张图） */
  attachmentUrlList?: null | string[]
  /** 业主名 */
  contactOwner?: null | string
  /** 业主电话 */
  contactPhone?: null | string
  createdDate?: null | string
  description?: null | string
  /** 延期结束时间 */
  extensionEndTime?: null | string
  /** 延期原因 */
  extensionRemark?: null | string
  /** 延期开始时间 */
  extensionStartTime?: null | string
  id: number | string
  /** 巡检类型（直接展示后端文本） */
  inspectionType?: null | string
  /** 巡检项目列表 */
  itemList?: InspectionItem[] | null
  operationMan?: null | string
  phone?: null | string
  /** 备注 */
  remark?: null | string
  /** 摘要 */
  remarkPrompt?: null | string
  responsiblePerson?: null | string
  /** 屋顶结构 */
  roofStructure?: null | string
  siteName?: null | string
  /** 摘要附件预览地址（后端按相对地址换算后的完整链接） */
  showUrlList?: null | string[]
  workOrderAudit?: null | string
  workOrderName?: null | string
  workOrderState?: null | string
  workOrderStateDesc?: null | string
  workOrderType?: null | string
  workOrderTypeDesc?: null | string
  [key: string]: unknown
}

/** 检查结果字典项（order_inspection_item_check_result） */
export type InspectionCheckResultValue = {
  code: string
  desc: string
  id: number
  remark?: null | string
}

/** 检查结果字典（GET /system/dict/getKey/order_inspection_item_check_result） */
export type InspectionCheckResultDict = {
  code?: string
  desc?: string
  id?: number | string
  valueList?: InspectionCheckResultValue[] | null
  [key: string]: unknown
}

/** 巡检单保存时的单个巡检项目（源站 OrderInspectionUpdateDTO.itemList 元素） */
export type InspectionUpdateItemPayload = {
  /** 附件相对地址，保持详情接口返回值 */
  attachmentUrlList?: string[]
  /** 检查结果字典 id：正常 1 / 异常 2 */
  checkResultId?: null | number
  /** 异常原因，仅检查结果为异常时提交 */
  checkResultRemark?: string
  id: number | string
}

/** 保存巡检单入参（POST /orderInspection/update） */
export type InspectionOrderUpdatePayload = {
  cleanTimeEnd?: null | string
  /** 清洗开始时间，仅电站清洗类型使用 */
  cleanTimeStart?: null | string
  contactOwner?: string
  contactPhone?: string
  id: number | string
  itemList: InspectionUpdateItemPayload[]
  remark?: string
}

/** 审核巡检单入参（POST /orderInspection/audit） */
export type InspectionOrderAuditPayload = {
  /** PASS 通过 / NOT_PASS 不通过 */
  audit: 'NOT_PASS' | 'PASS'
  /** 审核备注，不通过时必填 */
  auditRemark?: string
  id: number | string
}

const WORK_ORDER_URL = '/api/aofei-work-order/v2/workOrder/orderInspection'
const DICT_URL = '/api/aofei-system/system/dict/getKey'

/**
 * 巡检单详情
 *
 * 源站按工单类型拆分详情接口，巡检单固定走 `orderInspection`；
 * `data` 可能为 null（未登录时 envelope 为 `{ code: 401, data: null }`，
 * 由 client 抛 ApiError），调用方按“无数据”处理，不补占位数据。
 */
export function getInspectionOrderDetail(id: string) {
  return request<InspectionOrderDetail | null>(
    `${WORK_ORDER_URL}/${encodeURIComponent(id)}`
  )
}

/** 保存巡检单：业主信息、检查结果、异常原因、备注 */
export function updateInspectionOrder(data: InspectionOrderUpdatePayload) {
  return request<InspectionOrderDetail | null>(`${WORK_ORDER_URL}/update`, {
    body: data,
    method: 'POST',
  })
}

/** 审核巡检单（audit 取值 PASS / NOT_PASS） */
export function auditInspectionOrder(data: InspectionOrderAuditPayload) {
  return request<InspectionOrderDetail | null>(`${WORK_ORDER_URL}/audit`, {
    body: data,
    method: 'POST',
  })
}

/**
 * 检查结果字典（normal / exception）
 *
 * 保存时提交的是字典 id，因此编辑页必须读取该字典；字典不可用时页面沿用
 * 源站默认两项（正常 1 / 异常 2），与源站 `inspection-edit-modal.vue` 一致。
 */
export function getInspectionCheckResultDict() {
  return request<InspectionCheckResultDict | null>(
    `${DICT_URL}/order_inspection_item_check_result`
  )
}
