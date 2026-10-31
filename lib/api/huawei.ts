import { request } from '@/lib/api/client'

/**
 * 华为云数据同步 API。
 *
 * 接口路径与 Vue 源站 `#/api/oam/powerstation/huawei` 保持一致：
 * - 电站列表：huawei_device/getHuaWeiStation
 * - 全量电站（获取设备向导）：huawei_device/getAllStation
 * - 逆变器：huawei_device/getHuaWeiDevice
 * - 生成设备：huawei_device/addDevices + device_management/add/value
 *
 * 演示账号调用电站接口会返回 HTTP 200 / 空 data，页面需保留空态。
 */

/** 华为云电站（获取电站列表行） */
export type HuaweiStation = {
  capacity: number
  id: string
  name: string
  province: string
  sn: string
  status: string
  [key: string]: unknown
}

/** 获取设备向导 · 第一步：华为云电站（getAllStation） */
export type HuaweiStationRow = {
  address: string
  chargeperson?: string
  id: string
  installcapacity: number
  name: string
  phone?: string
  siteno: string
  uuid: string
  [key: string]: unknown
}

/** 获取设备向导 · 第二步：华为云逆变器（getHuaWeiDevice） */
export type HuaweiInverterRow = {
  devName: string
  esnCode?: string
  /** 逆变器 ESN，同时作为设备 SN 使用 */
  id: string
  latitude?: number
  longitude?: number
  ratedOutputPower?: number
  stationCode: string
  [key: string]: unknown
}

/** 华为云设备（设备列表） */
export type HuaweiDevice = {
  deviceName: string
  deviceType: string
  id: string
  online: string
  sn: string
  station: string
  [key: string]: unknown
}

/** 生成逆变器的提交体 */
export type HuaweiDevicePayload = {
  esncode?: string
  latitude?: number
  longitude?: number
  name: string
  powerstationuuid?: string
  sn: string
}

/** 额定输出功率动态字段 ID，与源站一致 */
export const RATED_POWER_FIELD_ID = '217298682020626946'

const BASE = '/api/aofei-power-station/PowerStation/huawei_device'

/** 获取华为云电站（原站一次取全量，前端分页） */
export async function getHuaweiStations(): Promise<HuaweiStation[]> {
  const rows = await request<HuaweiStation[] | null>(`${BASE}/getHuaWeiStation`, {
    params: { current: 1, pageSize: 999 },
  })
  return rows ?? []
}

/** 获取设备向导：华为云电站全量列表 */
export async function getAllHuaweiStations(): Promise<HuaweiStationRow[]> {
  const rows = await request<HuaweiStationRow[] | null>(`${BASE}/getAllStation`, {
    params: { current: 1, pageSize: 999 },
  })
  return rows ?? []
}

/** 获取华为云设备列表（源站设备列表接口，保持 API 面完整） */
export async function getHuaweiDevices(): Promise<HuaweiDevice[]> {
  const rows = await request<HuaweiDevice[] | null>(`${BASE}/getHuaWeiDevice`, {
    params: { current: 1, pageSize: 999 },
  })
  return rows ?? []
}

/** 获取设备向导：按电站编号批量获取逆变器 */
export async function getHuaweiInverters(
  stationCode: string
): Promise<HuaweiInverterRow[]> {
  const rows = await request<HuaweiInverterRow[] | null>(`${BASE}/getHuaWeiDevice`, {
    params: { current: 1, pageSize: 999, stationCode },
  })
  return rows ?? []
}

/**
 * 生成设备。
 * 返回 `设备 SN -> dynamicobjectid` 映射，供随后写入额定输出功率使用。
 */
export function addHuaweiDevices(data: HuaweiDevicePayload[]) {
  return request<null | Record<string, string>>(`${BASE}/addDevices`, {
    method: 'POST',
    body: data,
  })
}

/** 写入设备动态参数（额定输出功率） */
export function addHuaweiDeviceValues(
  data: Array<{ dynamicobjectid: string; fieldId: string; value?: number }>
) {
  return request<unknown>(
    '/api/aofei-power-station/PowerStation/device_management/add/value',
    { method: 'POST', body: data }
  )
}
