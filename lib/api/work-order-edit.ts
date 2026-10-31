import { request, requestBody } from '@/lib/api/client'

/**
 * OAM 工单新建 / 编辑 API
 *
 * 对应源站：
 *  - `src/api/oam/devops/index.ts`（getWorkOrderDetail / saveWorkOrder）
 *  - `src/api/oam/powerstation/device.ts`（getPowerstationList：改用电站分页接口取全量）
 *
 * 源站没有通用的 `GET /v2/workOrder/{id}`，详情按工单类型拆分：
 *  - 告警消缺单 `orderInverterAlarm`
 *  - 巡检单     `orderInspection`
 *  - 组串维护单 `orderStringUphold`
 * 路径与源站保持一致，仅按 Expo 端约定补上网关前缀 `/api`。
 */

/** 工单类型（后端枚举，决定详情接口路径） */
export type WorkOrderType =
  | 'ALARM_LOSS_ORDER'
  | 'INSPECTION_ORDER'
  | 'STRING_UPHOLD_ORDER'

/** 工单状态枚举（源站 edit.vue 的 stateOptions） */
export type WorkOrderState =
  | 'Complete'
  | 'PendingAudit'
  | 'Processing'
  | 'Unstarted'

/**
 * 工单详情 / 列表共用行（字段以源站 `DevOpsApi.WorkOrderRow` 为准）。
 * 未声明的字段保持 unknown，页面不臆造任何字段。
 */
export type WorkOrderDetail = {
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
  /** 工单说明 */
  description?: null | string
  /** 延期结束时间 */
  extensionEndTime?: null | string
  /** 延期原因 */
  extensionRemark?: null | string
  /** 延期开始时间 */
  extensionStartTime?: null | string
  id: number | string
  /** 巡检类型 */
  inspectionType?: null | string
  operationMan?: null | string
  /** 备注 */
  remark?: null | string
  /** 摘要 */
  remarkPrompt?: null | string
  responsiblePerson?: null | string
  siteName?: null | string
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

/**
 * 工单保存入参（源站 `DevOpsApi.WorkOrderPayload` 的页面子集）
 *
 * 源站 edit.vue 只提交下列字段：时间、说明、操作人、负责人、电站、名称、状态、类型，
 * 编辑时额外带 id。其余字段（业主、巡检项目等）由各自类型的详情页处理。
 */
export type WorkOrderPayload = {
  actualProcessingEndTime?: string
  actualProcessingStartTime?: string
  description?: string
  id?: string
  operationMan?: string
  responsiblePerson?: string
  siteName?: string
  workOrderName: string
  workOrderState?: string
  workOrderType?: string
}

/** 电站选项（源站 getPowerstationList 的映射结果：label / value 都是电站名称） */
export type WorkOrderStationOption = {
  name: string
  /** 省市区，仅用于搜索与展示 */
  province?: string
  uuid: string
}

/** 电站分页查询参数（源站与页面一致：current / pageSize） */
export type StationPageParams = {
  current: number
  name?: string
  pageSize: number
  provincecitydistrict?: string
}

type RawStationRow = {
  name?: null | string
  provincecitydistrict?: null | string
  uuid?: null | string
}

const WORK_ORDER_BASE = '/api/aofei-work-order/v2/workOrder'
const STATION_PAGE_URL = '/api/aofei-power-station/PowerStation/power_station/page'

/** 详情接口路径段（与源站 `getDetailSegment` 一致） */
const DETAIL_SEGMENT: Record<WorkOrderType, string> = {
  ALARM_LOSS_ORDER: 'orderInverterAlarm',
  INSPECTION_ORDER: 'orderInspection',
  STRING_UPHOLD_ORDER: 'orderStringUphold',
}

/** 工单类型对应的详情路径段；未知类型返回空串 */
export function getDetailSegment(workOrderType?: null | string) {
  return DETAIL_SEGMENT[workOrderType as WorkOrderType] ?? ''
}

/**
 * 工单详情
 *
 * 详情接口必须带工单类型：源站按类型拆分接口，通用路径不存在。
 * 未登录时 envelope 仍可能是 HTTP 200 + `{ code: 401, data: null }`，
 * 由 client 抛出 ApiError，调用方按错误态处理。
 */
export function getWorkOrderDetail(id: string, workOrderType: WorkOrderType) {
  const segment = getDetailSegment(workOrderType)
  if (!segment) {
    throw new Error(`未知的工单类型：${workOrderType || '(空)'}`)
  }
  return request<WorkOrderDetail | null>(
    `${WORK_ORDER_BASE}/${segment}/${encodeURIComponent(id)}`
  )
}

/**
 * 新增 / 更新工单（源站 `saveWorkOrder`：POST /v2/workOrder/save）
 *
 * 源站注释标注该通用保存接口已废弃（原站按类型改用 orderInspection/update 等），
 * 但 edit.vue 仍调用它；这里保持同一路径与入参，失败时由页面展示后端原文，
 * 不做本地假成功。
 */
export function saveWorkOrder(data: WorkOrderPayload) {
  return request<WorkOrderDetail | null>(`${WORK_ORDER_BASE}/save`, {
    body: data,
    method: 'POST',
  })
}

/** 电站分页（源站 getPowerstationList 内部使用的接口） */
export function getStationPage(params: StationPageParams) {
  return requestBody<RawStationRow[] | null>(STATION_PAGE_URL, { params })
}

/**
 * 电站选项列表
 *
 * 源站没有独立 list 接口，与 `getPowerstationList` 一致：用电站分页接口
 * 一次取 500 条。源站把 label / value 都映射成电站名称，这里保留 name 与
 * uuid，页面提交的 siteName 取 name。
 */
export async function getPowerstationList(): Promise<WorkOrderStationOption[]> {
  const body = await getStationPage({ current: 1, pageSize: 500 })
  return (body.data ?? [])
    .map((row) => ({
      name: String(row.name ?? ''),
      province: row.provincecitydistrict
        ? String(row.provincecitydistrict)
        : undefined,
      uuid: String(row.uuid ?? ''),
    }))
    .filter((station) => station.name !== '')
}
