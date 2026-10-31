import { request, requestBody } from '@/lib/api/client'

/**
 * OAM 电站看板（电站列表 / 运维平台电站看板）API。
 *
 * 与 Vue 源站 `src/api/oam/powerstation/dashboard.ts` 的路径保持一致，统一加上
 * `/api` 前缀（Expo 客户端需要通过 dev-proxy / Nginx）。
 */

const STATION_BASE = '/api/aofei-power-station/PowerStation'
const MONITOR_BASE = '/api/aofei-online-monitor'
const DIAGNOSTIC_BASE = '/api/aofei-diagnostic-analysis'
const STATISTIC_BASE = '/api/aofei-statistic'

export type HistoryGranularity = 'all' | 'month' | 'year'

export type DashboardStation = {
  address?: string
  /** 建站日期 */
  builddate?: string
  chargeperson?: string
  city: string
  /** 区县，部分电站的 provincecitydistrict 只有省-市 两段 */
  district?: string
  gridsupplypointvoltage?: string
  id: string
  installcapacity: number
  latitude?: number
  longitude?: number
  name: string
  phone?: string
  powerStationCategoryName?: string
  powerstationtype?: string
  province: string
  provincecitydistrict?: string
  siteno?: string
  uuid: string
}

type RawStation = {
  address?: null | string
  builddate?: null | string
  chargeperson?: null | string
  gridsupplypointvoltage?: null | string
  id?: null | string
  installcapacity?: null | number | string
  latitude?: null | number | string
  longitude?: null | number | string
  name?: null | string
  phone?: null | string
  powerStationCategoryName?: null | string
  powerstationtype?: null | string
  provincecitydistrict?: null | string
  siteno?: null | string
  uuid?: null | string
}

export type DashboardStationDetail = {
  address?: string
  chargeperson?: string
  gridsupplypointvoltage?: string
  id: string
  innerSiteId?: string
  installcapacity: number
  latitude?: string
  longitude?: string
  name: string
  phone?: string
  powerStationCategoryName?: string
  uuid: string
}

export type DashboardDayStat = {
  actualElectricityGeneration: number
  effectiveHourUtilization: number
  powerStationName?: string
  pr: number
  solarIrradiance: number
  theoreticalPowerGeneration: number
}

export type DashboardEnergyFlow = {
  installCapacity: number
  /** 直流功率（kW） */
  p: number
  /** 交流功率（kW） */
  pdc: number
}

export type DashboardHistoryPoint = {
  date: string
  effectiveDuration: number
  powerGeneration: number
}

export type DashboardPowerPoint = {
  actualPower: number
  theoreticalPower: number
  time: string
}

export type DashboardCleanLog = {
  endTime: string
  id: string
  siteName: string
  siteUuid: string
  startTime: string
  workOrderId: string
}

export type DashboardForecastDay = {
  city?: string
  date: string
  high: number
  low: number
  weather: string
  weekday: string
}

