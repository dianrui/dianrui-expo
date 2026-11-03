/**
 * 数值 / 百分比 / 容量的统一格式化。
 *
 * 之前各页面各写 `toFixed`（全站 90+ 处），千分位、小数位、单位换算规则不一致。
 * 新代码统一走这里；老代码可以逐步替换。
 */

type Numeric = number | string | null | undefined

function toNumber(value: Numeric): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export type FormatNumberOptions = {
  /** 小数位，默认 0 */
  digits?: number
  /** 千分位，默认开启 */
  grouping?: boolean
  /** 空值占位，默认 '-' */
  fallback?: string
}

/** 普通数字：`1234567.891` → `1,234,567.89` */
export function formatNumber(value: Numeric, options: FormatNumberOptions = {}) {
  const { digits = 0, grouping = true, fallback = '-' } = options
  const parsed = toNumber(value)
  if (parsed === null) return fallback

  const fixed = parsed.toFixed(digits)
  if (!grouping) return fixed

  const [intPart, decimalPart] = fixed.split('.')
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return decimalPart ? `${grouped}.${decimalPart}` : grouped
}

/** 百分比：`0.9847` → `98.47%`（入参可以是 0~1 也可以是 0~100，按 `ratio` 区分） */
export function formatPercent(value: Numeric, options: { digits?: number; ratio?: boolean } = {}) {
  const { digits = 2, ratio = true } = options
  const parsed = toNumber(value)
  if (parsed === null) return '-'
  const percent = ratio ? parsed * 100 : parsed
  return `${percent.toFixed(digits)}%`
}

const ENERGY_UNITS = ['kWh', 'MWh', 'GWh', 'TWh'] as const
const POWER_UNITS = ['kWp', 'MWp', 'GWp', 'TWp'] as const

/**
 * 能量 / 容量按 1000 进制换单位：`3.383e8 kWh` → `338.30 GWh`。
 * 与国内首页的 `toUnit` 保持一致，供其他页面复用。
 */
export function formatUnit(
  value: Numeric,
  options: { units?: readonly string[]; digits?: number; fallback?: string } = {}
) {
  const { units = ENERGY_UNITS, digits = 2, fallback = '-' } = options
  const parsed = toNumber(value)
  if (parsed === null) return { unit: units[0], value: fallback }

  let current = parsed
  let index = 0
  while (Math.abs(current) >= 10_000 && index < units.length - 1) {
    current /= 1000
    index += 1
  }
  return { unit: units[index], value: current.toFixed(digits) }
}

/** 容量专用：kWp → MWp → GWp */
export function formatCapacity(value: Numeric, digits = 2) {
  return formatUnit(value, { units: POWER_UNITS, digits })
}

/** 千分位 + 单位拼接，列表单元格用得上 */
export function formatWithUnit(value: Numeric, unit?: string, digits = 2) {
  const text = formatNumber(value, { digits })
  return unit ? `${text} ${unit}` : text
}
