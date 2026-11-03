import { useCallback, useEffect, useMemo, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { StationSelectField, type StationChoice } from '@/components/StationSelectModal'
import { TablePager } from '@/components/TablePager'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { RadioGroupField } from '@/components/form/Radio'
import { DateField, type DateFieldMode } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal } from '@/components/kit/Modal'
import {
  CardBox,
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
  TableCard,
} from '@/components/kit/TableShell'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { getStationGeneration, statisticErrorMessage, type GenerationGranularity } from '@/lib/api/power-generation'
import { getAllSites } from '@/lib/api/sites'
import { brandPresets, gray, success, warning } from '@/theme/colors'

/**
 * 营账 · 发电量统计 —— 对照 aofeine-yz
 * `src/views/power-station/stat/power-generation.vue`（+ `power-table.vue`）：
 *
 * Page(发电量统计)
 * ├─ FilterCard：电站（单选，可清空）/ 单位（日 · 月 · 年）/ 日期区间
 * │   + 重置(default) · 查询(primary)
 * ├─ TableCard：工具条（全屏）→ 表格（电站名称 / 日期 / 各时段电量 /
 * │   总发电量(kWh)）→ 分页（每页 10，无每页条数切换）
 * ├─ 图表卡：所选电站各时段发电量折线（无数据时「暂无数据」）
 * └─ 弹窗「发电量明细」：同一张表的全量数据（参考页 Modal，无 footer）
 *
 * 数据逻辑与原站「发电量统计」同一接口：`getPowerGeneration` 按
 * 电站 uuid（`powerstationuuidlist`）+ 单位 + 日期区间查询，日 / 月 / 年
 * 三种单位都由 `dphVo` 的分时段电量与 `dph` 合计拼出表格行。
 * 原先用的 `getPowerGenerationHistory` 后端只支持月 / 年，日视图一律空表
 * （`data:null`），已改成统一走 `getStationGeneration`。
 */

type Unit = GenerationGranularity

/** 表格一行 = 所选电站在一个统计周期内的分时段发电量 */
type GenerationRow = {
  /** 后端返回的时段数（决定表格显示几列） */
  bucketCount: number
  id: string
  /** 统计周期：YYYY-MM-DD / YYYY-MM / YYYY（参考页 row.period） */
  period: string
  station: string
  total: number
  /** 各时段发电量，下标与 labels 对齐 */
  values: number[]
}

type Notice = { text: string; tone: 'error' | 'success' }

type DateRange = { end: string; start: string }

const UNIT_OPTIONS: { label: string; value: Unit }[] = [
  { label: '日', value: 'day' },
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
]

