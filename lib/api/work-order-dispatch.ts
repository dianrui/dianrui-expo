import { request, requestBody } from '@/lib/api/client'

/**
 * OAM 一键派单 / 告警派单 API
 *
 * 路径与 aofeine 源站
 * `src/api/oam/devops/alarm-dispatch.ts` + `src/api/oam/devops/index.ts`
 * 保持一致，仅按 Expo 端约定补上网关前缀 `/api`。
 *
 * 列表接口源站使用 `responseReturn: 'body'` 读取 envelope 上的 `total`，
 * 因此这里用 `requestBody`；派单 / 消除接口需要判断 envelope 的
 * `success === false`，同样保留完整 envelope。
 */

/** 告警状态（源站 statusOptions） */
export type AlarmDispatchStatus = 'NOT_RECOVERED' | 'RECOVERED'

/** 电站下的一条告警（字段以源站 AlarmDispatchApi.Item 为准） */
export type AlarmDispatchItem = {
  alarmCause?: null | string
  alarmLevel: string
  alarmLevelDesc: string
  category?: null | string
  createdDate?: null | string
  devName?: null | string
  devSn?: null | string
  esnCode?: null | string
  /** 告警 id；源站按字符串使用，同时又 Number(id) 传给派单接口 */
  id: number | string
  inventoryObject?: null | string
  name?: null | string
  orderId?: null | string
  raiseTime?: null | string
  siteName?: null | string
  siteNo?: null | string
  siteUuid?: null | string
  status?: null | string
  statusDesc?: null | string
  [key: string]: unknown
}

/** 按电站分组的告警（源站 AlarmDispatchApi.Site） */
export type AlarmDispatchSite = {
  countryCode?: null | string
  itemList: AlarmDispatchItem[]
  /** 省份区域 id，派单时必填 */
  regionId?: null | string
  siteName: string
  siteNo?: null | string
  siteUuid: string
  [key: string]: unknown
}

/** 分页查询参数（源站 AlarmDispatchApi.PageParams） */
export type AlarmDispatchPageParams = {
  current: number
  keyword?: string
  ordered?: boolean
  pageSize: number
  status: AlarmDispatchStatus
}

/** 派单提交参数（源站 AlarmDispatchApi.AppointPayload） */
export type AppointAlarmDispatchPayload = {
  /** 单独派单时带上该告警 id */
  alarmMessageIdList?: number[]
  /** 单独派单时的工单 id */
  id?: string
  /** 接单人 uuid */
  operationManUuid: string
  /** 省份区域 id */
  regionId: string
  /** 工作负责人 uuid */
  responsiblePersonUuid: string
  siteUuid: string
}

/**
 * 运维人员（工作负责人 / 接单人）
 * 源站 `DevOpsApi.WorkOrderPerson` 只声明了 fullName / uuid。
 */
export type WorkOrderPerson = {
  fullName: string
  uuid: string
  [key: string]: unknown
}

const ALARM_BASE = '/api/aofei-alarm'
const WORK_ORDER_BASE = '/api/aofei-work-order/v2/workOrder'

/**
 * 告警派单列表（按电站分组）
 *
 * GET /api/aofei-alarm/fault/message/orderPage
 * - `ordered` 必传 boolean（false = 未派单，true = 已派单）
 * - `status` 必传 NOT_RECOVERED / RECOVERED
 * - 未登录时后端仍返回 HTTP 200 + `{ code: 401, data: null }`，由 client
 *   抛出 ApiError，页面再展示后端信息，不伪造空列表。
 */
export function getAlarmDispatchPage(params: AlarmDispatchPageParams) {
  return requestBody<AlarmDispatchSite[] | null>(
    `${ALARM_BASE}/fault/message/orderPage`,
    {
      params: {
        current: params.current,
        keyword: params.keyword,
        ordered: params.ordered,
        pageSize: params.pageSize,
        status: params.status,
      },
    }
  )
}

/**
 * 一键派单 / 单独派单
 *
 * POST /api/aofei-work-order/v2/workOrder/appointWorkOrder
 * 整站派单只传 regionId / siteUuid；单独派单额外传 id 与
 * alarmMessageIdList（源站把告警 id 转成 Number 放进列表）。
 */
export function appointAlarmDispatch(data: AppointAlarmDispatchPayload) {
  return requestBody<unknown>(`${WORK_ORDER_BASE}/appointWorkOrder`, {
    method: 'POST',
    body: data,
  })
}

/** 工作负责人选项（按省份 + 电站过滤） */
export function getResponsiblePersonList(
  regionId?: string,
  siteUuid?: string
) {
  return request<WorkOrderPerson[] | null>(
    `${WORK_ORDER_BASE}/getResponsiblePerson`,
    {
      params: {
        regionId,
        siteUuid,
      },
    }
  )
}

/** 接单人选项（源站不按电站过滤） */
export function getOperationManList() {
  return request<WorkOrderPerson[] | null>(
    `${WORK_ORDER_BASE}/getOperationMan`
  )
}

/**
 * 消除整站告警
 *
 * POST /api/aofei-alarm/app/fault/message/alarmClearBySite
 * 源站 `requestClient.post(url, { data: siteUuid })`，axios 会把整个对象
 * 作为 JSON body，因此实际入参是 `{"data":"<siteUuid>"}`。
 */
export function clearSiteAlarm(siteUuid: string) {
  return requestBody<unknown>(
    `${ALARM_BASE}/app/fault/message/alarmClearBySite`,
    {
      method: 'POST',
      body: { data: siteUuid },
    }
  )
}

/**
 * 消除单条告警
 *
 * POST /api/aofei-alarm/app/fault/message/alarmClear
 * 源站入参是 `{ data: [itemId] }`。
 */
export function clearAlarm(itemId: string) {
  return requestBody<unknown>(`${ALARM_BASE}/app/fault/message/alarmClear`, {
    method: 'POST',
    body: { data: [itemId] },
  })
}
