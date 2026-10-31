import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  getAreaPage,
  getInverterChart,
  type InverterChart,
  type StationAnalysisRow,
} from '@/lib/api/station-analysis'
import { success } from '@/theme/colors'

const PAGE_SIZE = 10

const UNITS = [
  { label: '日', placeholder: 'YYYY-MM-DD', value: 'day' },
  { label: '月', placeholder: 'YYYY-MM', value: 'month' },
  { label: '年', placeholder: 'YYYY', value: 'year' },
] as const

type Unit = (typeof UNITS)[number]['value']

const DATE_PATTERNS: Record<Unit, RegExp> = {
  day: /^\d{4}-\d{2}-\d{2}$/,
  month: /^\d{4}-\d{2}$/,
  year: /^\d{4}$/,
}

const DATE_HINTS: Record<Unit, string> = {
  day: '日期格式应为 YYYY-MM-DD',
  month: '日期格式应为 YYYY-MM',
  year: '日期格式应为 YYYY',
}

const TABS = [
  { label: '电站整体发电分析', value: 'station' },
  { label: '逆变器发电分析', value: 'inverter' },
] as const

type Tab = (typeof TABS)[number]['value']

/** 已生效的筛选条件（分页时沿用，避免翻页读取输入框里未提交的值） */
type Filters = {
  month?: string
  siteName?: string
}

function formatDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const TODAY = formatDate(new Date())

