import { request, requestBody } from '@/lib/api/client'

export type EmissionRow = {
  area: string
  coalReduction: number
  co2Reduction: number
  dph: number
  name: string
  time: string
  totalGeneration?: number
  treeEquivalence: number
  uuid: string
  [key: string]: unknown
}

export type EmissionParams = {
  current: number
  district?: string
  endTime: string
  granularity: 'day' | 'month' | 'year'
  pageSize: number
  startTime: string
}

export function getEmissionPage(params: EmissionParams) {
  return requestBody<EmissionRow[]>(
    '/api/aofei-statistic/Statistic/EmissionReduction/getEmissionReduction',
    { params }
  )
}

export type ProvinceStationStat = {
  inverterNum: number
  province: string
  stationNumber: number
  totalInstallcapacity: number
  [key: string]: unknown
}

export function getProvinceStationStats() {
  return request<ProvinceStationStat[]>(
    '/api/aofei-online-monitor/onLine_monitor/PowerStation/getStationNumberByProvince'
  )
}

export type CurvePoint = {
  powerStationName: string
  /** yyyyMMdd */
  time: number
  value: number
}

export function getGenerationCurve(params: {
  date?: string
  powerStationUuids: string[]
}) {
  return request<CurvePoint[][]>(
    '/api/aofei-statistic/Statistic/PowerGeneration/curve',
    { method: 'POST', body: params }
  )
}

/* -------------------------------------------------------------------------- */
/* 告警统计 / 工单统计 / 收益统计                                               */
/*                                                                             */
/* 路径与 aofeine-yz `src/api/oam/statistic/index.ts` 一致（三个 GET 接口）：    */
/*  - /Statistic/Alarm/GetAlarmInfo                                            */
/*  - /Statistic/WorkOrder/GetWorkOrderStatistic                              */
/*  - /Statistic/Earning/getEarning                                            */
/* 后端 OpenAPI 只登记了 current / pageSize，其余筛选字段名按参考页 form schema   */
/* 原样透传（alarm -> powerstationname，workOrder -> sitename/unit/date，        */
/* earning -> sitename/datetime）。这些接口在原站同样「未实测 / 500」，参数缺失   */
/* 时后端会直接报错，页面按真实错误提示，不补假数据。                            */
/* -------------------------------------------------------------------------- */

const OAM_STAT_BASE = '/api/aofei-statistic/Statistic'

/** 告警统计行（对照 StatisticApi.AlarmStatRow） */
export type AlarmStatRow = {
  acfault: number
  alarmsum: number
  dcfault: number
  electricalFault: number
  environmentalAbnormal: number
  esfault: number
  faultWarning: number
  inverterFault: number
  offline: number
  optimizerFault: number
  powerstationname: string
  timerange: string
  [key: string]: unknown
}

export type AlarmStatParams = {
  current: number
  pageSize: number
  /** 电站名称（参考页 Input，字段名 powerstationname） */
  powerstationname?: string
}

/** 告警统计分页查询（GET，含 total） */
export function getAlarmStatPage(params: AlarmStatParams) {
  return requestBody<AlarmStatRow[]>(`${OAM_STAT_BASE}/Alarm/GetAlarmInfo`, { params })
}

/** 工单统计行（对照 StatisticApi.WorkOrderStatRow） */
export type WorkOrderStatRow = {
  sitename: string
  yearmonth: string
  unstarted_?: null | number
  processing_?: null | number
  pendingacceptance_?: null | number
  complete_?: null | number
  overdue_?: null | number
  total_?: null | number
  grand_total?: null | number
  /**
   * 参考页用比例把上面这组计数「估算」成告警消缺单 / 临时消缺单两列，
   * 本项目不造假：只有后端真的返回这些字段时才展示，否则显示「-」。
   */
  alarm_unstarted?: null | number
  alarm_processing?: null | number
  alarm_pending?: null | number
  alarm_complete?: null | number
  alarm_overdue?: null | number
  alarm_total?: null | number
  temp_unstarted?: null | number
  temp_processing?: null | number
  temp_pending?: null | number
  temp_complete?: null | number
  temp_overdue?: null | number
  temp_total?: null | number
  [key: string]: unknown
}

export type WorkOrderStatParams = {
  current: number
  pageSize: number
  /** 电站名称，多选；本项目的 query 拼装器不支持数组，按英文逗号连接 */
  sitename?: string
  /** 统计单位（参考页 RadioGroup：month / year） */
  unit?: 'month' | 'year'
  /** 日期区间（参考页 RangePicker valueFormat=YYYY-MM-DD），按 "开始,结束" 传递 */
  date?: string
}

/** 工单统计分页查询（GET，含 total） */
export function getWorkOrderStatPage(params: WorkOrderStatParams) {
  return requestBody<WorkOrderStatRow[]>(`${OAM_STAT_BASE}/WorkOrder/GetWorkOrderStatistic`, {
    params,
  })
}

/** 收益统计行（对照 StatisticApi.EarningRow） */
export type EarningRow = {
  sitename: string
  datetime: string
  generatedenergy?: null | number
  generateelectricitydays?: null | number
  electricityconsumption?: null | number
  givenenergy?: null | number
  onlineenergy?: null | number
  systemloss?: null | number
  matching?: null | number
  greenelectricityratio?: null | number
  givenearning?: null | number
  onlineearning?: null | number
  subsidiesearning?: null | number
  totalearning?: null | number
  [key: string]: unknown
}

export type EarningParams = {
  current: number
  pageSize: number
  /** 电站名称 */
  sitename?: string
  /** 时间（参考页为纯文本 Input，原样透传） */
  datetime?: string
}

/** 收益统计分页查询（GET，含 total） */
export function getEarningPage(params: EarningParams) {
  return requestBody<EarningRow[]>(`${OAM_STAT_BASE}/Earning/getEarning`, { params })
}
