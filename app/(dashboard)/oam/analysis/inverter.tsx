import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  getInverterChart,
  inverterAnalysisErrorMessage,
  type InverterChart,
} from '@/lib/api/inverter-analysis'
import { success, warning } from '@/theme/colors'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const TABS = [
  { key: 'power', label: '发电功率' },
  { key: 'efficiency', label: '转换效率' },
] as const

type TabKey = (typeof TABS)[number]['key']

function formatDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const TODAY = formatDate(new Date())

function finiteNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function asNumber(value: unknown) {
  return finiteNumber(value) ?? 0
}

/**
 * 计算可以安全绘制的点数：时间轴与每条曲线在同一索引上都必须有有效数值。
 * 缺数据时直接截断，绝不把缺失点补成 0（否则会在图上凭空画出曲线）。
 */
function alignedLength(time: string[], columns: Array<number[] | undefined>) {
  if (time.length === 0) return 0
  let length = time.length
  for (const column of columns) {
    if (!column) return 0
    length = Math.min(length, column.length)
  }
  for (let index = 0; index < length; index += 1) {
    if (columns.some((column) => finiteNumber(column?.[index]) === null)) {
      return index
    }
  }
  return length
}

function maxOf(values?: number[]) {
  if (!values || !Array.isArray(values) || values.length === 0) return null
  let result: null | number = null
  for (const value of values) {
    const parsed = finiteNumber(value)
    if (parsed === null) continue
    result = result === null ? parsed : Math.max(result, parsed)
  }
  return result
}

function meanOf(values?: number[]) {
  if (!values || !Array.isArray(values) || values.length === 0) return null
  let sum = 0
  let count = 0
  for (const value of values) {
    const parsed = finiteNumber(value)
    if (parsed === null) continue
    sum += parsed
    count += 1
  }
  return count === 0 ? null : sum / count
}

