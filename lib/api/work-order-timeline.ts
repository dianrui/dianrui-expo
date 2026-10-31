import { request, requestBody } from '@/lib/api/client'

/**
 * OAM 工单时间线 API
 *
 * 路径与 aofeine 源站（gfgj.aofeine.com）保持一致，仅按 Expo 端约定补上
 * 网关前缀 `/api`。
 */

/** 时间线上的单条工单事件 */
export type TimelineEvent = {
  appointTime: string
  /** 派单日期（YYYY-MM-DD），由分组日期补全 */
  date?: string
  id: number | string
  inspectionType?: null | string
  inspectionTypeDesc?: null | string
  operationMan?: string
  overdueTime?: null | string
  remarkPrompt?: null | string
  responsiblePerson?: string
  siteName?: string
  siteUuid?: string
  workOrderAudit: string
  workOrderAuditDesc?: string
  workOrderName: string
  workOrderState: string
  workOrderStateDesc?: string
  workOrderType: string
  workOrderTypeDesc?: string
  [key: string]: unknown
}

/** 时间线按派单日期分组 */
export type TimelineGroup = {
  date: string
  events: TimelineEvent[]
}

/** 电站下拉项（当前账号可见的电站） */
export type TimelineSite = {
  address?: string
  area?: string
  id: string
  siteName: string
  siteUuid: string
  [key: string]: unknown
}

/** 巡检项目字典树节点 */
export type TimelineDictNode = {
  children?: TimelineDictNode[] | null
  code: string
  desc: string
  id: number | string
  valueList?: unknown
  [key: string]: unknown
}

/** 时间线查询参数 */
export type TimelineParams = {
  current?: number
  /** 派单开始时间（含当天），YYYY-MM-DD */
  date?: string
  pageSize?: number
  siteUuid: string
}

const TIMELINE_URL = '/api/aofei-work-order/v2/workOrder/timeLine/site'
const SITE_LIST_URL = '/api/aofei-system/accountManager/selectAllSite'
const DICT_TREE_URL = '/api/aofei-system/system/dict/getKeyTreeByLevel'

/**
 * 查询某一电站的工单时间线
 *
 * 源站以 `{ date, events[] }[]` 分组返回，`data` 可能为 null；使用
 * `requestBody` 以便同时保留 envelope 的 `success` / `total`。
 */
export function getWorkOrderTimeline(params: TimelineParams) {
  return requestBody<TimelineGroup[] | null>(TIMELINE_URL, {
    params: {
      current: params.current,
      date: params.date,
      pageSize: params.pageSize,
      siteUuid: params.siteUuid,
    },
  })
}

/** 当前账号可见的全部电站 */
export function getAllSites() {
  return request<TimelineSite[] | null>(SITE_LIST_URL)
}

/** 巡检项目字典树（order_inspection_item） */
export function getInspectionTypeTree() {
  return request<TimelineDictNode | null>(DICT_TREE_URL, {
    params: {
      code: 'order_inspection_item',
      level: 2,
      needChildren: true,
      needValue: false,
    },
  })
}
