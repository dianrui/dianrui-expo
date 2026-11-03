import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Share } from 'react-native'
import { Spinner, Text, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { CardsSkeleton } from '@/components/kit/Skeleton'
import { TablePager } from '@/components/TablePager'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect } from '@/components/form/Select'
import { ChartCard } from '@/components/kit/ChartCard'
import { DateField, type DateFieldMode } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import {
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
  TableCard,
} from '@/components/kit/TableShell'
import { TableTabs } from '@/components/kit/TableTabs'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { getStationPage } from '@/lib/api/station'
import {
  getAreaPage,
  getInverterChart,
  type InverterChart,
  type StationAnalysisRow,
} from '@/lib/api/station-analysis'
import { success } from '@/theme/colors'

/**
 * 电站分析 —— 对照 aofeine-yz `views/oam/analysis/powerstation/index.vue`：
 * Page(电站分析)
 * ├─ 筛选卡：电站（下拉）+ 单位（日/月/年）+ 日期 → 重置 · 查询
 * └─ 表格卡：Tabs(电站整体发电分析 / 逆变器发电分析)
 *    ├─ 页签 station：工具栏（导出 / 刷新）→ 表格 → 分页
 *    └─ 页签 inverter：理论功率 / 实际功率曲线
 * 参考页没有指标卡、列设置、密度切换，因此这里也不加。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

const UNITS = [
  { label: '日', value: 'day' },
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
] as const

type Unit = (typeof UNITS)[number]['value']

const TABS = [
  { label: '电站整体发电分析', value: 'station' },
  { label: '逆变器发电分析', value: 'inverter' },
] as const

type Tab = (typeof TABS)[number]['value']

/** 参考页的单位切换 driver：日期选择器类型跟着单位变化 */
const DATE_MODES: Record<Unit, DateFieldMode> = {
  day: 'date',
  month: 'month',
  // kit 的 DateField 只有 date / month / datetime，年复用月选择器，传参时截取 YYYY
  year: 'month',
}

const DATE_PLACEHOLDERS: Record<Unit, string> = {
  day: '请选择日期',
  month: '请选择月份',
  year: '请选择年份',
}

const DATE_HINTS: Record<Unit, string> = {
  day: '日期格式应为 YYYY-MM-DD',
  month: '日期格式应为 YYYY-MM',
  year: '日期格式应为 YYYY',
}

/** 已生效的筛选条件（分页时沿用，避免读取尚未提交的控件值） */
type Filters = {
  month?: string
  siteName?: string
}

type Notice = { text: string; tone: 'success' | 'warning' }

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

/** 原站日期选择器：按年取 YYYY，按月 / 按日取 YYYY-MM。 */
function monthParam(unit: Unit, date: string) {
  const text = date.trim()
  if (!text) return undefined
  return unit === 'year' ? text.slice(0, 4) : text.slice(0, 7)
}

/** 日期格式校验（DateField 已约束格式，这里保留原页的兜底校验） */
function dateValid(unit: Unit, date: string) {
  const text = date.trim()
  if (!text) return true
  if (unit === 'day') return /^\d{4}-\d{2}-\d{2}$/.test(text)
  return /^\d{4}-\d{2}$/.test(text)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '加载失败，请稍后重试'
}