function toNumber(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatNumber(value: unknown, digits = 2) {
  return toNumber(value).toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  return String(value)
}

/** 原站日期选择器只取到月：按年取 YYYY，按月 / 按日取 YYYY-MM。 */
function monthParam(unit: Unit, date: string) {
  const text = date.trim()
  if (!text) return undefined
  return unit === 'year' ? text.slice(0, 4) : text.slice(0, 7)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '加载失败，请稍后重试'
}

export default function StationAnalysisPage() {
  const { brandColor } = useTemplateConfig()

  const [tab, setTab] = useState<Tab>('station')

  const [unit, setUnit] = useState<Unit>('day')
  const [siteName, setSiteName] = useState('')
  const [dateText, setDateText] = useState('')
  const [applied, setApplied] = useState<Filters>({})
  const [rows, setRows] = useState<StationAnalysisRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const [sn, setSn] = useState('')
  const [chartDate, setChartDate] = useState(TODAY)
  const [chart, setChart] = useState<InverterChart | null>(null)
  const [chartLoading, setChartLoading] = useState(false)
  const [chartError, setChartError] = useState<null | string>(null)
  const chartRequested = useRef(false)

  const load = useCallback(async (nextPage: number, filters: Filters) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getAreaPage({
        current: nextPage,
        month: filters.month,
        pageSize: PAGE_SIZE,
        siteName: filters.siteName,
      })
      setRows(body.data ?? [])
      setTotal(body.total ?? 0)
      setPage(nextPage)
    } catch (err) {
      setRows([])
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, {})
  }, [load])

  const loadChart = useCallback(async (nextSn: string, nextDate: string) => {
    setChartLoading(true)
    setChartError(null)
    try {
      const data = await getInverterChart({
        sn: nextSn.trim(),
        time: nextDate.trim() || TODAY,
      })
      setChart(data ?? null)
    } catch (err) {
      setChart(null)
      setChartError(errorMessage(err))
    } finally {
      setChartLoading(false)
    }
  }, [])

  // 原站切换到「逆变器发电分析」时自动加载一次曲线（SN 为空时后端返回空曲线）。
  useEffect(() => {
    if (tab !== 'inverter' || chartRequested.current) return
    chartRequested.current = true
    void loadChart(sn, chartDate)
  }, [chartDate, loadChart, sn, tab])

  const query = () => {
    const text = dateText.trim()
    if (text && !DATE_PATTERNS[unit].test(text)) {
      setError(DATE_HINTS[unit])
      return
    }
    const filters: Filters = {
      month: monthParam(unit, text),
      siteName: siteName.trim() || undefined,
    }
    setApplied(filters)
    void load(1, filters)
  }

  const reset = () => {
    setUnit('day')
    setSiteName('')
    setDateText('')
    setApplied({})
    void load(1, {})
  }

  const changeUnit = (next: Unit) => {
    if (next === unit) return
    setUnit(next)
    setDateText('')
    // 原站切单位会清空日期并立即按电站重新查询。
    const filters: Filters = { siteName: applied.siteName }
    setApplied(filters)
    void load(1, filters)
  }

  const queryChart = () => {
    if (!DATE_PATTERNS.day.test(chartDate.trim())) {
      setChartError('日期格式应为 YYYY-MM-DD')
      return
    }
    chartRequested.current = true
    void loadChart(sn, chartDate)
  }

  const resetChart = () => {
    setSn('')
    setChartDate(TODAY)
    chartRequested.current = true
    void loadChart('', TODAY)
  }

  const refresh = () => {
    if (tab === 'station') void load(page, applied)
    else void loadChart(sn, chartDate)
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const activeUnit = UNITS.find((item) => item.value === unit) ?? UNITS[0]

  const chartPoints = useMemo(() => {
    if (!chart) return []
    const time = chart.time ?? []
    const theoretical = chart.theoreticalPower ?? []
    const actual = chart.actualPower ?? []
    const length = Math.max(time.length, theoretical.length, actual.length)
    return Array.from({ length }, (_, index) => ({
      actual: toNumber(actual[index]),
      label: String(time[index] ?? index + 1),
      theoretical: toNumber(theoretical[index]),
    }))
  }, [chart])

  const columns: DataTableColumn<StationAnalysisRow>[] = [
    {
      key: 'siteName',
      title: '电站名称',
      width: 300,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'installcapacity',
      title: '装机容量（kWp）',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatNumber(row.installcapacity)}
        </Text>
      ),
    },
    {
      key: 'month',
      title: '统计日期',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.month)}
        </Text>
      ),
    },
    {
      key: 'powerGeneration',
      title: '发电量（kWh）',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatNumber(row.powerGeneration)}
        </Text>
      ),
    },
    {
      key: 'fullLoadHour',
      title: '有效利用小时数（h）',
      width: 200,
      render: (row) => (
        <Text fontSize={12} color="$green10" text="right">
          {formatNumber(row.fullLoadHour)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="电站分析"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            电站分析
          </Text>
          <Text fontSize={13} color="$gray10">
            {tab === 'station'
              ? `按电站查看装机容量、发电量与有效利用小时数 · 共 ${total} 条`
              : '按逆变器 SN 查看理论功率与实际功率曲线'}
          </Text>
        </YStack>
        <AppButton size="sm" variant="outline" disabled={loading || chartLoading} onPress={refresh}>
          刷新
        </AppButton>
      </XStack>

      <XStack gap={8} flexWrap="wrap">
        {TABS.map((item) => {
          const active = tab === item.value
          return (
            <AppButton
              key={item.value}
              size="sm"
              variant={active ? 'primary' : 'outline'}
              onPress={() => setTab(item.value)}
            >
              {item.label}
            </AppButton>
          )
        })}
      </XStack>

      {tab === 'station' ? (
        <>
          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={14}
            gap={10}
          >
            <XStack gap={10} flexWrap="wrap" items="flex-end">
              <YStack flex={1} minW={180}>
                <Text fontSize={12} color="$gray10" mb={4}>
                  电站名称
                </Text>
                <AppInput
                  value={siteName}
                  onChangeText={setSiteName}
                  placeholder="电站名称关键字"
                />
              </YStack>
              <YStack minW={150}>
                <Text fontSize={12} color="$gray10" mb={4}>
                  单位
                </Text>
                <XStack gap={6}>
                  {UNITS.map((item) => {
                    const active = unit === item.value
                    return (
                      <AppButton
                        key={item.value}
                        size="sm"
                        variant={active ? 'primary' : 'outline'}
                        onPress={() => changeUnit(item.value)}
                      >
                        {item.label}
                      </AppButton>
                    )
                  })}
                </XStack>
              </YStack>
              <YStack flex={1} minW={150}>
                <Text fontSize={12} color="$gray10" mb={4}>
                  日期
                </Text>
                <AppInput
                  value={dateText}
                  onChangeText={setDateText}
                  placeholder={activeUnit.placeholder}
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
              单位决定统计周期：按年取 YYYY，按月 / 按日取 YYYY-MM；日期留空表示不限周期。
            </Text>
          </YStack>

          {error ? (
            <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
              <Text fontSize={13} color="$red10">
                {error}
              </Text>
            </YStack>
          ) : null}

          {loading ? (
            <Text fontSize={13} color="$gray10">
              加载中…
            </Text>
          ) : rows.length === 0 ? (
            <YStack
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={28}
              items="center"
              gap={8}
            >
              <Text fontSize={15} fontWeight="600" color="$color">
                暂无电站发电分析数据
              </Text>
              <Text fontSize={13} color="$gray10" text="center" lineHeight={20}>
                统计接口未返回记录。可调整筛选条件后重试，或确认电站健康度统计任务已生成数据。
              </Text>
            </YStack>
          ) : (
            <YStack
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              overflow="hidden"
            >
              <DataTable columns={columns} rows={rows} />
            </YStack>
          )}

          <TablePager
            loading={loading}
            onNext={() => void load(page + 1, applied)}
            onPrev={() => void load(page - 1, applied)}
            page={page}
            pageSize={PAGE_SIZE}
            pages={pages}
            total={total}
          />
        </>
      ) : (
        <>
          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={14}
            gap={10}
          >
            <XStack gap={10} flexWrap="wrap" items="flex-end">
              <YStack flex={1} minW={180}>
                <Text fontSize={12} color="$gray10" mb={4}>
                  设备 SN
                </Text>
                <AppInput value={sn} onChangeText={setSn} placeholder="逆变器 SN" />
              </YStack>
              <YStack flex={1} minW={150}>
                <Text fontSize={12} color="$gray10" mb={4}>
                  日期
                </Text>
                <AppInput
                  value={chartDate}
                  onChangeText={setChartDate}
                  placeholder="YYYY-MM-DD"
                />
              </YStack>
              <AppButton size="sm" disabled={chartLoading} onPress={queryChart}>
                查询
              </AppButton>
              <AppButton
                size="sm"
                variant="outline"
                disabled={chartLoading}
                onPress={resetChart}
              >
                重置
              </AppButton>
            </XStack>
            <Text fontSize={12} color="$gray10">
              接口按设备 SN 与日期取曲线；SN 为空时后端只会返回空曲线。
            </Text>
          </YStack>

          {chartError ? (
            <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
              <Text fontSize={13} color="$red10">
                {chartError}
              </Text>
            </YStack>
          ) : null}

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={12}
          >
            <XStack justify="space-between" items="center" gap={8} flexWrap="wrap">
              <Text fontSize={15} fontWeight="600" color="$color">
                逆变器发电曲线
              </Text>
              <Text fontSize={12} color="$gray10">
                {chartPoints.length ? `共 ${chartPoints.length} 个点` : '理论功率 / 实际功率'}
              </Text>
            </XStack>
            {chartLoading ? (
              <Text fontSize={13} color="$gray10">
                加载中…
              </Text>
            ) : chartPoints.length ? (
              <SimpleAreaChart
                categories={chartPoints.map((point) => point.label)}
                height={320}
                series={[
                  {
                    color: brandColor,
                    data: chartPoints.map((point) => point.theoretical),
                    name: '理论功率 (kW)',
                  },
                  {
                    color: success[500],
                    data: chartPoints.map((point) => point.actual),
                    name: '实际功率 (kW)',
                  },
                ]}
              />
            ) : (
              <YStack items="center" gap={6} py={18}>
                <Text fontSize={14} color="$gray10">
                  暂无逆变器发电曲线
                </Text>
                <Text fontSize={12} color="$gray10" text="center" lineHeight={20}>
                  填写设备 SN 与日期后点击查询。
                </Text>
              </YStack>
            )}
          </YStack>
        </>
      )}
    </YStack>
  )
}
