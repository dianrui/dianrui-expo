import { requestBody } from '@/lib/api/client'

export type AlarmClassRow = {
  alarmLevel: string
  category: string
  id: string
  inventoryObject: string
  measurementSeries: null | string
  measurementType: null | string
  name: string
  parameterMeasurementType: null | string
  [key: string]: unknown
}

export type AlarmMappingRow = {
  alarmFaultClassificationId: string
  alarmId: string
  alarmLevel: string
  alarmLevelDesc: string
  alarmName?: string
  category: string
  deviceModel: string
  id: string
  inventoryObject: string
  name: string
  [key: string]: unknown
}

const BASE = '/api/aofei-alarm/fault/type'

export function getAlarmClassPage(params: {
  alarmLevel?: string
  current: number
  name?: string
  pageSize: number
}) {
  return requestBody<AlarmClassRow[]>(`${BASE}/page`, { params })
}

export function getAlarmMappingPage(params: {
  current: number
  deviceModel?: string
  name?: string
  pageSize: number
}) {
  return requestBody<AlarmMappingRow[]>(`${BASE}/mapping/page`, { params })
}
