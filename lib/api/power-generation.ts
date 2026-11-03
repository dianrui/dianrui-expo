import { ApiError, request, requestBody } from '@/lib/api/client'

/**
 * 发电量统计 API（迁移自 aofeine-yz 的 `src/api/oam/statistic/index.ts`）。
 *
 * 路径与 public.aofeine.com 原站一致：Web 端经 `scripts/dev-proxy.cjs` /
 * Nginx 把 `/api/*` 原样转发给运维后端（gfgj），因此这里统一保留 `/api` 前缀。
 *
 * 实测（未登录探测，2026-10-31）：全部端点可达，均返回
 * `{"code":401,"success":true,"msg":"NotLogin","data":null}`，
 * 说明统计服务要求带 Authorization 会话；页面侧必须给出中文 401 提示，
 * 且不得在无数据时填充任何伪造行。
 */

/** 统计单位：日 / 月 / 年（原站 RadioGroup 的三个选项） */
export type GenerationGranularity = 'day' | 'month' | 'year'

const STATISTIC_BASE = '/api/aofei-statistic/Statistic'

/** 发电量统计 · 单个时段电量（time 的含义随 granularity 变化） */
export type PowerGenerationBucket = {
  /** 统计周期：day -> yyyy-MM-dd，month -> yyyy-M，year -> yyyy */
  date: string
  powerstationname: string
  /** 日视图 0-23 时，月视图 1-31 日，年视图 1-12 月 */
  time: number | string
  /** 该时段发电量(kWh) */
  dph: number
  [key: string]: unknown
}

/** 发电量统计 · 一个电站一个周期的数据（原站 dphVo 结构） */
export type PowerGenerationGroup = {
  /** 该周期合计发电量(kWh) */
  dph: number
  dphVo: PowerGenerationBucket[] | null
  [key: string]: unknown
}

/** 发电量查询参数（与原站「统计报表 · 发电量统计」一致） */
export type PowerGenerationParams = {
  /** 结束日期 yyyy-MM-dd（后端只接受完整日期，月/年选择需前端展开） */
  endTime: string
  /** 统计单位：日 / 月 / 年 */
  granularity: GenerationGranularity
  /** 电站 uuid，多个用英文逗号分隔（后端按查询串解析，过多会 414） */
  powerstationuuidlist: string
  /** 开始日期 yyyy-MM-dd */
  startTime: string
}

/**
 * 发电量统计（GET /Statistic/PowerGeneration/getPowerGeneration）。
 *
 * 注意：
 *  - 后端在缺少电站参数时返回 500，所以页面必须先选电站再查询；
 *  - 该接口按电站逐个统计，单站日/月约 1s、单站年约 5s、多站年可到 10s 以上，
 *    Vue 侧把超时放宽到 120s；本端 client 未暴露超时配置，查询过大时需调用方收敛范围。
 */
export function getPowerGeneration(params: PowerGenerationParams) {
  return request<PowerGenerationGroup[] | null>(
    `${STATISTIC_BASE}/PowerGeneration/getPowerGeneration`,
    { params }
  )
}

/**
 * 同上，但保留 envelope 的 `msg`：
 * 后端对「无逆变器」的电站只回 msg、不回数据，页面需要把这条说明透出给用户。
 */
export function getPowerGenerationEnvelope(params: PowerGenerationParams) {
  return requestBody<PowerGenerationGroup[] | null>(
    `${STATISTIC_BASE}/PowerGeneration/getPowerGeneration`,
    { params }
  )
}

/** 发电曲线数据点（运维平台按 uuid + 基准日期查询） */
export type CurvePoint = {
  powerStationName: string
  /** yyyyMMdd */
  time: number
  value: number
}

/** 发电曲线（原站按电站名称数组查询的旧结构） */
export type CurveData = {
  days: string[]
  series: Array<{ data: number[]; name: string }>
}

/** 发电曲线 · 按电站名称查询（原站 `curve` 的 siteNames 形态） */
export function getCurve(siteNames: string[]) {
  return request<CurveData>(`${STATISTIC_BASE}/PowerGeneration/curve`, {
    body: { siteNames },
    method: 'POST',
  })
}

