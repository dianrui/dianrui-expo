import { request, requestBody } from '@/lib/api/client'

/**
 * 电站组串分析（源站 /Analysis/StringInverterAnalysis）接口。
 *
 * 源页面实际使用的是 src/api/oam/analysis/string-analysis.ts：
 * - 左侧区域树：GET /PowerStation/power_station/v3/getAreaTreePowerStationList
 * - 单站组串明细：GET /PowerStation/string_management/v2/getPowerStationStringAnalysisList
 *
 * 实测（2026-10-31，gfgj.aofeine.com）：
 * - 明细接口用 POST（JSON 或 form）都会返回 405 Method Not Allowed，必须用 GET + query；
 * - stringHealthLevelList 必传，完全缺省会 500；传空串可返回全部类型/等级；
 * - 这里统一按源站 GET 形式实现。注意 lib/api/client 的 buildQuery 会跳过空字符串，
 *   因此明细查询至少要传当前运维可行性类型（NORMAL 等），不能依赖空串。
 */

export const PV_TYPE_KEYS = [
  'NORMAL',
  'WAITING_FOR_RECOVERY',
  'GIVE_UP_TREATMENT',
] as const

export type PvTypeKey = (typeof PV_TYPE_KEYS)[number]

export type StringHealthLevelKey = '0' | '1' | '2' | '3' | '4'

/** 运维可行性字典项（pv_type） */
export type PvTypeDictItem = {
  code: string
  defaulted?: boolean
  desc: string
  id?: number | string
  keyId?: number | string
  remark?: null | string
  [key: string]: unknown
}

export type PvTypeDict = {
  code: string
  desc: string
  valueList?: PvTypeDictItem[]
  [key: string]: unknown
}

/** 区域电站树节点（省 - 市 - 电站三级，children 为空即电站） */
export type StringAnalysisAreaNode = {
  children?: null | StringAnalysisAreaNode[]
  /** 当前筛选条件（类型 + 批次 + 等级）下该节点匹配的组串数 */
  count: number
  id?: string
  parentuuid?: string
  path?: string
  pathDesc?: string
  regionname?: string
  uuid: string
  [key: string]: unknown
}

/** 单个组串明细行 */
export type StringAnalysisStringRow = {
  devName?: string
  id: string
  maxModulePower?: number
  moduleQuantity?: number
  provincecitydistrict?: string
  pvIndex?: string
  pvType?: string
  pvTypeDesc?: string
  serviceHours?: number
  siteName?: string
  siteUuid?: string
  sn?: string
  stringCapacity?: number
  stringHealthLevel?: number
  stringHealthLevelDesc?: string
  stringHealthScore?: number
  [key: string]: unknown
}

/** 单个电站的明细 + 汇总（汇总字段不受 stringHealthLevelList 影响） */
export type StringAnalysisDetailData = {
  countEndTime?: string
  countStartTime?: string
  /** 可: 1 */
  differenceCapacity?: number
  differenceQuantity?: number
  /** 中: 2 */
  generalCapacity?: number
  generalQuantity?: number
  /** 无法处理型 */
  giveUpTreatmentCapacity?: number
  giveUpTreatmentQuantity?: number
  /** 良: 3 */
  goodCapacity?: number
  goodQuantity?: number
  installCapacity?: number
  list?: StringAnalysisStringRow[]
  /** 优: 4 */
  niceCapacity?: number
  niceQuantity?: number
  noPowerGenerationCapacity?: number
  /** 差: 0（未发电） */
  noPowerGenerationQuantity?: number
  /** 正常运维型 */
  normalCapacity?: number
  normalQuantity?: number
  pageNumber?: number
  pageSize?: number
  serviceHoursAvg?: number
  serviceHoursMax?: number
  stringHealthBatchId?: string
  totalCapacity?: number
  /** 逆变器台数，不是组串条数 */
  totalCount?: number
  totalPage?: number
  /** 批次内组串条数 */
  totalQuantity?: number
  /** 等待恢复型 */
  waitingForRecoveryCapacity?: number
  waitingForRecoveryQuantity?: number
  [key: string]: unknown
}

/** 组串健康度批次（id "0" 表示最新/默认批次） */
export type StringHealthBatch = {
  countEndTime: string
  countStartTime: string
  id: string
  [key: string]: unknown
}

/** 运维可行性字典（正常运维型 / 等待恢复型 / 无法处理型） */
export function getPvTypeDict() {
  return request<PvTypeDict>('/api/aofei-system/system/dict/getKey/pv_type')
}

/** 组串健康度批次列表（原站默认不选批次，展示全部批次的最新统计） */
export function getStringHealthBatchList() {
  return request<StringHealthBatch[]>(
    '/api/aofei-power-station/PowerStation/string_management/getStringHealthBatchList'
  )
}

/**
 * 左侧区域电站树。
 * - areaLevel=2 返回省/市/电站三级；
 * - pvTypeList 按运维可行性统计；
 * - stringHealthLevelList 为空时节点 count 为异常组串数（差 + 未发电）；
 * - 顶层 total 即页面上的「异常组串数量」。
 */
export function getStringAnalysisAreaTree(params: {
  areaLevel?: number | string
  pvTypeList?: string
  stringHealthBatchId?: string
  stringHealthLevelList?: string
}) {
  return requestBody<StringAnalysisAreaNode[]>(
    '/api/aofei-power-station/PowerStation/power_station/v3/getAreaTreePowerStationList',
    { params }
  )
}

/**
 * 选中电站的组串明细与汇总。
 *
 * 分页语义：current / pageSize 按逆变器台数分页，totalCount 也是逆变器台数；
 * 页面固定 pageSize=9999 一次拉全，再用 list 自行分组。
 */
export function getStringAnalysisDetail(params: {
  current: number
  pageSize: number
  siteUuid: string
  stringHealthBatchId?: string
  /** 必传：可传 NORMAL / WAITING_FOR_RECOVERY / GIVE_UP_TREATMENT，或叠加等级 "NORMAL,4" */
  stringHealthLevelList: string
}) {
  // 源站为 GET；POST 同路径实测 405，因此这里显式 GET。
  return requestBody<StringAnalysisDetailData>(
    '/api/aofei-power-station/PowerStation/string_management/v2/getPowerStationStringAnalysisList',
    { method: 'GET', params }
  )
}
