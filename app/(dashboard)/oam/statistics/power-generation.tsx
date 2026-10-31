import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform, Share, useWindowDimensions } from 'react-native'
import { Popover, ScrollView, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { RadioGroupField } from '@/components/form/Radio'
import { DateField, type DateFieldMode } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Tag } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  brand,
  brandPresets,
  error as errorColor,
  gray,
  success,
  warning,
} from '@/theme/colors'
import {
  getPowerGenerationEnvelope,
  statisticErrorMessage,
  type GenerationGranularity,
  type PowerGenerationGroup,
} from '@/lib/api/power-generation'
import { getStationPage } from '@/lib/api/station'

/**
 * 发电量统计 —— 对照 aofeine-yz `views/oam/statistical/power-generation/index.vue`：
 * 筛选卡（电站多选 / 单位日·月·年 / 日期区间 + 重置·查询）→ 表格卡（导出·刷新工具条、
 * 「共 N 条 · 合计 X kWh」概览、电站 × 周期矩阵表、分页）→ 卡内图表区（所选电站发电量）。
 *
 * 数据逻辑沿用原实现：`getPowerGenerationEnvelope` + 电站分页接口，日期仍做
 * YYYY-MM-DD / YYYY-MM / YYYY 校验，月/年区间在查询前展开成完整日期。
 */

type NoticeTone = 'success' | 'warning'

type Notice = { text: string; tone: NoticeTone }

type RangeResult = { error: string } | { range: [string, string] }

/** 电站下拉选项（电站分页接口，取 name / uuid） */
type StationOption = {
  name: string
  uuid: string
}

/** 表格一行 = 一个电站的一个统计周期（日 / 月 / 年） */
type GenerationRow = {
  /** 时段发电量，key 为后端 time（日：0-23 时，月：1-31 日，年：1-12 月） */
  cells: Record<string, number>
  /** 周期标签，用于展示与去重 */
  date: string
  /** DataTable 的行 key */
  id: string
  powerstationname: string
  totalGeneration: number
}

/** 一次最多统计的电站数：后端按电站逐个算，uuid 走查询串，过多会 414 */
const MAX_STATIONS = 10
const PAGE_SIZE = 10
/** 电站下拉一次最多渲染多少项，避免 500 个电站把面板撑爆 */
const STATION_LIMIT = 80

const UNITS: ReadonlyArray<{ label: string; value: GenerationGranularity }> = [
  { label: '日', value: 'day' },
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
]

const TOTAL_SERIES_NAME = '合计趋势'

/**
 * 曲线配色：首条用品牌色，其余取主题色板，避免在页面里写死 hex；
 * 红色留给「合计趋势」红线，所以电站序列里不放 error token。
 */
const SERIES_PALETTE = [
  brandPresets.blue,
  brandPresets.teal,
  success[500],
  warning[500],
  gray[500],
  brandPresets.indigo,
  brandPresets.rose,
  brandPresets.amber,
  success[600],
  brand[500],
]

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
 * 日期框取值：日视图 YYYY-MM-DD，月/年视图 YYYY-MM。
 * kit 的 DateField 只有 date / month 两种模式，年视图用 month 模式选月，
 * 查询时取所选月份所在年份（与原站 picker="year" 的语义一致）。
 */
function defaultDate(unit: GenerationGranularity) {
  const now = new Date()
  if (unit === 'day') return toDateText(now)
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
}

function dateMode(unit: GenerationGranularity): DateFieldMode {
  return unit === 'day' ? 'date' : 'month'
}

/** 年视图：从日期框的 YYYY-MM 里取年份 */
function toYearText(raw: string) {
  const matched = raw.match(/^(\d{4})/)
  return matched ? matched[1] : raw
}

function isDayText(text: string) {
  const matched = text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!matched) return false
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  return (
    year >= 2000 &&
    year <= 2100 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= lastDayOfMonth(year, month)
  )
}

function isMonthText(text: string) {
  const matched = text.match(/^(\d{4})-(\d{2})$/)
  if (!matched) return false
  const year = Number(matched[1])
  const month = Number(matched[2])
  return year >= 2000 && year <= 2100 && month >= 1 && month <= 12
}

