import { request, requestBody } from '@/lib/api/client'

/**
 * 设备新增 / 编辑（源：`views/oam/powerstation/device/edit.vue`）
 *
 * 接口路径与 Vue 源站保持一致，仅加上 Expo 端的 `/api` 前缀。
 */

const BASE = '/api/aofei-power-station/PowerStation/device_management'
const STATION_BASE = '/api/aofei-power-station/PowerStation/power_station'

/** 设备类型（dynamictype） */
export type DeviceTypeOption = {
  name: string
  title: string
}

/** 硬件型号 */
export type HardwareModelOption = {
  modelname: string
  uuid: string
}

/** 型号下挂的动态字段定义 */
export type DeviceDynamicField = {
  fieldId: string
  id: string
  title: string
  type: string
  units?: string
  validationtype?: string
}

/** 按设备类型查询硬件型号与动态字段的返回体 */
export type HardwareModelResult = {
  dynamicFieldVO?: DeviceDynamicField[] | null
  hardwareModelVO?: HardwareModelOption[] | null
}

/** 设备已保存的动态参数值 */
export type DeviceDynamicValue = {
  changevalue?: string
  fieldId: string
  id: string
  objectId: string
  value?: string
}

/** 设备详情里的主体记录（字段按源站契约取值，未列出的保持 unknown） */
export type DeviceDetailDevice = {
  acquisitionfrequency?: string
  alarmstate?: string
  area?: string
  dynamictype?: string
  gaugetablecategory?: string
  generateelectricitytype?: string
  id: string
  iscommunication?: string
  isdirectcurrent?: string
  modelname?: string
  modeluuid?: string
  name?: string
  photovoltaicdevicetype?: string
  powerStationName?: string
  /** 源站该字段为 string[]；兼容后端偶发返回逗号分隔字符串 */
  powerstationuuid?: string[] | string | null
  sn?: string
  usagestatus?: string
  [key: string]: unknown
}

/** 设备详情 */
export type DeviceDetail = {
  dynamicValueVOs?: DeviceDynamicValue[] | null
  photovoltaicDeviceVO?: DeviceDetailDevice | null
}

/** 电站下拉选项 */
export type DeviceStationOption = {
  name: string
  province?: string
  uuid: string
}

/** 新增 / 更新设备主体 */
export type DevicePayload = {
  acquisitionfrequency?: string
  alarmstate?: string
  area?: string
  dynamictype: string
  gaugetablecategory?: string
  generateelectricitytype?: string
  id?: string
  iscommunication?: string
  isdirectcurrent?: string
  isVirtually?: boolean
  modeluuid: string
  name: string
  photovoltaicdevicetype?: string
  powerstationuuid?: string[]
  sn: string
  usagestatus?: string
}

/** 新增 / 更新设备动态参数值 */
export type DeviceDynamicValuePayload = {
  dynamicobjectid: string
  fieldId: string
  id: string
  value: string
}

type RawStationRow = {
  name?: null | string
  provincecitydistrict?: null | string
  uuid?: null | string
}

/** 设备类型列表 */
export function getDeviceTypes() {
  return request<DeviceTypeOption[]>(`${BASE}/dynamictype`)
}

/** 按设备类型查询硬件型号与动态字段 */
export function getHardwareModel(name: string) {
  return request<HardwareModelResult>(`${BASE}/hardwaremodel/${encodeURIComponent(name)}`)
}

/** 设备详情 */
export function getDeviceDetail(id: string) {
  return request<DeviceDetail>(`${BASE}/selectById/${encodeURIComponent(id)}`)
}

/** 新增设备；成功时 data 为新设备 id，供 add/value 关联 */
export function addDevice(data: DevicePayload) {
  return requestBody<string | null>(`${BASE}/Add`, { method: 'POST', body: data })
}

/** 更新设备 */
export function updateDevice(data: DevicePayload) {
  return requestBody<boolean | null>(`${BASE}/update`, { method: 'POST', body: data })
}

/** 新增设备动态参数值 */
export function addDeviceValues(data: DeviceDynamicValuePayload[]) {
  return requestBody<unknown>(`${BASE}/add/value`, { method: 'POST', body: data })
}

/** 更新设备动态参数值 */
export function updateDeviceValues(data: DeviceDynamicValuePayload[]) {
  return requestBody<unknown>(`${BASE}/update/value`, { method: 'POST', body: data })
}

/* -------------------------------------------------------------------------- */
/* 营账 · 设备信息（源：`views/power-station/device/edit.vue`）                 */
/* -------------------------------------------------------------------------- */

/**
 * 营账设备表单提交体：源站把「设备原始记录 + 表单字段」整体回传，
 * 因此以原始记录为底、覆盖表单字段（`title` 为设备类型文案，与源站一致）。
 */
export type ChargingDevicePayload = Record<string, unknown> & {
  acquisitionfrequency?: string
  alarmstate?: string
  area?: string
  gaugetablecategory?: string
  id?: string
  iscommunication?: number
  modelname?: string
  modeluuid?: string
  name: string
  sn: string
  title: string
  usagestatus?: string
}

/** 单条设备动态属性值（源站「变比」提交用） */
export type DeviceValuePayload = {
  changevalue?: string
  fieldId: string
  id?: string
  objectId?: string
  title?: string
  value?: string
}

/** 新增设备（源站 `createDevice`，与 `/Add` 同一接口，保留原始记录字段） */
export function addChargingDevice(data: ChargingDevicePayload) {
  return requestBody<string | null>(`${BASE}/Add`, { method: 'POST', body: data })
}

/** 更新设备（源站 `updateDevice`，与 `/update` 同一接口，保留原始记录字段） */
export function updateChargingDevice(data: ChargingDevicePayload) {
  return requestBody<boolean | null>(`${BASE}/update`, { method: 'POST', body: data })
}

/** 新增单条设备动态属性值（源站 `deviceManagementAddValue`） */
export function addDeviceValue(data: DeviceValuePayload) {
  return requestBody<unknown>(`${BASE}/add/value`, { method: 'POST', body: data })
}

/** 更新单条设备动态属性值（源站 `deviceManagementUpdateValue`） */
export function updateDeviceValue(data: DeviceValuePayload) {
  return requestBody<unknown>(`${BASE}/update/value`, { method: 'POST', body: data })
}

/**
 * 电站选项（源站没有独立 list 接口，与 Vue 一致改用分页接口一次取全量）。
 * 返回体是分页 envelope，`data` 即电站数组。
 */
export async function getPowerstationList(): Promise<DeviceStationOption[]> {
  const body = await requestBody<RawStationRow[]>(`${STATION_BASE}/page`, {
    params: { current: 1, pageSize: 500 },
  })
  return (body.data ?? [])
    .map((row) => ({
      name: String(row.name ?? ''),
      province: row.provincecitydistrict ? String(row.provincecitydistrict) : undefined,
      uuid: String(row.uuid ?? ''),
    }))
    .filter((station) => station.uuid !== '')
}
