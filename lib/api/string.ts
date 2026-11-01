import { downloadFile, request, requestBody, uploadImageFile, type UploadAsset } from '@/lib/api/client'

export type StringDeviceRow = {
  deviceName: string
  siteName: string
  sn: string
  usageStatus?: string
  uuid: string
  [key: string]: unknown
}

export type StringDetailItem = {
  attachment?: Record<string, string>
  attachmentIdList?: string[]
  coefficient?: null | number | string
  id: string
  maxModulePower?: null | number | string
  moduleOpenCircuitVoltage?: null | number | string
  moduleQuantity?: null | number | string
  moduleShortCircuitCurrent?: null | number | string
  optimalModuleOperatingCurrent?: null | number | string
  optimalModuleOperatingVoltage?: null | number | string
  pvIndex: string
  pvType?: null | string
  remark?: null | string
  stringCapacity?: null | number | string
  [key: string]: unknown
}

/** 疑似配置异常组串（源站 `ConfigErrorItem`） */
export type StringConfigErrorItem = StringDetailItem & {
  chargeperson?: string
  dcCurrent?: null | number | string
  deviceName?: string
  moduleType?: null | string
  siteName?: string
  siteUuid?: string
}

export type StringConfigErrorParams = {
  chargeperson?: string
  configuredDcCurrent?: number
  filterError?: boolean
  notConfiguredDcCurrent?: number
  siteUuid?: string
  sns?: string
}

export function getStringDevicePage(params: {
  current: number
  pageSize: number
  sn?: string
  uuid?: string
}) {
  return requestBody<StringDeviceRow[]>(
    '/api/aofei-power-station/PowerStation/StringDetail/getDeviceList',
    { params }
  )
}

export function getStringDetailList(sn: string) {
  return request<StringDetailItem[]>(
    '/api/aofei-power-station/PowerStation/StringDetail/v2/getStringDetailList',
    { params: { sn } }
  )
}

/**
 * 疑似配置异常组串（原站忽略分页，返回全量；`total` 与 `data.length` 一致）。
 * 参考页：`oam/powerstation/string/index.vue` 的「疑似配置异常组串」弹窗。
 */
export function getStringConfigError(params?: StringConfigErrorParams) {
  return requestBody<StringConfigErrorItem[]>(
    '/api/aofei-power-station/PowerStation/string_management/configError',
    { params }
  )
}

/** 导出疑似配置异常组串（xlsx，Web 端下载） */
export function exportStringConfigError(params?: StringConfigErrorParams) {
  return downloadFile(
    '/api/aofei-power-station/PowerStation/string_management/configError/export',
    params
  )
}

/** 批量同步逆变器组串配置（源站 `getBatchStringConfigByFunsionSolar`） */
export function batchSyncStringConfig(snList: string[]) {
  return request<unknown>(
    '/api/aofei-power-station/PowerStation/string_management/getBatchStringConfigByFunsionSolar',
    { method: 'POST', body: { snList } }
  )
}

/** 运维经理（负责人）选项 */
export function getResponsiblePersons() {
  return request<Array<{ fullName: string; id: string; uuid?: string }>>(
    '/api/aofei-power-station/powerStationProductionPlanning/list/responsiblePerson',
    { params: { filtered: true } }
  )
}

/** 上传组串图纸（源站附件服务，字段名 `files`） */
export function uploadStringDrawing(asset: UploadAsset) {
  return uploadImageFile('/api/aofei-system/system/attachment/upload/image', asset)
}