function csvCell(value: unknown) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`
}

/** 参考页 exportCsv：五列，表头带单位 */
function buildCsv(rows: StationAnalysisRow[]) {
  const header = [
    '电站名称',
    '装机容量（kWp）',
    '统计日期',
    '发电量（kWh）',
    '有效利用小时数（h）',
  ]
  const body = rows.map((row) => [
    row.siteName ?? '',
    row.installcapacity ?? '',
    row.month ?? '',
    row.powerGeneration ?? '',
    row.fullLoadHour ?? '',
  ])
  return [header, ...body].map((cells) => cells.map(csvCell).join(',')).join('\r\n')
}

function downloadCsv(csv: string, date: string) {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `电站分析-${date}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function StationAnalysisPage() {
  const { brandColor } = useTemplateConfig()

  const [tab, setTab] = useState<Tab>('station')

  /* ---------------------------------- 筛选 ---------------------------------- */

  const [unit, setUnit] = useState<Unit>('day')
  const [stationName, setStationName] = useState('')
  const [dateText, setDateText] = useState('')
  const [applied, setApplied] = useState<Filters>({})

  const [stationOptions, setStationOptions] = useState<Array<{ label: string; value: string }>>(
    []
  )
  const [stationLoading, setStationLoading] = useState(true)
  const [stationError, setStationError] = useState<null | string>(null)

  /* ---------------------------------- 表格 ---------------------------------- */

  const [rows, setRows] = useState<StationAnalysisRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  /* ---------------------------------- 曲线 ---------------------------------- */

  const [chart, setChart] = useState<InverterChart | null>(null)
  const [chartLoading, setChartLoading] = useState(false)
  const [chartError, setChartError] = useState<null | string>(null)
  const chartRequested = useRef(false)

  const requestRef = useRef(0)

  const load = useCallback(async (nextPage: number, size: number, filters: Filters, options?: { append?: boolean }) => {
    const id = requestRef.current + 1
    requestRef.current = id
    setLoading(true)
    setError(null)
    try {
      const body = await getAreaPage({
        current: nextPage,
        month: filters.month,
        pageSize: size,
        siteName: filters.siteName,
      })
      if (requestRef.current !== id) return
      const pagedList = Array.isArray(body.data) ? body.data : []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(Number(body.total ?? 0))
      setPage(nextPage)
      setApplied(filters)
    } catch (err) {
      if (requestRef.current !== id) return
      setRows([])
      setTotal(0)
      setError(errorMessage(err))
    } finally {
      if (requestRef.current === id) setLoading(false)
    }
  }, [])

  /** 参考页 onMounted：先取电站下拉（getPowerstationList），默认选中第一个后查询 */
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setStationLoading(true)
      setStationError(null)
      let options: Array<{ label: string; value: string }> = []
      try {
        const body = await getStationPage({ current: 1, pageSize: 500 })
        options = (body.data ?? [])
          .map((station) => ({ label: String(station.name ?? ''), value: String(station.name ?? '') }))
          .filter((option) => option.value !== '')
      } catch (err) {
        if (!cancelled) setStationError(errorMessage(err))
      }
      if (cancelled) return
      setStationOptions(options)
      setStationLoading(false)
      const first = options[0]?.value ?? ''
      setStationName(first)
      void load(1, DEFAULT_PAGE_SIZE, { siteName: first || undefined })
    })()
    return () => {
      cancelled = true
    }
  }, [load])

  /** 参考页 watch(activeTab)：首次切到逆变器页签时自动取一次曲线 */
  const loadChart = useCallback(async () => {
    setChartLoading(true)
    setChartError(null)
    try {
      const data = await getInverterChart()
      setChart(data ?? null)
      chartRequested.current = true
    } catch (err) {
      setChart(null)
      setChartError(errorMessage(err))
      chartRequested.current = false
    } finally {
      setChartLoading(false)
    }
  }, [])

  useEffect(() => {
    if (tab !== 'inverter' || chartRequested.current) return
    void loadChart()
  }, [loadChart, tab])

  const filtersOf = useCallback(
    (nextUnit: Unit, nextDate: string, nextStation: string): Filters => ({
      month: monthParam(nextUnit, nextDate),
      siteName: nextStation.trim() ? nextStation.trim() : undefined,
    }),
    []
  )

  /* 参考页：电站 / 单位 / 日期变化都会立即重新查询 */
  const handleStationChange = (value: string) => {
    setStationName(value)
    setNotice(null)
    void load(1, pageSize, filtersOf(unit, dateText, value))
  }

  const handleUnitChange = (next: Unit) => {
    if (next === unit) return
    setUnit(next)
    // 原站切单位会清空日期并立即按电站重新查询。
    setDateText('')
    setNotice(null)
    void load(1, pageSize, filtersOf(next, '', stationName))
  }

  const handleDateChange = (next: string) => {
    setDateText(next)
    setNotice(null)
    void load(1, pageSize, filtersOf(unit, next, stationName))
  }

  const handleQuery = () => {
    if (!dateValid(unit, dateText)) {
      setNotice({ text: DATE_HINTS[unit], tone: 'warning' })
      return
    }
    setNotice(null)
    void load(1, pageSize, filtersOf(unit, dateText, stationName))
  }

  const handleReset = () => {
    setUnit('day')
    setStationName('')
    setDateText('')
    setNotice(null)
    void load(1, pageSize, {})
  }

  const handleRefresh = () => {
    void load(page, pageSize, applied)
  }

  const handleExport = async () => {
    if (rows.length === 0) {
      setNotice({ text: '暂无可导出的数据', tone: 'warning' })
      return
    }
    try {
      const csv = buildCsv(rows)
      if (Platform.OS === 'web') {
        downloadCsv(csv, TODAY)
      } else {
        const result = await Share.share({ message: csv, title: '电站分析' })
        if (result.action !== Share.sharedAction) {
          setNotice({ text: '已取消导出', tone: 'warning' })
          return
        }
      }
      setNotice({ text: `已导出 ${rows.length} 条数据`, tone: 'success' })
    } catch (err) {
      setNotice({ text: `导出失败：${errorMessage(err)}`, tone: 'warning' })
    }
  }

  const pages = Math.max(1, Math.ceil(total / pageSize))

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
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'installcapacity',
      title: '装机容量（kWp）',
      width: 180,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatNumber(row.installcapacity)}
        </Text>
      ),
    },
    {
      key: 'month',
      title: '统计日期',
      width: 180,
      render: (row) => (
        <Text fontSize={14} color="$gray11">
          {display(row.month)}
        </Text>
      ),
    },
    {
      key: 'powerGeneration',
      title: '发电量（kWh）',
      width: 180,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatNumber(row.powerGeneration)}
        </Text>
      ),
    },
    {
      key: 'fullLoadHour',
      title: '有效利用小时数（h）',
      width: 200,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$green10">
          {formatNumber(row.fullLoadHour)}
        </Text>
      ),
    },
  ]

  return (
    <PageShell title="电站分析">
      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}
      {chartError ? <Alert variant="error" title="曲线加载失败" message={chartError} /> : null}
      {stationError ? (
        <Alert variant="warning" title="电站列表加载失败" message={stationError} />
      ) : null}
      {notice ? (
        <Alert
          variant={notice.tone === 'success' ? 'success' : 'warning'}
          title="提示"
          message={notice.text}
        />
      ) : null}

      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleQuery}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="电站">
            <AppSelect
              options={stationOptions}
              value={stationName}
              onChange={handleStationChange}
              placeholder="请选择"
              allowClear
              disabled={stationLoading}
            />
          </FilterRow>

          <FilterRow label="单位">
            <RadioGroupField
              options={UNITS.map((item) => ({ label: item.label, value: item.value }))}
              value={unit}
              onChange={(next) => handleUnitChange(next as Unit)}
              orientation="horizontal"
            />
          </FilterRow>

          <FilterRow label="日期">
            <DateField
              value={dateText}
              onChange={handleDateChange}
              mode={DATE_MODES[unit]}
              placeholder={DATE_PLACEHOLDERS[unit]}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        tabs={
          <TableTabs
            tabs={TABS.map((item) => ({ label: item.label, value: item.value }))}
            value={tab}
            onChange={(next) => setTab(next as Tab)}
          />
        }
        toolbar={
          tab === 'station' ? (
            <TableToolbar
              size="middle"
              onExport={() => void handleExport()}
              onRefresh={handleRefresh}
              showColumnSetting={false}
              showDensity={false}
            />
          ) : undefined
        }
      >
        {tab === 'station' ? (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              loading={loading}
              size="middle"
              emptyText="暂无数据"
              rowKey={(row, index) => `${row.month ?? ''}-${row.siteName ?? ''}-${index}`}
            />

            <TablePager
              page={page}
              pageSize={pageSize}
              pages={pages}
              total={total}
              loading={loading}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, applied, { append: true })}
          onPageChange={(next) => void load(next, pageSize, applied)}
              onPageSizeChange={(size) => {
                setPageSize(size)
                void load(1, size, applied)
              }}
            />
          </>
        ) : (
          <ChartCard title="逆变器发电曲线">
            {chartLoading ? (
              <CardsSkeleton rows={2} />
            ) : chartPoints.length ? (
              <SimpleAreaChart
                categories={chartPoints.map((point) => point.label)}
                height={380}
                series={[
                  {
                    color: brandColor,
                    data: chartPoints.map((point) => point.theoretical),
                    name: '理论功率(kW)',
                  },
                  {
                    color: success[500],
                    data: chartPoints.map((point) => point.actual),
                    name: '实际功率(kW)',
                  },
                ]}
              />
            ) : (
              <EmptyState text="暂无数据" />
            )}
          </ChartCard>
        )}
      </TableCard>
    </PageShell>
  )
}