function formatNumber(value: null | number, digits = 2) {
  if (value === null || !Number.isFinite(value)) return '-'
  return value.toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

/** 时间轴标签：`06:00` 原样保留，`2026-10-30 06:00:00` 只取 `06:00`。 */
function timeLabel(value: unknown) {
  const text = String(value ?? '').trim()
  if (!text) return '-'
  const parts = text.split(/[T ]/)
  const clock = parts.length > 1 ? parts[parts.length - 1] ?? text : text
  return /^\d{1,2}:\d{2}(:\d{2})?$/.test(clock) ? clock.slice(0, 5) : clock
}

type ChartView = {
  categories: string[]
  series: Array<{ color: string; data: number[]; name: string }>
}

function buildChartView(
  chart: InverterChart | null,
  tab: TabKey,
  brandColor: string
): ChartView {
  const time = Array.isArray(chart?.time) ? chart.time : []

  if (tab === 'efficiency') {
    const efficiency = Array.isArray(chart?.transferEfficiency)
      ? chart.transferEfficiency
      : []
    const length = alignedLength(time, [efficiency])
    return {
      categories: time.slice(0, length).map(timeLabel),
      series:
        length === 0
          ? []
          : [
              {
                color: warning[500],
                data: efficiency.slice(0, length).map(asNumber),
                name: '转换效率 (%)',
              },
            ],
    }
  }

  const theoretical = Array.isArray(chart?.theoreticalPower)
    ? chart.theoreticalPower
    : []
  const actual = Array.isArray(chart?.actualPower) ? chart.actualPower : []
  const length = alignedLength(time, [theoretical, actual])
  return {
    categories: time.slice(0, length).map(timeLabel),
    series:
      length === 0
        ? []
        : [
            {
              color: brandColor,
              data: theoretical.slice(0, length).map(asNumber),
              name: '理论功率 (kW)',
            },
            {
              color: success[500],
              data: actual.slice(0, length).map(asNumber),
              name: '实际功率 (kW)',
            },
          ],
  }
}

type MetricItem = { label: string; unit: string; value: string }

function Metric({ item }: { item: MetricItem }) {
  const empty = item.value === '-'
  return (
    <YStack
      flex={1}
      minW={150}
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={14}
      gap={6}
    >
      <Text fontSize={12} color="$gray10" numberOfLines={1}>
        {item.label}
      </Text>
      <XStack items="baseline" gap={4}>
        <Text fontSize={20} fontWeight="700" color="$color" numberOfLines={1}>
          {item.value}
        </Text>
        {empty ? null : (
          <Text fontSize={11} color="$gray10">
            {item.unit}
          </Text>
        )}
      </XStack>
    </YStack>
  )
}

/** 已生效的查询条件：刷新时沿用，避免读到输入框里尚未提交的值。 */
type AppliedQuery = { sn: string; time: string }

export default function InverterAnalysisPage() {
  const { brandColor } = useTemplateConfig()

  const [sn, setSn] = useState('')
  const [date, setDate] = useState(TODAY)
  const [tab, setTab] = useState<TabKey>('power')
  const [chart, setChart] = useState<InverterChart | null>(null)
  const [applied, setApplied] = useState<AppliedQuery>({ sn: '', time: TODAY })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [dateError, setDateError] = useState<null | string>(null)

  const requestId = useRef(0)
  const firstLoad = useRef(false)

  const loadChart = useCallback(async (nextSn: string, nextTime: string) => {
    const id = requestId.current + 1
    requestId.current = id
    setLoading(true)
    setError(null)
    setDateError(null)
    setChart(null)
    setApplied({ sn: nextSn, time: nextTime })
    try {
      const data = await getInverterChart({ sn: nextSn, time: nextTime })
      if (requestId.current !== id) return
      setChart(data)
    } catch (err) {
      if (requestId.current !== id) return
      setChart(null)
      setError(inverterAnalysisErrorMessage(err))
    } finally {
      if (requestId.current === id) setLoading(false)
    }
  }, [])

  // 源站 onMounted 会立即请求一次；SN 为空时后端只返回空曲线，页面展示空状态。
  useEffect(() => {
    if (firstLoad.current) return
    firstLoad.current = true
    void loadChart('', TODAY)
  }, [loadChart])

  const query = () => {
    const nextTime = date.trim()
    if (!DATE_PATTERN.test(nextTime)) {
      setDateError('日期格式应为 YYYY-MM-DD（示例：2026-10-31）')
      return
    }
    void loadChart(sn.trim(), nextTime)
  }

  const reset = () => {
    setSn('')
    setDate(TODAY)
    setDateError(null)
    void loadChart('', TODAY)
  }

  const refresh = () => {
    void loadChart(applied.sn, applied.time)
  }

  const view = useMemo(
    () => buildChartView(chart, tab, brandColor),
    [brandColor, chart, tab]
  )

  const metrics = useMemo<MetricItem[]>(() => {
    const theoreticalPeak = maxOf(chart?.theoreticalPower)
    const actualPeak = maxOf(chart?.actualPower)
    const ratioMean = meanOf(chart?.powerRatio)
    const efficiencyMean = meanOf(chart?.transferEfficiency)
    return [
      { label: '理论峰值功率', unit: 'kW', value: formatNumber(theoreticalPeak) },
      { label: '实际峰值功率', unit: 'kW', value: formatNumber(actualPeak) },
      { label: '平均功率比', unit: '%', value: formatNumber(ratioMean, 1) },
      { label: '平均转换效率', unit: '%', value: formatNumber(efficiencyMean, 1) },
    ]
  }, [chart])

  const tabTitle = tab === 'power' ? '发电功率曲线' : '转换效率曲线'

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="逆变器分析"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            逆变器分析
          </Text>
          <Text fontSize={13} color="$gray10">
            按设备 SN 与日期查看理论功率、实际功率与转换效率曲线
          </Text>
        </YStack>
        <AppButton size="sm" variant="outline" disabled={loading} onPress={refresh}>
          刷新
        </AppButton>
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={10}
      >
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={200}>
            <Text fontSize={12} color="$gray10" mb={4}>
              设备 SN
            </Text>
            <AppInput value={sn} onChangeText={setSn} placeholder="逆变器 SN" />
          </YStack>
          <YStack flex={1} minW={170}>
            <Text fontSize={12} color="$gray10" mb={4}>
              日期
            </Text>
            <AppInput
              value={date}
              onChangeText={setDate}
              placeholder="YYYY-MM-DD"
              error={dateError !== null}
              hint={dateError ?? undefined}
            />
          </YStack>
          <AppButton size="sm" disabled={loading} onPress={query}>
            查询
          </AppButton>
          <AppButton size="sm" variant="outline" disabled={loading} onPress={reset}>
            重置
          </AppButton>
        </XStack>
        <Text fontSize={12} color="$gray10">
          查询参数与源站一致：sn 为逆变器 SN，time 为 yyyy-MM-dd；SN 为空时后端只返回空曲线。
        </Text>
      </YStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      <XStack flexWrap="wrap" gap={12} width="100%">
        {metrics.map((item) => (
          <Metric key={item.label} item={item} />
        ))}
      </XStack>

      <XStack gap={8} flexWrap="wrap">
        {TABS.map((item) => {
          const active = tab === item.key
          return (
            <AppButton
              key={item.key}
              size="sm"
              variant={active ? 'primary' : 'outline'}
              onPress={() => setTab(item.key)}
            >
              {item.label}
            </AppButton>
          )
        })}
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={18}
        gap={12}
      >
        <XStack justify="space-between" items="center" gap={8} flexWrap="wrap">
          <YStack gap={2}>
            <Text fontSize={15} fontWeight="600" color="$color">
              {tabTitle}
            </Text>
            <Text fontSize={12} color="$gray10">
              {applied.sn
                ? `SN ${applied.sn} · 日期 ${applied.time}`
                : `日期 ${applied.time} · 未指定 SN`}
            </Text>
          </YStack>
          <Text fontSize={12} color="$gray10">
            {loading
              ? '加载中…'
              : error
                ? '加载失败'
                : view.categories.length > 0
                  ? `共 ${view.categories.length} 个点`
                  : '暂无曲线'}
          </Text>
        </XStack>

        {loading ? (
          <Text fontSize={13} color="$gray10">
            加载中…
          </Text>
        ) : error ? (
          <YStack items="center" gap={6} py={18}>
            <Text fontSize={14} fontWeight="600" color="$red10">
              曲线加载失败
            </Text>
            <Text fontSize={12} color="$gray10" text="center" lineHeight={20}>
              接口请求失败时不会绘制任何曲线，请按上方提示排查后重新查询。
            </Text>
          </YStack>
        ) : view.categories.length > 0 ? (
          <SimpleAreaChart
            categories={view.categories}
            height={340}
            series={view.series}
          />
        ) : (
          <YStack items="center" gap={6} py={18}>
            <Text fontSize={14} fontWeight="600" color="$color">
              {applied.sn ? '该设备在所选日期没有曲线数据' : '请填写设备 SN 后查询'}
            </Text>
            <Text fontSize={12} color="$gray10" text="center" lineHeight={20}>
              {applied.sn
                ? `接口未返回 ${applied.sn} 在 ${applied.time} 的曲线点，请确认 SN 与日期，或该设备当日无发电数据。`
                : '源接口在 SN 为空时返回空曲线；输入逆变器 SN 与日期后再次查询即可。'}
            </Text>
          </YStack>
        )}

        <Text fontSize={12} color="$gray10">
          数据来源：诊断分析 InverterAnalysis/data_GeneratedPower（GET + query）。接口返回空数组或失败时不绘制任何曲线，也不补造数据。
        </Text>
      </YStack>
    </YStack>
  )
}