/** 发电曲线 · 按电站 uuid 与基准日期查询（发电曲线页在用，返回每组一个电站的点集） */
export function getGenerationCurve(params: {
  date?: string
  powerStationUuids: string[]
}) {
  return request<CurvePoint[][]>(`${STATISTIC_BASE}/PowerGeneration/curve`, {
    body: params,
    method: 'POST',
  })
}

/** 省份电站数量（发电曲线左侧树第一层，也用于发电量页的省份筛选） */
export type ProvinceStationStatistic = {
  inverterNum: number
  province: string
  stationNumber: number
  totalInstallcapacity: number
  [key: string]: unknown
}

/** 省份下的电站（左侧树第二层） */
export type ProvinceSite = {
  address: string
  id: string
  name: string
  powerstationalarmstate: string
  provincecitydistrict: string
  siteno: string
  uuid: string
  [key: string]: unknown
}

/** 各省电站数量（GET /onLine_monitor/PowerStation/getStationNumberByProvince） */
export function getStationNumberByProvince() {
  return request<ProvinceStationStatistic[]>(
    '/api/aofei-online-monitor/onLine_monitor/PowerStation/getStationNumberByProvince'
  )
}

/** 按省份查询电站（GET /power_station/listQueryByProvince/{province}） */
export function getSitesByProvince(province: string) {
  return request<ProvinceSite[]>(
    `/api/aofei-power-station/PowerStation/power_station/listQueryByProvince/${encodeURIComponent(
      province
    )}`
  )
}

/**
 * 把统计接口的失败原因翻成中文，避免把 `NotLogin` / `HTTP 500` 直接抛给用户。
 *
 * 统计类接口在无会话时会返回 HTTP 200 + `{code:401, msg:"NotLogin"}`，
 * client 会抛 ApiError(401)；后端计算异常时则抛 500/414 等状态码。
 */
export function statisticErrorMessage(
  error: unknown,
  fallback = '发电量统计加载失败，请稍后重试'
) {
  if (error instanceof ApiError) {
    const raw = error.message.trim()
    // 业务错误可能以 HTTP 200 + code 携带，优先用真实 HTTP 状态，其次用业务 code
    const status = error.status >= 400 ? error.status : error.code
    if (status === 401 || /not\s*log\s*in/i.test(raw)) {
      return '登录状态已失效（401 NotLogin），请重新登录后再查看发电量统计'
    }
    if (status === 414) {
      return '查询参数过长（414 URI Too Long）：请减少同时统计的电站数量（最多 10 个）或缩短日期范围'
    }
    if (status >= 500) {
      return `统计服务内部错误（HTTP ${status}），请稍后重试或缩小查询范围`
    }
    if (error.code === -2) {
      return `网络请求失败：${raw || '请检查服务是否可达'}`
    }
    if (raw) return `发电量统计查询失败：${raw}`
    return fallback
  }
  if (error instanceof Error && error.message.trim()) {
    const raw = error.message.trim()
    if (/not\s*log\s*in|401/i.test(raw)) {
      return '登录状态已失效（401 NotLogin），请重新登录后再查看发电量统计'
    }
    return `发电量统计查询失败：${raw}`
  }
  return fallback
}

/**
 * 单电站发电量历史。
 *
 * 对照 aofeine-yz `src/api/charging/index.ts` 的
 * `powerGenerationGetPowerGenerationHistory`：
 * GET /api/aofei-statistic/Statistic/PowerGeneration/getPowerGenerationHistory，
 * 参数 `powerstationuuid`（单个电站）+ `granularity` + `dateTime`
 *（年视图 YYYY、月视图 YYYY-MM、日视图 YYYY-MM-DD）。
 * 返回体的 `itemList` 每项是「一个时段」，时段电量在 `powerGeneration`。
 *
 * ⚠️ 后端只在 `granularity=month|year` 时返回数据：`granularity=day` 一律回
 * `{"code":200,"msg":"ok","data":null}`（2026-11-02 实测，多个电站 / 多个日期均如此），
 * 所以「日」视图不能用本接口，见下面的 `getStationGeneration`。
 */
export type PowerGenerationHistoryItem = {
  /** 日视图为 yyyy-MM-dd */
  date?: null | number | string
  /** 有效发电时长（参考页未展示） */
  effective_Duration?: null | number | string
  /** 该时段发电量(kWh) */
  powerGeneration?: null | number | string
  [key: string]: unknown
}

