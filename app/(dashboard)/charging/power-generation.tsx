import { useCallback, useEffect, useMemo, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect, type SelectOption } from '@/components/form/Select'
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
import {
  getPowerGenerationHistory,
  statisticErrorMessage,
  type GenerationGranularity,
} from '@/lib/api/power-generation'
import { getStationPage } from '@/lib/api/station'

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
 * 数据逻辑与参考页一一对应：`getPowerGenerationHistory` 按
 * 电站 uuid + 周期 + 单位查询，取 `itemList` 的 `powerGeneration` 作为
 * 各时段值，合计保留 1 位小数；单位切换立即清空日期区间并重查；
 * 查询 / 重置给出「查询完成」「已重置查询条件」反馈。
 */

type Unit = GenerationGranularity

/** 表格一行 = 所选电站在一个统计周期内的分时段发电量 */
type GenerationRow = {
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
/** 参考页电站下拉一次取 1000 条（`powerStationPage` pageSize=1000） */
const STATION_PAGE_SIZE = 1000

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function toDateText(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 参考页 `dayjs()` 兜底：未选日期时按单位取「现在」 */
function currentPeriod(unit: Unit) {
  const now = new Date()
  if (unit === 'year') return String(now.getFullYear())
  if (unit === 'month') return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  return toDateText(now)
}

/**
 * 参考页 `dateTimeOf`：把日期框取值格式化成接口需要的粒度。
 * kit `DateField` 只有 date / month 两种模式，年视图用 month 模式选月后取年份，
 * 语义与参考页 `picker="year"` 的 `format('YYYY')` 一致。
 */
function dateTimeOf(unit: Unit, start: string) {
  const raw = start.trim()
  if (!raw) return currentPeriod(unit)
  if (unit === 'year') return raw.slice(0, 4)
  return raw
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

/** 数值列标签：数量与接口返回的时段数对齐（参考页按 values 长度生成） */
function valueLabels(unit: Unit, values: number[]) {
  if (values.length === 0) return categoryLabels(unit)
  if (unit === 'year') return values.map((_, index) => `${index + 1}月`)
  if (unit === 'month') return values.map((_, index) => `${index + 1}日`)
  return values.map((_, index) => `${index}时`)
}

function toKwh(value: number) {
  return Number(value.toFixed(1))
}

function formatKwh(value: number) {
  return String(toKwh(value))
}

function sumKwh(values: number[]) {
  return toKwh(values.reduce((total, item) => total + item, 0))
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

  const [stationOptions, setStationOptions] = useState<SelectOption[]>([])
  const [station, setStation] = useState('')
  const [appliedStation, setAppliedStation] = useState('')

  const [unit, setUnit] = useState<Unit>('month')
  const [appliedUnit, setAppliedUnit] = useState<Unit>('month')

  const [range, setRange] = useState<DateRange>({ end: '', start: '' })

  const [loading, setLoading] = useState(true)
  const [row, setRow] = useState<GenerationRow | null>(null)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)

  const rows = row ? [row] : []
  const hasData = row !== null
  const labels = valueLabels(appliedUnit, row?.values ?? [])
  const totalText = formatKwh(row?.total ?? 0)

  /** 日期框模式：日 / 月视图分别用 date / month；年视图用 month 选月后取年 */
  const dateMode: DateFieldMode = unit === 'day' ? 'date' : 'month'

  const stationNameOf = useCallback(
    (uuid: string) =>
      stationOptions.find((option) => option.value === uuid)?.label ?? '',
    [stationOptions]
  )

  /** 参考页 `fetchGeneration`：按已应用的电站 / 单位 / 日期查询 */
  const fetchGeneration = useCallback(
    async (input: {
      rangeStart: string
      station: string
      stationName: string
      unit: Unit
    }) => {
      if (!input.station) {
        setRow(null)
        return null
      }
      setLoading(true)
      setError(null)
      try {
        const dateTime = dateTimeOf(input.unit, input.rangeStart)
        const data = await getPowerGenerationHistory({
          dateTime,
          granularity: input.unit,
          powerstationuuid: input.station,
        })
        const items = Array.isArray(data?.itemList) ? data.itemList : []
        if (items.length === 0) {
          setRow(null)
          return 0
        }
        const values = items.map((item) => {
          const value = Number(item?.powerGeneration ?? 0)
          return Number.isFinite(value) ? value : 0
        })
        setRow({
          id: '1',
          period: dateTime,
          station: input.stationName,
          total: sumKwh(values),
          values,
        })
        return 1
      } catch (err) {
        setRow(null)
        setError(statisticErrorMessage(err))
        return null
      } finally {
        setLoading(false)
      }
    },
    []
  )

  /** 参考页 `loadStations`：取全量电站，默认选中第一个 */
  const loadStations = useCallback(async () => {
    setError(null)
    try {
      const body = await getStationPage({
        current: 1,
        pageSize: STATION_PAGE_SIZE,
      })
      const list = (body.data ?? [])
        .map((item) => ({
          label: String(item.name ?? '').trim(),
          value: String(item.uuid ?? '').trim(),
        }))
        .filter((option) => option.label !== '' && option.value !== '')
      setStationOptions(list)
      const first = list[0]?.value ?? ''
      setStation(first)
      setAppliedStation(first)
      if (list.length === 0) {
        setNotice({
          text: '当前账号没有可用电站，发电量统计需要先有电站权限',
          tone: 'error',
        })
      }
      return list
    } catch (err) {
      setStationOptions([])
      setStation('')
      setAppliedStation('')
      setError(
        statisticErrorMessage(err, '电站列表加载失败，请刷新页面重试')
      )
      return []
    }
  }, [])

  // 参考页 onMounted：先取电站，再用第一个电站查询一次
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const list = await loadStations()
      if (cancelled) return
      const first = list[0]
      if (!first) {
        setLoading(false)
        return
      }
      await fetchGeneration({
        rangeStart: '',
        station: first.value,
        stationName: first.label,
        unit: 'month',
      })
    })()
    return () => {
      cancelled = true
    }
  }, [fetchGeneration, loadStations])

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
        rangeStart: '',
        station: appliedStation,
        stationName: stationNameOf(appliedStation),
        unit: nextUnit,
      })
    }
  }

  const handleQuery = async () => {
    if (!station) {
      setNotice({ text: '请选择电站', tone: 'error' })
      setRow(null)
      return
    }
    const nextUnit = unit
    setAppliedStation(station)
    setAppliedUnit(nextUnit)
    setCurrentPage(1)
    setNotice(null)
    const count = await fetchGeneration({
      rangeStart: range.start,
      station,
      stationName: stationNameOf(station),
      unit: nextUnit,
    })
    if (count === null) return
    setNotice({
      text: count > 0 ? `查询完成，共 ${count} 条` : '查询完成，暂无数据',
      tone: 'success',
    })
  }

  const handleReset = async () => {
    const first = stationOptions[0]
    setStation(first?.value ?? '')
    setAppliedStation(first?.value ?? '')
    setUnit('month')
    setAppliedUnit('month')
    setRange({ end: '', start: '' })
    setCurrentPage(1)
    setNotice(null)
    await fetchGeneration({
      rangeStart: '',
      station: first?.value ?? '',
      stationName: first?.label ?? '',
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
      row
        ? [
            {
              color: brandColor,
              data: row.values,
              name: `总发电量: ${totalText}`,
            },
          ]
        : [],
    [brandColor, row, totalText]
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
            <AppSelect
              options={stationOptions}
              value={station}
              onChange={setStation}
              placeholder="请选择电站"
              allowClear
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
