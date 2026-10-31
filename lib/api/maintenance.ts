import { requestBody } from '@/lib/api/client'

/**
 * OAM 巡检记录 API
 *
 * 路径与 aofeine 源站（gfgj.aofeine.com）保持一致，仅按 Expo 端约定补上网关
 * 前缀 `/api`。源站只接受 GET（POST 会 405），参数走 query。
 */

/** 巡检记录分页行（字段以源站 DevOpsApi.MaintenanceRow 为准） */
export type MaintenanceRow = {
  /** 工作负责人 */
  chargePerson?: null | string
  /** 完成时间 */
  completeTime?: null | string
  /** 创建人 */
  createPerson?: null | string
  /** 创建时间 */
  createdDate?: null | string
  /** 名称 */
  name?: null | string
  /** 编号 */
  number?: null | string
  /** 电站（多个电站以逗号拼接） */
  siteNames?: null | string
  /** 开始时间 */
  startTime?: null | string
  /** 工单状态：Complete / Notpass / Pass / Processing / Unstarted */
  workOrderState?: null | string
  /** 工单类型 uuid（巡检记录固定按“巡检单”展示） */
  workOrderTypeUuid?: null | string
  [key: string]: unknown
}

/** 巡检记录分页查询参数（与源站 MaintenancePageParams 对齐） */
export type MaintenancePageParams = {
  current: number
  pageSize: number
  /** 名称，模糊匹配 */
  name?: string
  /** 编号，模糊匹配 */
  number?: string
  workOrderState?: string
}

/** 巡检记录分页响应：保留 envelope 的 total 用于分页 */
export type MaintenancePageBody = {
  code: number
  /** 源站可能返回 null（账号可见范围内为 0 条），调用方按空列表处理 */
  data: MaintenanceRow[] | null
  msg?: string
  success?: boolean
  total?: null | number
}

const MAINTENANCE_URL = '/api/aofei-work-order/WorkOrder/workOrder/listRecord'

/**
 * 分页查询巡检记录
 *
 * 使用 `requestBody` 保留 envelope 的 `total`（源站 Vue 通过
 * `responseReturn: 'body'` 读取同一字段）。接口未登录时 envelope 仍是
 * HTTP 200 + `{ code: 401, msg: 'NotLogin', data: null }`，由 client 抛出
 * ApiError；`data` 为 null 时由调用方按空列表处理，不补任何占位行。
 */
export function getMaintenancePage(
  params: MaintenancePageParams
): Promise<MaintenancePageBody> {
  return requestBody<MaintenanceRow[] | null>(MAINTENANCE_URL, {
    params: {
      current: params.current,
      pageSize: params.pageSize,
      name: params.name,
      number: params.number,
      workOrderState: params.workOrderState,
    },
  })
}
