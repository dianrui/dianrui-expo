import { request } from '@/lib/api/client'

export type MonitorTreeNode = {
  children?: MonitorTreeNode[] | null
  pathDesc?: string
  regionname: string
  uuid: string
  [key: string]: unknown
}

export type MonitorDeviceLeaf = {
  alarmState?: string
  children?: null
  id?: string
  isLeaf?: boolean
  regionname: string
  sn: string
  typeName?: string
  uuid: string
  [key: string]: unknown
}

export type MonitorDeviceGroup = {
  alarmDeviceCount?: number
  children?: MonitorDeviceLeaf[] | null
  deviceCount?: number
  normalDeviceCount?: number
  offlineDeviceCount?: number
  regionname: string
  uuid: string
  [key: string]: unknown
}

export type MonitorDevice = {
  alarmstate?: string
  deviceType?: string
  effective?: number
  id: string
  model?: null | string
  name: string
  powerStationUuid?: null | string
  sn: string
  title?: string
  uuid?: string
  value?: null | number | string
  [key: string]: unknown
}

export type GaugeRealtime = {
  energy?: Record<string, number | string>
  time?: null | string
  [key: string]: unknown
}

export type InverterRealtime = {
  current?: Record<string, number>
  dcCurrent?: Record<string, number>
  dcPower?: Record<string, number>
  dcVoltage?: Record<string, number>
  energy?: Record<string, number>
  frequency?: Record<string, number>
  power?: Record<string, number>
  powerFactor?: Record<string, number>
  status?: Record<string, number | string>
  temp?: Record<string, number>
  /** 兼容部分机型把转换效率放在顶层的写法 */
  tf?: number
  transFactor?: Record<string, number>
  voltage?: Record<string, number>
  [key: string]: unknown
}

/** 历史监控曲线上的一个点（源站字段名为 data） */
export type HistoryValue = {
  data: number
  time: string
}

/**
 * 历史监控返回的单条曲线：`[{ category, echartVOList }]`。
 * 一个指标可能带多条曲线（例如「直流电压」会返回直流电压 1…30）。
 */
export type HistorySeries = {
  category: string
  echartVOList?: HistoryValue[] | null
}

/** 历史监控查询参数（设备监测 / 实时监测共用） */
export type HistoryParams = {
  deviceParameterEnum: string
  endTime: string
  sn: string
  startTime: string
}

export function getStationDeviceTree(params?: { areaLevel?: number; query?: string }) {
  return request<MonitorTreeNode[]>(
    '/api/aofei-power-station/PowerStation/power_station/getPowerStationDeviceTree',
    { params: { areaLevel: params?.areaLevel ?? 2, query: params?.query ?? '' } }
  )
}

export function getSiteDeviceGroups(siteUuid: string) {
  return request<MonitorDeviceGroup[]>(
    '/api/aofei-power-station/PowerStation/power_station/getSiteTreeDeviceList',
    { params: { siteUuid } }
  )
}

export function getMonitorDeviceBySn(sn: string) {
  return request<MonitorDevice | null>(
    `/api/aofei-online-monitor/app/power_device/getDeviceBySn/${sn}`
  )
}

/**
 * 通过 Iot 平台 id 获取设备（摄像头实时流地址取 `dynamicValueVOs[0].value`）。
 * 源站：`views/oam/powerstation/device-monitor/modules/camera-realtime.vue`。
 */
export function getDeviceByIot(id: string) {
  return request<{
    dynamicValueVOs?: Array<{ value?: string }> | null
    [key: string]: unknown
  } | null>(`/api/aofei-online-monitor/app/power_device/getDeviceByIot/${encodeURIComponent(id)}`)
}

export function getInverterRealtime(devSN: string) {
  return request<InverterRealtime>(
    '/api/aofei-online-monitor/app/power_device/getRealTimeDev',
    { method: 'POST', body: { devSN } }
  )
}

export function getGaugeRealtime(devSN: string) {
  return request<GaugeRealtime>(
    '/api/aofei-online-monitor/app/power_device/getRealTimeGaugeTable',
    { params: { devSN } }
  )
}

/** 逆变器历史监控（按 category 分组的曲线） */
export function getHistoryDev(data: HistoryParams) {
  return request<HistorySeries[]>(
    '/api/aofei-online-monitor/app/power_device/getHistoryDev',
    { method: 'POST', body: data }
  )
}

/** 计量表历史监控（按 category 分组的曲线） */
export function getHistoryGaugeTable(data: HistoryParams) {
  return request<HistorySeries[]>(
    '/api/aofei-online-monitor/app/power_device/getHistoryGaugeTable',
    { method: 'POST', body: data }
  )
}

export function getMonitorDevicesByStation(stationUuid: string) {
  return request<MonitorDevice[]>(
    '/api/aofei-online-monitor/app/power_device/getDeviceByStation',
    { params: { StationUuid: stationUuid } }
  )
}

/**
 * 电站下拉字段（源站 `getPowerStationList` 原样返回，字段名与
 * aofeine-yz `power-station/device/monitor-api.ts` 的 `fetchMonitorStations` 一致）。
 */
export type MonitorStationRow = {
  address?: string
  installcapacity?: number
  name?: string
  powerstationalarmstate?: string
  uuid?: string
  [key: string]: unknown
}

/** 设备监测页电站列表（路径照参考项目 monitor-api.ts） */
export function getMonitorStations() {
  return request<MonitorStationRow[]>(
    '/api/aofei-online-monitor/onLine_monitor/PowerStation/getPowerStationList'
  )
}
