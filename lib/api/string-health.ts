import { request, requestBody } from '@/lib/api/client'

/**
 * 组串健康度 / 异常组串派单 API
 *
 * 源页面：`views/oam/analysis/string-health/index.vue`
 * 源接口（均为 GET + query）：
 * - `GET /aofei-power-station/PowerStation/string_management/getStringHealthBatchList`
 * - `GET /aofei-power-station/PowerStation/string_management/getStringHealthList`
 *
 * `getStringHealthList` 的 `stringHealthLevelList` 必传（缺省时后端返回 500）；
 * 等级汇总字段在 `data` 顶层，`total` 在 envelope 顶层，因此分页查询用
 * `requestBody` 保留 `total`。
 */

/** 健康等级：4 优 / 3 良 / 2 中 / 1 可 / 0 差（后端为数值，不是中文） */
export type StringHealthLevelValue = 0 | 1 | 2 | 3 | 4

/** 组串健康度明细行 */
export type StringHealthRow = {
  devName: string
  id?: string
  maxModulePower: number
  moduleQuantity: number
  provincecitydistrict?: string
  pvIndex: string
  serviceHours: number
  siteName: string
  siteUuid?: string
  sn?: string
  stringCapacity: number
  stringHealthLevel: number
  stringHealthLevelDesc?: string
  stringHealthScore: number
  [key: string]: unknown
}

/** 组串健康度统计批次（`id: "0"` 表示最新批次） */
export type StringHealthBatch = {
  countEndTime: string
  countStartTime: string
  id: string
  [key: string]: unknown
}

/** 组串健康度汇总（接口固定返回全量等级汇总，不受 stringHealthLevelList 影响） */
export type StringHealthOverview = {
  countEndTime?: string
  countStartTime?: string
  differenceCapacity: number
  differenceQuantity: number
  generalCapacity: number
  generalQuantity: number
  goodCapacity: number
  goodQuantity: number
  niceCapacity: number
  niceQuantity: number
  noPowerGenerationCapacity: number
  noPowerGenerationQuantity: number
  stringHealthBatchId?: string
  totalCapacity: number
  totalQuantity: number
}

/** 组串健康度分页响应：汇总 + 当前筛选结果 */
export type StringHealthPageData = StringHealthOverview & {
  list: StringHealthRow[]
  pageNumber: number
  pageSize: number
  totalCount: number
  totalPage: number
}

export type StringHealthParams = {
  current: number
  pageSize: number
  siteUuid: string
  /** 批次 id，`"0"` 表示最新批次 */
  stringHealthBatchId?: string
  /** 逗号分隔的健康等级数值，如 `"4,3,2,1,0"`；必传 */
  stringHealthLevelList: string
}

/** 统计批次列表，按接口返回顺序（最新的在前） */
export function getStringHealthBatchList() {
  return request<StringHealthBatch[]>(
    '/api/aofei-power-station/PowerStation/string_management/getStringHealthBatchList'
  )
}

/** 组串健康度分页查询：汇总字段在 `data` 顶层，`total` 在 envelope 顶层 */
export function getStringHealthPage(params: StringHealthParams) {
  return requestBody<StringHealthPageData>(
    '/api/aofei-power-station/PowerStation/string_management/getStringHealthList',
    { params }
  )
}