function isYearText(text: string) {
  if (!/^\d{4}$/.test(text)) return false
  const year = Number(text)
  return year >= 2000 && year <= 2100
}

/** yyyy-MM -> [当月 1 日, 当月最后一天]；不传则取当月 */
function expandMonth(value?: string): [string, string] {
  const now = new Date()
  const fallback = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  const [year = now.getFullYear(), month = now.getMonth() + 1] = (value || fallback)
    .split('-')
    .map(Number)
  return [
    `${year}-${pad(month)}-01`,
    `${year}-${pad(month)}-${pad(lastDayOfMonth(year, month))}`,
  ]
}

/** yyyy -> [1 月 1 日, 12 月 31 日]；不传则取当年 */
function expandYear(value?: string): [string, string] {
  const year = Number(value || new Date().getFullYear())
  return [`${year}-01-01`, `${year}-12-31`]
}

/**
 * 把界面上的日期选择换算成后端需要的 yyyy-MM-dd 区间。
 * 后端只接受完整日期，月份/年份必须展开，否则会报
 * “No format fit for date String [2026-10]”。
 */
function resolveRange(input: {
  end: string
  start: string
  unit: GenerationGranularity
}): RangeResult {
  const startText = input.start.trim()
  const endText = input.end.trim()

  if (input.unit === 'day') {
    if (startText && !isDayText(startText)) {
      return { error: '日视图的开始日期格式应为 YYYY-MM-DD，例如 2026-10-31' }
    }
    if (endText && !isDayText(endText)) {
      return { error: '日视图的结束日期格式应为 YYYY-MM-DD，例如 2026-10-31' }
    }
    const from = startText || endText || toDateText(new Date())
    const to = endText || from
    if (from > to) return { error: '开始日期不能晚于结束日期' }
    return { range: [from, to] }
  }

  if (input.unit === 'month') {
    if (startText && !isMonthText(startText)) {
      return { error: '月视图的开始月份格式应为 YYYY-MM，例如 2026-10' }
    }
    if (endText && !isMonthText(endText)) {
      return { error: '月视图的结束月份格式应为 YYYY-MM，例如 2026-10' }
    }
    const from = expandMonth(startText || endText)
    const to = expandMonth(endText || startText)
    if (from[0] > to[1]) return { error: '开始月份不能晚于结束月份' }
    return { range: [from[0], to[1]] }
  }

  const startYear = toYearText(startText)
  const endYear = toYearText(endText)
  if (startYear && !isYearText(startYear)) {
    return { error: '年视图的开始年份应为 4 位数字，例如 2026' }
  }
  if (endYear && !isYearText(endYear)) {
    return { error: '年视图的结束年份应为 4 位数字，例如 2026' }
  }
  const from = expandYear(startYear || endYear)
  const to = expandYear(endYear || startYear)
  if (from[0] > to[1]) return { error: '开始年份不能晚于结束年份' }
  return { range: [from[0], to[1]] }
}

/** 后端月视图 date 为 yyyy-M，补齐成 yyyy-MM 展示 */
function formatPeriod(raw: string) {
  const matched = raw.match(/^(\d{4})-(\d{1,2})$/)
  return matched ? `${matched[1]}-${pad(Number(matched[2]))}` : raw
}

function formatNumber(value: number, digits = 2) {
  if (!Number.isFinite(value)) return '-'
  return value.toLocaleString('zh-CN', { maximumFractionDigits: digits })
}

function round2(value: number) {
  return Math.round(value * 100) / 100
}

function sortTimes(a: string, b: string) {
  const left = Number(a)
  const right = Number(b)
  if (Number.isFinite(left) && Number.isFinite(right)) return left - right
  return a.localeCompare(b, 'zh-CN')
}

