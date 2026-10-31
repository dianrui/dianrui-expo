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
  dcVoltage?: Record<string, number>
  energy?: Record<string, number>
  frequency?: Record<string, number>
  power?: Record<string, number>
  powerFactor?: Record<string, number>
  status?: Record<string, number | string>
  temp?: Record<string, number>
  transFactor?: Record<string, number>
  voltage?: Record<string, number>
  [key: string]: unknown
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

export function getMonitorDevicesByStation(stationUuid: string) {
  return request<MonitorDevice[]>(
    '/api/aofei-online-monitor/app/power_device/getDeviceByStation',
    { params: { StationUuid: stationUuid } }
  )
}
