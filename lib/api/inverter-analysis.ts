import { request } from '@/lib/api/client'

/**
 * 逆变器分析 API（迁移自 aofeine-yz `src/api/oam/analysis/index.ts` 的
 * `getInverterChart` / `AnalysisApi.InverterChart`）。
 *
 * 源站契约：`GET /api/aofei-diagnostic-analysis/InverterAnalysis/data_GeneratedPower`
 *  - GET + query（源站 POST 会 405）；
 *  - `time` 必传，格式 `yyyy-MM-dd`，缺省会被后端判为「时间类型不能为空」；
 *  - `sn` 为空时后端返回 `data: []`（不是错误），页面必须展示空状态，
 *    不能补造任何曲线点。
 */

const INVERTER_CHART_PATH =
  '/api/aofei-diagnostic-analysis/InverterAnalysis/data_GeneratedPower'

/** 逆变器分析图表数据（`data_GeneratedPower` 响应里的 `data`） */
export type InverterChart = {
  /** 时间轴，实测为 `HH:00`，也兼容 `yyyy-MM-dd HH:mm:ss` */
  time: string[]
  /** 理论功率，单位 kW */
  theoreticalPower: number[]
  /** 实际功率，单位 kW */
  actualPower: number[]
  /** 功率比，后端按「实际 / 理论 × 100」计算，单位为百分数 */
  powerRatio?: number[]
  /** 组串电流离散度 */
  stringCurrentDispersion?: number[]
  /** 转换效率，单位为百分数 */
  transferEfficiency?: number[]
}

export type InverterChartParams = {
  /** 逆变器设备 SN；空字符串表示不指定设备（后端只返回空曲线） */
  sn?: string
  /** 查询日期 `yyyy-MM-dd` */
  time?: string
}

function todayText() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

type RawRecord = Record<string, unknown>

function isRecord(value: unknown): value is RawRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function numeric(value: unknown) {
  if (value === null || value === undefined || value === '') return Number.NaN
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

function numericArray(value: unknown) {
  if (!Array.isArray(value)) return undefined
  return value.map(numeric)
}

/** 源站契约形状：`{ time: [], theoreticalPower: [], ... }` 并行数组 */
function fromRecord(record: RawRecord): InverterChart | null {
  if (!Array.isArray(record.time)) return null
  return {
    time: record.time.map((item) => String(item ?? '')),
    theoreticalPower: numericArray(record.theoreticalPower) ?? [],
    actualPower: numericArray(record.actualPower) ?? [],
    powerRatio: numericArray(record.powerRatio),
    stringCurrentDispersion: numericArray(record.stringCurrentDispersion),
    transferEfficiency: numericArray(record.transferEfficiency),
  }
}

/**
 * 兼容逐点行数组：`[{ time, theoreticalPower, actualPower, ... }]`。
 * 实测「无数据」时后端返回 `data: []`，说明该接口也可能按列表下发；
 * 这里只做形状转换，不补点、不改数值。
 */
function fromRows(rows: unknown[]): InverterChart | null {
  const records = rows.filter(isRecord)
  if (records.length === 0) return null
  const points = records.filter(
    (record) => record.time !== undefined && record.time !== null && record.time !== ''
  )
  if (points.length === 0) return null
  return {
    time: points.map((record) => String(record.time)),
    theoreticalPower: points.map((record) => numeric(record.theoreticalPower)),
    actualPower: points.map((record) => numeric(record.actualPower)),
    powerRatio: points.map((record) => numeric(record.powerRatio)),
    stringCurrentDispersion: points.map((record) =>
      numeric(record.stringCurrentDispersion)
    ),
    transferEfficiency: points.map((record) => numeric(record.transferEfficiency)),
  }
}

function normalizeChart(data: unknown): InverterChart | null {
  if (Array.isArray(data)) return data.length === 0 ? null : fromRows(data)
  if (!isRecord(data)) return null
  return fromRecord(data)
}

/**
 * 逆变器分析曲线。
 *
 * 后端无数据时返回 `data: []` / `null`，这里统一归一成 `null`，
 * 页面只需处理「有曲线 / 无曲线」两种状态，不会拿到半截对象去画图。
 */
export async function getInverterChart(
  params: InverterChartParams = {}
): Promise<InverterChart | null> {
  const data = await request<unknown>(INVERTER_CHART_PATH, {
    params: {
      sn: params.sn ?? '',
      time: params.time || todayText(),
    },
  })
  return normalizeChart(data)
}

type ErrorLike = {
  code?: unknown
  message?: unknown
  name?: unknown
  status?: unknown
}

/**
 * 读取失败的真实状态码。
 * 业务错误可能以 HTTP 200 + `code` 下发，所以优先用 HTTP status，其次用 code。
 */
function httpStatus(error: unknown) {
  if (!error || typeof error !== 'object') return 0
  const candidate = error as ErrorLike
  const status = typeof candidate.status === 'number' ? candidate.status : 0
  if (status >= 400) return status
  return typeof candidate.code === 'number' ? candidate.code : 0
}

/**
 * 把接口失败原因翻成中文，避免把 `NotLogin` / `HTTP 500` 原样抛给用户。
 *
 * 该接口未登录时返回 HTTP 200 + `{ code: 401, msg: "NotLogin", data: null }`，
 * 由 client 抛出 ApiError(401)；诊断分析服务异常时返回 5xx。
 */
export function inverterAnalysisErrorMessage(error: unknown) {
  const fallback = '逆变器分析加载失败，请稍后重试'
  const raw = error instanceof Error ? error.message.trim() : ''
  const status = httpStatus(error)

  if (status === 401 || /not\s*log\s*in/i.test(raw)) {
    return '登录状态已失效（401 NotLogin），请重新登录后再查看逆变器分析'
  }
  if (status === 403) {
    return '当前账号无权查看逆变器分析（403），请联系管理员开通诊断分析权限'
  }
  if (status === 404) {
    return '逆变器分析接口不存在（404），请确认诊断分析服务的网关路由'
  }
  if (status >= 500) {
    return `诊断分析服务内部错误（HTTP ${status}），请稍后重试或调整设备 SN / 查询日期`
  }
  if (status === -2) {
    return `网络请求失败：${raw || '请检查服务是否可达'}`
  }
  if (raw) return `逆变器分析查询失败：${raw}`
  return fallback
}