/** 把后端 dphVo 分组整理成「一行 = 一个电站一个周期」的表格数据 */
function buildRows(groups: PowerGenerationGroup[]) {
  const keys = new Set<string>()
  const rows: GenerationRow[] = groups.map((group, index) => {
    const buckets = Array.isArray(group?.dphVo) ? group.dphVo : []
    const cells: Record<string, number> = {}
    for (const bucket of buckets) {
      const time = String(bucket?.time ?? '').trim()
      if (!time) continue
      const value = Number(bucket?.dph ?? 0)
      cells[time] = Number.isFinite(value) ? value : 0
      keys.add(time)
    }
    const station = String(buckets[0]?.powerstationname ?? '').trim()
    const period = formatPeriod(String(buckets[0]?.date ?? '').trim())
    const total = Number(group?.dph)
    return {
      cells,
      date: period,
      id: `${station || 'station'}-${period || 'period'}-${index}`,
      powerstationname: station,
      totalGeneration: Number.isFinite(total)
        ? total
        : Object.values(cells).reduce((sum, value) => sum + value, 0),
    }
  })
  return { bucketKeys: [...keys].sort(sortTimes), rows }
}

/** AntD `Select mode="multiple"` 的 Tamagui 版：Popover + Checkbox（kit 暂无多选组件） */
function StationMultiSelect({
  disabled,
  max,
  onChange,
  onLimit,
  options,
  values,
}: {
  disabled?: boolean
  max: number
  onChange: (values: string[]) => void
  /** 超过上限时的提示（与参考页 `message.warning` 一致） */
  onLimit?: () => void
  options: StationOption[]
  values: string[]
}) {
  const { width } = useWindowDimensions()
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')

  const filtered = useMemo(() => {
    const query = keyword.trim()
    if (!query) return options
    return options.filter((option) => option.name.includes(query))
  }, [keyword, options])

  const visible = filtered.slice(0, STATION_LIMIT)
  const selectedOptions = values
    .map((uuid) => options.find((option) => option.uuid === uuid))
    .filter((option): option is StationOption => Boolean(option))
  const tags = selectedOptions.slice(0, 2)
  const rest = selectedOptions.length - tags.length
  const panelWidth = Math.min(Math.max(width - 32, 240), 380)

  const toggle = (uuid: string) => {
    if (values.includes(uuid)) {
      onChange(values.filter((item) => item !== uuid))
      return
    }
    if (values.length >= max) {
      onLimit?.()
      return
    }
    onChange([...values, uuid])
  }

  return (
    <Popover open={open} onOpenChange={setOpen} placement="bottom-start">
      <Popover.Trigger
        width="100%"
        height={32}
        rounded={6}
        borderWidth={1}
        borderColor={(open ? '$borderColorHover' : '$borderColor') as never}
        bg="$backgroundStrong"
        pl={8}
        pr={8}
        flexDirection="row"
        items="center"
        justify="space-between"
        gap={6}
        cursor="pointer"
        disabled={disabled}
        opacity={disabled ? 0.55 : 1}
        hoverStyle={{ borderColor: '$borderColorHover' }}
        focusStyle={{ outlineWidth: 0 }}
        aria-label={values.length > 0 ? `已选择 ${values.length} 个电站` : '请选择电站'}
      >
        <XStack flex={1} minW={0} gap={4} items="center" overflow="hidden">
          {tags.length === 0 ? (
            <Text fontSize={14} color="$placeholderColor" numberOfLines={1}>
              请选择电站（最多 {max} 个）
            </Text>
          ) : (
            <>
              {tags.map((option) => (
                <XStack key={option.uuid} maxW={140} shrink={1} minW={0} overflow="hidden">
                  <Tag size="sm" variant="processing">
                    {option.name || option.uuid}
                  </Tag>
                </XStack>
              ))}
              {rest > 0 ? (
                <Text fontSize={12} color="$gray10">
                  +{rest}
                </Text>
              ) : null}
            </>
          )}
        </XStack>
        <Text fontSize={10} lineHeight={12} color="$gray10">
          ▾
        </Text>
      </Popover.Trigger>

      <Popover.Content
        width={panelWidth}
        p={10}
        rounded={8}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        elevation={8}
        enterStyle={{ opacity: 0, y: -4 }}
        exitStyle={{ opacity: 0, y: -4 }}
      >
        <YStack gap={8}>
          <AppInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索电站名称"
            allowClear
            disabled={disabled}
          />

          <ScrollView maxH={240} showsVerticalScrollIndicator>
            <YStack gap={2}>
              {visible.length === 0 ? (
                <Text fontSize={12} color="$gray10" px={6} py={10}>
                  {keyword.trim() ? '没有匹配的电站' : '当前账号没有可用电站'}
                </Text>
              ) : (
                visible.map((option) => {
                  const checked = values.includes(option.uuid)
                  return (
                    <XStack key={option.uuid} px={6} py={6} rounded={4} hoverStyle={{ bg: '$backgroundHover' }}>
                      <Checkbox
                        label={option.name || option.uuid}
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggle(option.uuid)}
                      />
                    </XStack>
                  )
                })
              )}
            </YStack>
          </ScrollView>

          <XStack
            items="center"
            justify="space-between"
            gap={8}
            borderTopWidth={1}
            borderColor="$borderColor"
            pt={8}
          >
            <Text fontSize={12} color="$gray10">
              已选 {values.length}/{max}
              {filtered.length > STATION_LIMIT
                ? ` · 匹配 ${filtered.length} 个，请搜索缩小范围`
                : ''}
            </Text>
            <AppButton size="xs" variant="link" disabled={values.length === 0} onPress={() => onChange([])}>
              清空
            </AppButton>
          </XStack>
        </YStack>
      </Popover.Content>
    </Popover>
  )
}