function toNumber(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function optionalNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function text(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback
  return String(value)
}

function regionParts(value: string) {
  const parts = value
    .split('-')
    .map((part) => part.trim())
    .filter(Boolean)
  return {
    province: parts[0] ?? '其他',
    city: parts[1] ?? '其他',
    district: parts[2],
  }
}

function mapStation(row: RawStation): DashboardStation {
  const region = regionParts(text(row.provincecitydistrict))
  return {
    address: row.address ?? undefined,
    builddate: row.builddate ?? undefined,
    chargeperson: row.chargeperson ?? undefined,
    city: region.city,
    district: region.district,
    gridsupplypointvoltage: row.gridsupplypointvoltage ?? undefined,
    id: text(row.id),
    installcapacity: toNumber(row.installcapacity),
    latitude: optionalNumber(row.latitude),
    longitude: optionalNumber(row.longitude),
    name: text(row.name, '未命名电站'),
    phone: row.phone ?? undefined,
    powerStationCategoryName: row.powerStationCategoryName ?? undefined,
    powerstationtype: row.powerstationtype ?? undefined,
    province: region.province,
    provincecitydistrict: row.provincecitydistrict ?? undefined,
    siteno: row.siteno ?? undefined,
    uuid: text(row.uuid),
  }
}

/**
 * 全部电站（当前租户 355 座）。
 *
 * 源站用 `power_station/page?current=1&pageSize=500` 一次取全量，
 * 因为该接口带 `provincecitydistrict`（省-市-区县），可以按省/市分组。
 */
export async function getDashboardStations(): Promise<DashboardStation[]> {
  const body = await requestBody<RawStation[]>(`${STATION_BASE}/power_station/page`, {
    params: { current: 1, pageSize: 500 },
  })
  return (body.data ?? []).map(mapStation).filter((station) => station.uuid !== '')
}

/** 电站详情（按 uuid） */
export function getDashboardStationDetail(uuid: string) {
  return request<DashboardStationDetail | null>(
    `${MONITOR_BASE}/onLine_monitor/PowerStation/getStationByUuid/${encodeURIComponent(uuid)}`
  )
}

/** 电站当日分析指标；接口返回数组，取第一条 */
export async function getDashboardDayStat(input: { date: string; uuid: string }) {
  const list = await request<DashboardDayStat[]>(
    `${DIAGNOSTIC_BASE}/areaAnalysis/data`,
    {
      params: {
        endTime: input.date,
        powerStationUuid: input.uuid,
        startTime: input.date,
        type: 'day',
      },
    }
  )
  return list?.[0] ?? null
}

/** 能量流动数据（直流功率 / 交流功率 / 装机容量） */
export function getDashboardEnergyFlow(uuid: string) {
  return request<DashboardEnergyFlow | null>(
    `${MONITOR_BASE}/app/power_station/getEnergyFlowData`,
    { method: 'POST', body: { stationUUID: uuid } }
  )
}

/** 发电历史；date 的含义由 granularity 决定（日 / 月 / 年） */
export async function getDashboardHistory(input: {
  dateTime: string
  granularity: HistoryGranularity
  uuid: string
}): Promise<DashboardHistoryPoint[]> {
  const data = await request<{ itemList?: RawHistoryItem[] | null } | null>(
    `${STATISTIC_BASE}/Statistic/PowerGeneration/getPowerGenerationHistory`,
    {
      params: {
        dateTime: input.dateTime,
        granularity: input.granularity,
        powerstationuuid: input.uuid,
      },
    }
  )
  return (data?.itemList ?? []).map((item) => ({
    date: text(item.date),
    effectiveDuration: toNumber(item.effective_Duration),
    powerGeneration: toNumber(item.powerGeneration),
  }))
}

type RawHistoryItem = {
  date?: null | number | string
  effective_Duration?: null | number | string
  powerGeneration?: null | number | string
}

/** 电站功率曲线（15 分钟一个点，单位 kW） */
export async function getDashboardPowerCurve(input: {
  date: string
  uuid: string
}): Promise<DashboardPowerPoint[]> {
  const list = await request<RawPowerPoint[] | null>(
    `${DIAGNOSTIC_BASE}/InverterAnalysis/data_GeneratedPowerOfPowerStation`,
    {
      params: {
        powerStationUuid: input.uuid,
        time: input.date.slice(0, 10),
      },
    }
  )
  return (list ?? [])
    .map((point) => ({
      actualPower: toNumber(point.actualPower),
      theoreticalPower: toNumber(point.theoreticalPower),
      time: text(point.time),
    }))
    .sort((a, b) => a.time.localeCompare(b.time))
}

type RawPowerPoint = {
  actualPower?: null | number | string
  theoreticalPower?: null | number | string
  time?: null | string
}

/** 清洗记录（保留分页 total） */
export async function getDashboardCleanLogs(input: {
  current: number
  pageSize: number
  uuid: string
}): Promise<{ rows: DashboardCleanLog[]; total: number }> {
  const body = await requestBody<RawCleanLog[] | RawCleanPage>(
    `${STATION_BASE}/cleanHistory/page`,
    {
      params: {
        current: input.current,
        pageSize: input.pageSize,
        siteUuid: input.uuid,
      },
    }
  )
  const page = body.data
  const rows = Array.isArray(page) ? page : page?.list ?? []
  const total = Array.isArray(page) ? rows.length : page?.totalCount ?? 0
  return {
    rows: rows.map((row) => ({
      endTime: text(row.endTime ?? row.actualProcessingEndTime),
      id: text(row.id),
      siteName: text(row.siteName),
      siteUuid: text(row.siteUuid),
      startTime: text(row.startTime ?? row.actualProcessingStartTime),
      workOrderId: text(row.workOrderId),
    })),
    total,
  }
}

type RawCleanLog = {
  actualProcessingEndTime?: null | string
  actualProcessingStartTime?: null | string
  endTime?: null | string
  id?: null | string
  siteName?: null | string
  siteUuid?: null | string
  startTime?: null | string
  workOrderId?: null | string
}

type RawCleanPage = {
  list?: RawCleanLog[] | null
  totalCount?: null | number
}

/* -------------------------------------------------------------------------- */
/* 看板写操作（对齐 Vue 源站 oam/powerstation/station-dashboard）                  */
/* -------------------------------------------------------------------------- */

/** 更新清洗时间（源站「清洗时间配置」弹窗：POST cleanHistory/update） */
export function updateDashboardCleanLog(data: {
  endTime: string
  id?: string
  siteUuid: string
  startTime: string
}) {
  return requestBody<unknown>(`${STATION_BASE}/cleanHistory/update`, {
    method: 'POST',
    body: data,
  })
}

/** 同步逆变器历史数据（源站 device_management/syncHistoryData） */
export function syncDashboardStationHistory(data: {
  endDate: string
  siteUuids: string[]
  startDate: string
}) {
  return requestBody<unknown>(`${STATION_BASE}/device_management/syncHistoryData`, {
    method: 'POST',
    body: data,
  })
}

/** 单台逆变器的功率曲线（接口按电站一次返回全部逆变器） */
export type DashboardInverterPowerSeries = {
  inverterName: string
  points: DashboardPowerPoint[]
}

type RawInverterSeries = {
  inverterName?: null | string
  plist?: RawPowerPoint[] | null
}

/**
 * 逆变器功率曲线。不传 SN 时一次返回该电站下全部逆变器：
 * `[{ inverterName, plist: [{ time, actualPower, theoreticalPower }] }]`
 */
export async function getDashboardInverterPowerCurve(input: {
  time: string
  uuid: string
}): Promise<DashboardInverterPowerSeries[]> {
  const list = await request<RawInverterSeries[] | null>(
    `${DIAGNOSTIC_BASE}/InverterAnalysis/data_GeneratedPowerOfInverter`,
    {
      params: {
        powerStationUuid: input.uuid,
        time: input.time.slice(0, 10),
      },
    }
  )
  return (list ?? []).map((item) => ({
    inverterName: text(item.inverterName, '逆变器'),
    points: (item.plist ?? [])
      .map((point) => ({
        actualPower: toNumber(point.actualPower),
        theoreticalPower: toNumber(point.theoreticalPower),
        time: text(point.time),
      }))
      .sort((a, b) => a.time.localeCompare(b.time)),
  }))
}

/* ---------------------------------------------------------------- 情况说明 */

const EXCEPTION_BASE = '/api/aofei-power-station/siteExceptionFactor'

/** 异常类型字典项（abnormal_type：污染 / 故障 / 纠纷…） */
export type DashboardAbnormalType = {
  code: string
  desc: string
}

/** 电站「情况说明」行（siteExceptionFactor） */
export type DashboardExceptionFactor = {
  exceptionFactor: string
  exceptionFactorDesc: string
  id?: string
  remark: string
  siteUuid: string
}

type RawAbnormalType = {
  code?: null | string
  desc?: null | string
}

type RawExceptionFactor = {
  exceptionFactor?: null | string
  exceptionFactorDesc?: null | string
  id?: null | string
  remark?: null | string
  siteUuid?: null | string
}

/** 异常类型字典（GET /system/dict/getKey/abnormal_type） */
export async function getDashboardAbnormalTypes(): Promise<DashboardAbnormalType[]> {
  const result = await request<null | { valueList?: RawAbnormalType[] | null }>(
    '/api/aofei-system/system/dict/getKey/abnormal_type'
  )
  return (result?.valueList ?? [])
    .map((item) => ({ code: text(item.code), desc: text(item.desc) }))
    .filter((item) => item.code !== '')
}

/** 电站「情况说明」列表（路径参数 siteUuid） */
export async function getDashboardExceptionFactors(siteUuid: string) {
  const list = await request<RawExceptionFactor[] | null>(
    `${EXCEPTION_BASE}/list/${encodeURIComponent(siteUuid)}`
  )
  return (list ?? [])
    .map((item) => ({
      exceptionFactor: text(item.exceptionFactor),
      exceptionFactorDesc: text(item.exceptionFactorDesc),
      id: item.id ?? undefined,
      remark: text(item.remark),
      siteUuid: text(item.siteUuid) || siteUuid,
    }))
    .filter((item) => item.exceptionFactor !== '')
}

/** 保存电站「情况说明」（源站只提交有内容的行） */
export function saveDashboardExceptionFactors(data: {
  items: DashboardExceptionFactor[]
  siteUuid: string
}) {
  return requestBody<unknown>(`${EXCEPTION_BASE}/save`, {
    method: 'POST',
    body: data,
  })
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

type RawForecastDay = {
  date?: null | string
  maxTemperature?: null | number
  minTemperature?: null | number
  skycon?: null | { code?: null | string; value?: null | string }
}

/** 天气预报（源站按经纬度查询，body { day, lat, lng }） */
export async function getDashboardForecast(input: {
  day?: number
  lat: number
  lng: number
}): Promise<DashboardForecastDay[]> {
  const list = await request<RawForecastDay[] | null>(
    `${MONITOR_BASE}/onLine_monitor/PowerStation/getForecastForApi`,
    {
      method: 'POST',
      body: { day: input.day ?? 7, lat: input.lat, lng: input.lng },
    }
  )
  return (list ?? []).map((item) => {
    const date = text(item.date)
    const parsed = new Date(`${date}T00:00:00`)
    return {
      date,
      high: toNumber(item.maxTemperature),
      low: toNumber(item.minTemperature),
      weather: text(item.skycon?.code ?? item.skycon?.value),
      weekday: Number.isNaN(parsed.getTime()) ? '' : WEEKDAYS[parsed.getDay()] ?? '',
    }
  })
}