const PAGE_SIZE = 10

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function toDateText(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 某年某月（month 从 1 开始）的最后一天 */
function lastDayOfMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

/**
 * 日期框 → 接口需要的 `startTime` / `endTime`（后端只接受完整日期）。
 *
 * 日视图取选中的那一天；月 / 年视图把选中的月份（kit `DateField` 的 month
 * 模式给的是 yyyy-MM）展开成整月 / 整年，否则后端会报
 * “No format fit for date String [2026-11]”。
 */
function rangeOf(unit: Unit, start: string, end: string): [string, string] {
  const now = new Date()
  const fallback = toDateText(now)
  if (unit === 'day') {
    const from = start.trim() || end.trim() || fallback
    const to = end.trim() || from
    return from > to ? [to, from] : [from, to]
  }

  const anchor = start.trim() || end.trim() || fallback
  const [rawYear, rawMonth] = anchor.split('-').map(Number)
  const year =
    Number.isFinite(rawYear) && rawYear >= 2000 && rawYear <= 2100
      ? rawYear
      : now.getFullYear()
  const month =
    Number.isFinite(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : 1

  if (unit === 'month') {
    return [
      `${year}-${pad(month)}-01`,
      `${year}-${pad(month)}-${pad(lastDayOfMonth(year, month))}`,
    ]
  }
  return [`${year}-01-01`, `${year}-12-31`]
}

/** 无数据时的中文提示：能拿到后端说明就透出来，否则给常见原因 */
function emptyHint(message: string, startTime: string, endTime: string) {
  const usable = message !== '' && !/^(ok|success|操作成功|成功)$/i.test(message)
  const period = startTime === endTime ? startTime : `${startTime} ~ ${endTime}`
  return usable
    ? `所选电站在 ${period} 暂无发电量数据（后端说明：${message}）`
    : `所选电站在 ${period} 暂无发电量数据（常见于电站无逆变器、未并网，或所选日期尚未发电）`
}

/** 参考页 `categoryLabels`：月视图 31 日、年视图 12 月、日视图 24 时 */
function categoryLabels(unit: Unit) {
  if (unit === 'month') {
    return Array.from({ length: 31 }, (_, index) => `${index + 1}日`)
  }
  if (unit === 'year') {
    return Array.from({ length: 12 }, (_, index) => `${index + 1}月`)
  }
  return Array.from({ length: 24 }, (_, index) => `${index}时`)
}

/** 日视图跨多天时，每个周期一条曲线，配色取主题色板（首条用品牌色） */
const SERIES_PALETTE = [
  brandPresets.blue,
  brandPresets.amber,
  brandPresets.rose,
  brandPresets.indigo,
  warning[500],
  gray[500],
  success[600],
  brandPresets.teal,
]

function toKwh(value: number) {
  return Number(value.toFixed(1))
}

function formatKwh(value: number) {
  return String(toKwh(value))
}

/** 参考页 `customCell`：数值为 0 的单元格显示浅灰 */
function ValueCell({ value }: { value: number }) {
  return (
    <Text fontSize={13} color={(value === 0 ? '$gray6' : '$color') as never}>
      {String(value)}
    </Text>
  )
}

function StationPowerGenerationView() {
  const { brandColor } = useTemplateConfig()

  const [station, setStation] = useState<null | StationChoice>(null)
  const [appliedStation, setAppliedStation] = useState<null | StationChoice>(null)
  /** 全部候选电站（与原站同一数据源，顺序一致；弹窗搜索 / 翻页都在本地） */
  const [sites, setSites] = useState<StationChoice[]>([])
  const [sitesLoading, setSitesLoading] = useState(false)
  const [sitesError, setSitesError] = useState<null | string>(null)

  const [unit, setUnit] = useState<Unit>('month')
  const [appliedUnit, setAppliedUnit] = useState<Unit>('month')

  const [range, setRange] = useState<DateRange>({ end: '', start: '' })

  const [loading, setLoading] = useState(true)
  /** 一行 = 一个统计周期（日视图选多天会有多行） */
  const [rows, setRows] = useState<GenerationRow[]>([])
  const [error, setError] = useState<null | string>(null)
  /** 空结果的原因说明（后端 msg / 常见原因），黄字显示在表格上方 */
  const [emptyMessage, setEmptyMessage] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)

  const hasData = rows.length > 0
  /**
   * 时段列：按后端实际返回的时段数收窄（2 月只有 28/29 天），
   * 没数据时退回该单位的完整长度，表头不至于只剩两列。
   */
  const columnCount = Math.max(0, ...rows.map((item) => item.bucketCount))
  const labels =
    columnCount > 0 ? categoryLabels(appliedUnit).slice(0, columnCount) : categoryLabels(appliedUnit)

  /** 日期框模式：日 / 月视图分别用 date / month；年视图用 month 选月后取年 */
  const dateMode: DateFieldMode = unit === 'day' ? 'date' : 'month'

  /** 按已应用的电站 / 单位 / 日期查询一次；返回行数（null = 失败） */
  const fetchGeneration = useCallback(
    async (input: { range: DateRange; station: StationChoice; unit: Unit }) => {
      if (!input.station.uuid) {
        setRows([])
        setEmptyMessage('')
        return null
      }
      setLoading(true)
      setError(null)
      try {
        const [startTime, endTime] = rangeOf(input.unit, input.range.start, input.range.end)
        const result = await getStationGeneration({
          endTime,
          granularity: input.unit,
          startTime,
          uuid: input.station.uuid,
        })
        if (result.periods.length === 0) {
          setRows([])
          setEmptyMessage(emptyHint(result.message, startTime, endTime))
          return 0
        }
        setEmptyMessage('')
        setRows(
          result.periods.map((item, index) => ({
            bucketCount: item.bucketCount,
            id: `${item.period || index}-${index}`,
            period: item.period,
            station: item.station || input.station.name,
            total: item.total,
            values: item.values,
          }))
        )
        return result.periods.length
      } catch (err) {
        setRows([])
        setEmptyMessage('')
        setError(statisticErrorMessage(err))
        return null
      } finally {
        setLoading(false)
      }
    },
    []
  )

  /** 参考页 `loadStations`：取全部电站（与原站同一数据源），默认选中第一个 */
  const loadFirstStation = useCallback(async (): Promise<null | StationChoice> => {
    setError(null)
    setSitesLoading(true)
    setSitesError(null)
    try {
      const list = await getAllSites()
      setSites(list)
      const first = list[0] ?? null
      setStation(first)
      setAppliedStation(first)
      if (!first) {
        setNotice({
          text: '当前账号没有可用电站，发电量统计需要先有电站权限',
          tone: 'error',
        })
      }
      return first
    } catch (err) {
      setSites([])
      setStation(null)
      setAppliedStation(null)
      setSitesError(`电站列表加载失败：${err instanceof Error ? err.message : ''}`)
      setError(statisticErrorMessage(err, '电站列表加载失败，请刷新页面重试'))
      return null
    } finally {
      setSitesLoading(false)
    }
  }, [])

  // 参考页 onMounted：先取电站，再用第一个电站查询一次
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const first = await loadFirstStation()
      if (cancelled) return
      if (!first) {
        setLoading(false)
        return
      }
      await fetchGeneration({ range: { end: '', start: '' }, station: first, unit: 'month' })
    })()
    return () => {
      cancelled = true
    }
  }, [fetchGeneration, loadFirstStation])

  /** 参考页 watch(unit)：单位切换立即生效，日期区间属于上一个粒度，一并清空 */
  const handleUnitChange = (nextUnit: Unit) => {
    if (nextUnit === unit) return
    setUnit(nextUnit)
    setAppliedUnit(nextUnit)
    setRange({ end: '', start: '' })
    setCurrentPage(1)
    setNotice(null)
    if (appliedStation) {
      void fetchGeneration({
        range: { end: '', start: '' },
        station: appliedStation,
        unit: nextUnit,
      })
    }
  }

  const handleQuery = async () => {
    if (!station) {
      setNotice({ text: '请选择电站', tone: 'error' })
      setRows([])
      setEmptyMessage('')
      return
    }
    const nextUnit = unit
    setAppliedStation(station)
    setAppliedUnit(nextUnit)
    setCurrentPage(1)
    setNotice(null)
    const count = await fetchGeneration({
      range,
      station,
      unit: nextUnit,
    })
    if (count === null) return
    // 空结果的原因由 emptyMessage 说明，这里只在有数据时给成功反馈
    if (count > 0) setNotice({ text: `查询完成，共 ${count} 条`, tone: 'success' })
  }

  const handleReset = async () => {
    const first = await loadFirstStation()
    setUnit('month')
    setAppliedUnit('month')
    setRange({ end: '', start: '' })
    setCurrentPage(1)
    setNotice(null)
    if (!first) return
    await fetchGeneration({
      range: { end: '', start: '' },
      station: first,
      unit: 'month',
    })
    setNotice({ text: '已重置查询条件', tone: 'success' })
  }

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pagedRows = useMemo(
    () => rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [currentPage, rows]
  )

  /** 参考页 columns：电站名称 / 日期 / 各时段列 / 总发电量(固定右) */
  const columns = useMemo<DataTableColumn<GenerationRow>[]>(() => {
    const valueColumns: DataTableColumn<GenerationRow>[] = labels.map(
      (label, index) => ({
        align: 'center',
        key: `value-${index}`,
        title: label,
        width: 80,
        render: (item) => <ValueCell value={Number(item.values[index] ?? 0)} />,
      })
    )
    return [
      {
        key: 'station',
        title: '电站名称',
        width: 200,
        render: (item) => (
          <Text fontSize={13} color="$color" numberOfLines={1}>
            {item.station || '-'}
          </Text>
        ),
      },
      {
        key: 'period',
        title: '日期',
        width: 100,
        render: (item) => (
          <Text fontSize={13} color="$color" numberOfLines={1}>
            {item.period || '-'}
          </Text>
        ),
      },
      ...valueColumns,
      {
        align: 'right',
        fixed: 'right',
        key: 'total',
        title: '总发电量(kWh)',
        width: 120,
        render: (item) => (
          <Text fontSize={13} color="$color" numberOfLines={1}>
            {formatKwh(item.total)}
          </Text>
        ),
      },
    ]
  }, [labels])

  const chartSeries = useMemo(
    () =>
      rows.map((item, index) => ({
        color: index === 0 ? brandColor : (SERIES_PALETTE[index % SERIES_PALETTE.length] ?? brandColor),
        data: item.values,
        // 单个周期时图例直接给合计（与原页一致），跨周期时按「周期」区分
        name:
          rows.length === 1
            ? `总发电量: ${formatKwh(item.total)}`
            : `${item.station || '未命名电站'}·${item.period}：${formatKwh(item.total)} kWh`,
      })),
    [brandColor, rows]
  )

  return (
    <PageShell title="发电量统计">
      {error ? (
        <Alert variant="error" title="发电量统计加载失败" message={error} />
      ) : null}

      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={() => void handleReset()}>
              重置
            </AppButton>
            <AppButton
              variant="primary"
              loading={loading}
              onPress={() => void handleQuery()}
            >
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="电站" span={2}>
            <StationSelectField
              value={station}
              ariaLabel="选择电站"
              loading={sitesLoading}
              listError={sitesError}
              placeholder="请选择电站"
              stations={sites}
              onChange={setStation}
            />
          </FilterRow>

          <FilterRow label="单位">
            <RadioGroupField
              orientation="horizontal"
              value={unit}
              onChange={(value) => handleUnitChange(value as Unit)}
              options={UNIT_OPTIONS}
            />
          </FilterRow>

          <FilterRow label="日期" span={2}>
            <XStack width="100%" minW={0} items="center" gap={8}>
              <YStack flex={1} minW={0}>
                <DateField
                  mode={dateMode}
                  value={range.start}
                  onChange={(value) =>
                    setRange((prev) => ({ ...prev, start: value }))
                  }
                  placeholder="请选择"
                />
              </YStack>
              <Text fontSize={12} color="$gray10">
                ~
              </Text>
              <YStack flex={1} minW={0}>
                <DateField
                  mode={dateMode}
                  value={range.end}
                  onChange={(value) =>
                    setRange((prev) => ({ ...prev, end: value }))
                  }
                  placeholder="请选择"
                />
              </YStack>
            </XStack>
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <XStack width="100%" justify="flex-end">
            <AppButton
              size="sm"
              variant="text"
              onPress={() => setExpanded(true)}
            >
              全屏
            </AppButton>
          </XStack>
        }
      >
        {notice ? (
          <Text
            fontSize={12}
            color={(notice.tone === 'success' ? '$green10' : '$red10') as never}
            mb={8}
          >
            {notice.text}
          </Text>
        ) : null}

        {emptyMessage ? (
          <Text fontSize={12} color="$yellow10" mb={8}>
            {emptyMessage}
          </Text>
        ) : null}

        <DataTable
          columns={columns}
          rows={pagedRows}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(item) => item.id}
        />

        <TablePager
          page={currentPage}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={rows.length}
          loading={loading}
          showSizeChanger={false}
          onPageChange={setCurrentPage}
        />
      </TableCard>

      {/* 参考页图表卡：所选电站各时段发电量折线，无数据时盖「暂无数据」 */}
      <CardBox p={16} gap={12}>
        {hasData ? (
          <SimpleAreaChart categories={labels} height={430} series={chartSeries} />
        ) : (
          <EmptyState text="暂无数据" />
        )}
      </CardBox>

      {/* 参考页「全屏」弹窗：「发电量明细」全量表格，无 footer */}
      <AppModal
        open={expanded}
        onClose={() => setExpanded(false)}
        title="发电量明细"
        width={1200}
      >
        <DataTable
          columns={columns}
          rows={rows}
          emptyText="暂无数据"
          rowKey={(item) => item.id}
        />
      </AppModal>
    </PageShell>
  )
}

export default function ChargingPowerGenerationPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 发电量统计">
      <StationPowerGenerationView />
    </PlatformGate>
  )
}