function StationCell({ text }: { text: string }) {
  return (
    <Text fontSize={14} color="$color" numberOfLines={2}>
      {text || '-'}
    </Text>
  )
}

function NumberCell({ value }: { value: number }) {
  return (
    <Text fontSize={14} color="$color" numberOfLines={1}>
      {formatNumber(value)}
    </Text>
  )
}

export default function PowerGenerationStatisticsPage() {
  const { width } = useWindowDimensions()
  const wide = width >= 900
  const { brandColor } = useTemplateConfig()

  const [unit, setUnit] = useState<GenerationGranularity>('day')
  const [startDate, setStartDate] = useState(() => defaultDate('day'))
  const [endDate, setEndDate] = useState(() => defaultDate('day'))

  const [stations, setStations] = useState<StationOption[]>([])
  const [stationsLoading, setStationsLoading] = useState(true)
  const [stationError, setStationError] = useState<null | string>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [rows, setRows] = useState<GenerationRow[]>([])
  const [bucketKeys, setBucketKeys] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [queryError, setQueryError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const unitLabel = unit === 'day' ? '时' : unit === 'month' ? '日' : '月'
  const mode = dateMode(unit)

  const loadStations = useCallback(async () => {
    setStationsLoading(true)
    setStationError(null)
    try {
      const body = await getStationPage({ current: 1, pageSize: 500 })
      const list = Array.isArray(body.data) ? body.data : []
      setStations(
        list
          .map((row) => ({
            name: String(row.name ?? '').trim(),
            uuid: String(row.uuid ?? '').trim(),
          }))
          .filter((option) => option.uuid !== '')
      )
      if (list.length === 0) {
        setNotice({
          text: '当前账号没有可用电站，发电量统计需要先有电站权限',
          tone: 'warning',
        })
      }
    } catch (err) {
      setStations([])
      setStationError(statisticErrorMessage(err, '电站列表加载失败，请刷新页面重试'))
    } finally {
      setStationsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStations()
  }, [loadStations])

  const runQuery = useCallback(
    async (
      ids: string[],
      nextUnit: GenerationGranularity,
      nextStart: string,
      nextEnd: string
    ): Promise<boolean> => {
      if (ids.length === 0) {
        setRows([])
        setBucketKeys([])
        setPage(1)
        setNotice({ text: '请选择电站', tone: 'warning' })
        return false
      }

      const resolved = resolveRange({ end: nextEnd, start: nextStart, unit: nextUnit })
      if ('error' in resolved) {
        setQueryError(resolved.error)
        return false
      }

      setLoading(true)
      setQueryError(null)
      setNotice(null)
      try {
        const envelope = await getPowerGenerationEnvelope({
          endTime: resolved.range[1],
          granularity: nextUnit,
          powerstationuuidlist: ids.join(','),
          startTime: resolved.range[0],
        })
        const groups = Array.isArray(envelope.data) ? envelope.data : []
        const built = buildRows(groups)
        setRows(built.rows)
        setBucketKeys(built.bucketKeys)
        setPage(1)

        if (built.rows.length === 0) {
          // 后端对「无逆变器」的电站只回 msg、不回数据，能把后端说明透出就透出
          const backendMessage =
            typeof envelope.msg === 'string' ? envelope.msg.trim() : ''
          const usable =
            backendMessage !== '' && !/^(ok|success|操作成功|成功)$/i.test(backendMessage)
          setNotice({
            text: usable
              ? `所选电站在该时段暂无发电量数据（后端说明：${backendMessage}）`
              : '所选电站在该时段暂无发电量数据（常见于电站无逆变器，或所选日期尚未发电）',
            tone: 'warning',
          })
        }
        return true
      } catch (err) {
        setRows([])
        setBucketKeys([])
        setPage(1)
        setQueryError(statisticErrorMessage(err))
        return false
      } finally {
        setLoading(false)
      }
    },
    []
  )

  const handleQuery = () => {
    void runQuery(selectedIds, unit, startDate, endDate)
  }

  const handleReset = () => {
    setSelectedIds([])
    setUnit('day')
    setStartDate(defaultDate('day'))
    setEndDate(defaultDate('day'))
    setRows([])
    setBucketKeys([])
    setPage(1)
    setQueryError(null)
    setNotice(null)
  }

  const handleUnitChange = (nextUnit: GenerationGranularity) => {
    if (nextUnit === unit) return
    setUnit(nextUnit)
    setStartDate(defaultDate(nextUnit))
    setEndDate(defaultDate(nextUnit))
    setRows([])
    setBucketKeys([])
    setPage(1)
    setQueryError(null)
    setNotice(null)
    // 切换单位后按新粒度自动重查（与参考页一致），日期框已回填本期
    if (selectedIds.length > 0) {
      void runQuery(selectedIds, nextUnit, defaultDate(nextUnit), defaultDate(nextUnit))
    }
  }

  const handleRefresh = () => {
    void runQuery(selectedIds, unit, startDate, endDate).then((ok) => {
      if (ok) setNotice({ text: '刷新成功', tone: 'success' })
    })
  }

  const handleExport = async () => {
    if (rows.length === 0) {
      setNotice({ text: '暂无可导出的数据', tone: 'warning' })
      return
    }
    const header = [
      '电站名称',
      '日期',
      ...bucketKeys.map((time) => `${time}${unitLabel}`),
      '总发电量(kWh)',
    ]
    const body = rows.map((row) => [
      row.powerstationname,
      row.date,
      ...bucketKeys.map((time) => row.cells[time] ?? 0),
      row.totalGeneration,
    ])
    const csv = [header, ...body]
      .map((cells) => cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n')
    try {
      if (Platform.OS === 'web') {
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `发电量统计-${toDateText(new Date())}.csv`
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      } else {
        const result = await Share.share({ message: csv, title: '发电量统计' })
        if (result.action !== Share.sharedAction) {
          setNotice({ text: '已取消导出', tone: 'warning' })
          return
        }
      }
      setNotice({ text: `已导出 ${rows.length} 条数据`, tone: 'success' })
    } catch (err) {
      setNotice({
        text: `导出失败：${err instanceof Error ? err.message : '未知错误'}`,
        tone: 'warning',
      })
    }
  }

  const totalGeneration = useMemo(
    () => rows.reduce((sum, row) => sum + row.totalGeneration, 0),
    [rows]
  )

  /** 查询结果概览：条数 + 合计，避免「全是 0」被误判成查询失败 */
  const summaryText = useMemo(() => {
    if (rows.length === 0) return ''
    return `共 ${rows.length} 条 · 合计 ${Number(totalGeneration.toFixed(2))} kWh`
  }, [rows.length, totalGeneration])

  /** 查询到了行但合计为 0：多为「查的是今天/凌晨还没发电」 */
  const allZero = rows.length > 0 && Math.abs(totalGeneration) < 1e-6

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pageRows = useMemo(
    () => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [page, rows]
  )

  /** 时刻列宽：年视图的月度电量位数多，列要更宽才不会折行 */
  const timeColumnWidth = unit === 'year' ? 96 : 70

  const columns = useMemo<DataTableColumn<GenerationRow>[]>(() => {
    const base: DataTableColumn<GenerationRow>[] = [
      {
        key: 'powerstationname',
        title: '电站名称',
        width: unit === 'year' ? 200 : 240,
        render: (row) => <StationCell text={row.powerstationname} />,
      },
      {
        key: 'date',
        title: '日期',
        width: 116,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {row.date || '-'}
          </Text>
        ),
      },
    ]

    const totalColumn: DataTableColumn<GenerationRow> = {
      align: 'right',
      key: 'totalGeneration',
      title: '总发电量(kWh)',
      width: 140,
      render: (row) => <NumberCell value={row.totalGeneration} />,
    }

    if (!wide) {
      // 窄屏 DataTable 会折叠成标签-值卡片，24 个小时列会把卡片撑爆，
      // 改为展示汇总 + 非零明细（表格契约 §4 允许的窄屏退化）
      const detailColumn: DataTableColumn<GenerationRow> = {
        key: 'detail',
        title: '分时明细',
        width: 240,
        render: (row) => {
          const parts = bucketKeys
            .filter((time) => Number(row.cells[time] ?? 0) !== 0)
            .slice(0, 8)
            .map((time) => `${time}${unitLabel} ${formatNumber(row.cells[time] ?? 0)}`)
          return (
            <Text fontSize={12} color="$gray11" numberOfLines={3}>
              {parts.length === 0 ? '全部时段为 0' : parts.join('；')}
            </Text>
          )
        },
      }
      return [...base, totalColumn, detailColumn]
    }

    const timeColumns: DataTableColumn<GenerationRow>[] = bucketKeys.map((time) => ({
      align: 'right',
      key: `t${time}`,
      title: `${time}${unitLabel}`,
      width: timeColumnWidth,
      render: (row) => <NumberCell value={Number(row.cells[time] ?? 0)} />,
    }))
    return [...base, ...timeColumns, totalColumn]
  }, [bucketKeys, timeColumnWidth, unit, unitLabel, wide])

  const chart = useMemo(() => {
    if (rows.length === 0 || bucketKeys.length === 0) {
      return { categories: [] as string[], series: [] as Array<{ color: string; data: number[]; name: string }> }
    }
    const palette = [brandColor, ...SERIES_PALETTE]
    // 同一电站出现多行（跨多个月/多天查询）时，图例补上周期以便区分
    const duplicatedStation =
      new Set(rows.map((row) => row.powerstationname)).size < rows.length
    const used = new Set<string>()
    const series = rows.map((row, index) => {
      const base = duplicatedStation
        ? `${row.powerstationname}·${row.date}`
        : row.powerstationname
      let name = base || '未命名电站'
      let suffix = 2
      while (used.has(name)) {
        name = `${base}（${suffix}）`
        suffix += 1
      }
      used.add(name)
      return {
        color: palette[index % palette.length] ?? brandColor,
        data: bucketKeys.map((time) => round2(Number(row.cells[time] ?? 0))),
        name,
      }
    })

    // 同一周期多站时补一条「合计趋势」（与参考页的红线一致）
    const samePeriod = new Set(rows.map((row) => row.date)).size === 1
    if (samePeriod && rows.length > 1) {
      series.push({
        color: errorColor[500],
        data: bucketKeys.map((time) =>
          round2(rows.reduce((sum, row) => sum + Number(row.cells[time] ?? 0), 0))
        ),
        name: TOTAL_SERIES_NAME,
      })
    }

    return {
      categories: bucketKeys.map((time) => `${time}${unitLabel}`),
      series,
    }
  }, [brandColor, bucketKeys, rows, unitLabel])

  const emptyText =
    selectedIds.length === 0 ? '请先选择电站，再点击查询' : '暂无数据'
  const chartEmptyText =
    selectedIds.length === 0 ? '请选择电站后查询发电量' : '暂无发电量数据'

  return (
    <PageShell title="发电量统计">
      {stationError ? (
        <Alert variant="error" title="电站列表加载失败" message={stationError} />
      ) : null}

      <FilterCard
        actions={
          <>
            <AppButton variant="primary" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" loading={loading} onPress={handleQuery}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="电站" span={2}>
            <StationMultiSelect
              disabled={stationsLoading}
              max={MAX_STATIONS}
              options={stations}
              values={selectedIds}
              onChange={setSelectedIds}
              onLimit={() =>
                setNotice({ text: `最多同时统计 ${MAX_STATIONS} 个电站`, tone: 'warning' })
              }
            />
          </FilterRow>

          <FilterRow label="单位">
            <RadioGroupField
              orientation="horizontal"
              value={unit}
              onChange={(value) => handleUnitChange(value as GenerationGranularity)}
              options={UNITS.map((item) => ({ label: item.label, value: item.value }))}
            />
          </FilterRow>

          <FilterRow label="日期" span={2}>
            <XStack width="100%" minW={0} items="center" gap={8}>
              <YStack flex={1} minW={0}>
                <DateField
                  mode={mode}
                  value={startDate}
                  onChange={setStartDate}
                  placeholder="请选择"
                />
              </YStack>
              <Text fontSize={12} color="$gray10">
                ~
              </Text>
              <YStack flex={1} minW={0}>
                <DateField
                  mode={mode}
                  value={endDate}
                  onChange={setEndDate}
                  placeholder="请选择"
                />
              </YStack>
            </XStack>
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            showColumnSetting={false}
            showDensity={false}
            onExport={() => void handleExport()}
            onRefresh={handleRefresh}
          />
        }
      >
        {summaryText ? (
          <XStack items="baseline" gap={12} flexWrap="wrap" mb={8}>
            <Text fontSize={13} color="$color">
              {summaryText}
            </Text>
            {allZero ? (
              <Text fontSize={12} color="$gray10">
                所选时段发电量均为 0：日视图默认查今天，凌晨/阴天或未并网时本来就是 0，换成历史日期再查即可
              </Text>
            ) : null}
          </XStack>
        ) : null}

        {queryError ? (
          <YStack mb={12}>
            <Alert variant="error" title="查询失败" message={queryError} />
          </YStack>
        ) : null}

        {notice ? (
          <Text
            fontSize={12}
            color={(notice.tone === 'success' ? '$green10' : '$yellow10') as never}
            mb={8}
          >
            {notice.text}
          </Text>
        ) : null}

        <DataTable
          columns={columns}
          rows={pageRows}
          loading={loading}
          emptyText={emptyText}
          rowKey={(row) => row.id}
        />

        <TablePager
          page={page}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={rows.length}
          loading={loading}
          showSizeChanger={false}
          onPageChange={setPage}
        />

        <YStack
          width="100%"
          mt={24}
          pt={20}
          borderTopWidth={1}
          borderColor="$borderColor"
          gap={8}
        >
          <XStack items="baseline" justify="space-between" gap={8} flexWrap="wrap">
            <Text fontSize={14} fontWeight="600" color="$color">
              所选电站发电量
            </Text>
            <Text fontSize={12} color="$gray10">
              曲线：各电站发电量；红线：所选电站合计趋势
            </Text>
          </XStack>

          {chart.series.length > 0 ? (
            <SimpleAreaChart
              categories={chart.categories}
              height={340}
              series={chart.series}
            />
          ) : (
            <EmptyState text={chartEmptyText} />
          )}
        </YStack>
      </TableCard>
    </PageShell>
  )
}
