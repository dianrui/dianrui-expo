import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Spinner, Text, YStack } from 'tamagui'

import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import {
  CardBox,
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
} from '@/components/kit/TableShell'
import { TableTabs } from '@/components/kit/TableTabs'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  getInverterChart,
  inverterAnalysisErrorMessage,
  type InverterChart,
} from '@/lib/api/inverter-analysis'
import { success, warning } from '@/theme/colors'

/**
 * 逆变器分析
 *
 * 结构对照 `aofeine-yz/src/views/oam/analysis/inverter/index.vue`：
 * `Page` > 卡片（Tabs「发电功率 / 转换效率」+ 曲线图，图表高 460）。
 * 参考页没有筛选/指标/明细表，故只保留「设备 SN + 日期」查询条件
 * （源站 `getInverterChart({ sn, time })` 的参数与日期校验沿用原页面）。
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const CHART_HEIGHT = 460

const TABS = [
  { value: 'power', label: '发电功率' },
  { value: 'efficiency', label: '转换效率' },
] as const

type TabKey = (typeof TABS)[number]['value']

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
                name: '转换效率(%)',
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
              name: '理论功率(kW)',
            },
            {
              color: success[500],
              data: actual.slice(0, length).map(asNumber),
              name: '实际功率(kW)',
            },
          ],
  }
}

export default function InverterAnalysisPage() {
  const { brandColor } = useTemplateConfig()

  const [sn, setSn] = useState('')
  const [date, setDate] = useState(TODAY)
  const [tab, setTab] = useState<TabKey>('power')
  const [chart, setChart] = useState<InverterChart | null>(null)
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
    setChart(null)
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
    if (!nextTime) {
      setDateError('请选择查询日期')
      return
    }
    if (!DATE_PATTERN.test(nextTime)) {
      setDateError('日期格式应为 YYYY-MM-DD（示例：2026-10-31）')
      return
    }
    setDateError(null)
    void loadChart(sn.trim(), nextTime)
  }

  const reset = () => {
    setSn('')
    setDate(TODAY)
    setDateError(null)
    void loadChart('', TODAY)
  }

  const view = useMemo(
    () => buildChartView(chart, tab, brandColor),
    [brandColor, chart, tab]
  )

  return (
    <PageShell title="逆变器分析">
      { error ? <ErrorState title="加载失败" message={error} /> : null }

      <FilterCard
        actions={
          <>
            <AppButton size="sm" variant="default" onPress={reset}>
              重置
            </AppButton>
            <AppButton size="sm" variant="primary" onPress={query}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="设备 SN">
            <AppInput
              value={sn}
              onChangeText={setSn}
              placeholder="请输入逆变器 SN"
              allowClear
            />
          </FilterRow>

          <FilterRow label="日期">
            <YStack width="100%" gap={4}>
              <DateField value={date} onChange={setDate} placeholder="请选择日期" />
              {dateError ? (
                <Text fontSize={12} color="$red9">
                  {dateError}
                </Text>
              ) : null}
            </YStack>
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <CardBox p={16} gap={4}>
        <TableTabs
          tabs={TABS.map((item) => ({ label: item.label, value: item.value }))}
          value={tab}
          onChange={(next) => setTab(next as TabKey)}
        />

        <YStack width="100%" pt={12}>
          {loading ? (
            <YStack width="100%" items="center" py={60}>
              <Spinner size="large" color="$gray9" />
            </YStack>
          ) : view.categories.length > 0 ? (
            <SimpleAreaChart
              categories={view.categories}
              height={CHART_HEIGHT}
              series={view.series}
            />
          ) : (
            <EmptyState text="暂无数据" />
          )}
        </YStack>
      </CardBox>
    </PageShell>
  )
}