export function getPowerGenerationHistory(params: {
  dateTime: string
  granularity: GenerationGranularity
  powerstationuuid: string
}) {
  return request<{ itemList?: PowerGenerationHistoryItem[] | null } | null>(
    `${STATISTIC_BASE}/PowerGeneration/getPowerGenerationHistory`,
    { params }
  )
}

/** 各单位的时段列数：日视图 0-23 时、月视图 1-31 日、年视图 1-12 月 */
const BUCKET_COUNTS: Record<GenerationGranularity, number> = {
  day: 24,
  month: 31,
  year: 12,
}

/** 单电站一个统计周期的发电量（营账「发电量统计」的表格行） */
export type StationGenerationPeriod = {
  /** 后端返回的时段个数（实测日 24 / 月 31 / 年 12），决定表格显示几列 */
  bucketCount: number
  /** 统计周期：日视图 yyyy-MM-dd，月视图 yyyy-M，年视图 yyyy（后端原样返回） */
  period: string
  /** 电站名称 */
  station: string
  /** 周期合计(kWh) */
  total: number
  /** 分时段电量，下标固定（日 0-23 时 / 月 1-31 日 / 年 1-12 月），缺的时段补 0 */
  values: number[]
}

export type StationGenerationResult = {
  /** 后端说明；无数据时用来解释原因（例如「所选电站无逆变器，统计失败」） */
  message: string
  /** 一个统计周期一行：日视图选多天会有多行，月 / 年视图只有一行 */
  periods: StationGenerationPeriod[]
}

/**
 * 单电站发电量（「发电量统计」的日 / 月 / 年统一取数口）。
 *
 * 用的是统计报表同款接口 `getPowerGeneration`（原站 `Statistical/powerGeneration`
 * 就是它）：`granularity` + `startTime` + `endTime` + `powerstationuuidlist`，
 * 单电站就是一个 uuid。之所以不用 `getPowerGenerationHistory`：后端对
 * `granularity=day` 只回 `data:null`，日视图会永远空表。
 *
 * 月 / 年视图两个接口口径一致（月视图逐日电量与 `itemList` 完全相同），所以
 * 三种单位统一走本函数，避免两套结构。
 */
export async function getStationGeneration(params: {
  /** 结束日期 yyyy-MM-dd（后端只接受完整日期） */
  endTime: string
  granularity: GenerationGranularity
  /** 开始日期 yyyy-MM-dd */
  startTime: string
  /** 电站 uuid（单电站） */
  uuid: string
}): Promise<StationGenerationResult> {
  const envelope = await getPowerGenerationEnvelope({
    endTime: params.endTime,
    granularity: params.granularity,
    powerstationuuidlist: params.uuid,
    startTime: params.startTime,
  })
  const message = typeof envelope.msg === 'string' ? envelope.msg.trim() : ''
  const groups = Array.isArray(envelope.data) ? envelope.data : []
  const size = BUCKET_COUNTS[params.granularity] ?? 0

  const periods = groups
    .map((group): null | StationGenerationPeriod => {
      const buckets = Array.isArray(group?.dphVo) ? group.dphVo : []
      if (buckets.length === 0) return null
      const values = new Array<number>(size).fill(0)
      for (const bucket of buckets) {
        const time = Number(String(bucket?.time ?? '').trim())
        if (!Number.isFinite(time)) continue
        // 日视图 time 是 0-23 时，月 / 年视图从 1 开始（1-31 日 / 1-12 月）
        const index = params.granularity === 'day' ? time : time - 1
        if (!Number.isInteger(index) || index < 0 || index >= size) continue
        const value = Number(bucket?.dph ?? 0)
        values[index] = Number.isFinite(value) ? value : 0
      }
      const total = Number(group?.dph)
      return {
        bucketCount: buckets.length,
        period: String(buckets[0]?.date ?? '').trim() || params.startTime,
        station: String(buckets[0]?.powerstationname ?? '').trim(),
        total: Number.isFinite(total) ? total : values.reduce((sum, value) => sum + value, 0),
        values,
      }
    })
    .filter((period): period is StationGenerationPeriod => period !== null)

  return { message, periods }
}
