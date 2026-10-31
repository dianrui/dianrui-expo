import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, ScrollView, Share, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  getPowerGenerationEnvelope,
  getSitesByProvince,
  getStationNumberByProvince,
  statisticErrorMessage,
  type GenerationGranularity,
  type PowerGenerationGroup,
  type ProvinceSite,
  type ProvinceStationStatistic,
} from '@/lib/api/power-generation'
import { getStationPage } from '@/lib/api/station'

/**
 * 发电量统计（迁移自 aofeine-yz `views/oam/statistical/power-generation`）。
 *
 * 原站交互：先选电站（最多 10 个，后端按电站逐个统计，uuid 走查询串，过多会 414），
 * 再选统计单位（日/月/年）与日期区间 → 表格「电站 × 周期」矩阵 + 逐时段曲线。
 * 后端不传电站会 500，因此本页不自动查询，未选电站时给出中文引导而非空表。
 */

type NoticeTone = 'error' | 'success' | 'warning'

type Notice = { text: string; tone: NoticeTone }

type RangeResult = { error: string } | { range: [string, string] }

/** 电站下拉选项（来自电站分页接口，取 name / 区域 / uuid） */
type StationOption = {
  name: string
  provincecitydistrict: string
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

const MAX_STATIONS = 10
const PAGE_SIZE = 10
const STATION_LIMIT = 80
/** 曲线最多画多少条，避免按月查多站时图例爆炸 */
const CHART_SERIES_LIMIT = 12

const UNITS: ReadonlyArray<{ label: string; value: GenerationGranularity }> = [
  { label: '日', value: 'day' },
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
]

/** 与原站一致的曲线配色（超出后循环） */
const PALETTE = [
  '#1677ff',
  '#13c2c2',
  '#52c41a',
  '#faad14',
  '#ff7a45',
  '#8b5cf6',
  '#eb2f96',
  '#2f54eb',
  '#a0d911',
  '#fa541c',
]

const TOTAL_COLOR = '#ff4d4f'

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

/** 各粒度的默认区间：日=今天、月=本月、年=今年（用于回填日期框） */
function defaultRange(unit: GenerationGranularity): { end: string; start: string } {
  const now = new Date()
  if (unit === 'month') {
    const text = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
    return { end: text, start: text }
  }
  if (unit === 'year') {
    const text = String(now.getFullYear())
    return { end: text, start: text }
  }
  const text = toDateText(now)
  return { end: text, start: text }
}

function isDayText(text: string) {
  const matched = text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!matched) return false
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  return year >= 2000 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= lastDayOfMonth(year, month)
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
  return [`${year}-${pad(month)}-01`, `${year}-${pad(month)}-${pad(lastDayOfMonth(year, month))}`]
}

/** yyyy -> [1 月 1 日, 12 月 31 日]；不传则取当年 */
function expandYear(value?: string): [string, string] {
  const year = Number(value || new Date().getFullYear())
  return [`${year}-01-01`, `${year}-12-31`]
}

/**
 * 把界面上的日期输入换算成后端需要的 yyyy-MM-dd 区间。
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

  if (startText && !isYearText(startText)) {
    return { error: '年视图的开始年份应为 4 位数字，例如 2026' }
  }
  if (endText && !isYearText(endText)) {
    return { error: '年视图的结束年份应为 4 位数字，例如 2026' }
  }
  const from = expandYear(startText || endText)
  const to = expandYear(endText || startText)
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

/** 按省份查询接口返回的电站 -> 下拉选项 */
function mapProvinceSites(list: ProvinceSite[]): StationOption[] {
  return list
    .map((site) => ({
      name: String(site.name ?? '').trim(),
      provincecitydistrict: String(
        site.provincecitydistrict ?? site.address ?? ''
      ).trim(),
      uuid: String(site.uuid ?? '').trim(),
    }))
    .filter((option) => option.uuid !== '')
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
      totalGeneration: Number.isFinite(total) ? total : Object.values(cells).reduce((sum, value) => sum + value, 0),
    }
  })
  return { bucketKeys: [...keys].sort(sortTimes), rows }
}

function Kpi({ hint, label, value }: { hint?: string; label: string; value: string }) {
  return (
    <YStack
      flex={1}
      minW={150}
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={16}
      gap={5}
    >
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text fontSize={20} fontWeight="700" color="$color" numberOfLines={1}>
        {value}
      </Text>
      {hint ? (
        <Text fontSize={11} color="$gray9" numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </YStack>
  )
}

function Banner({ text, tone }: { text: string; tone: NoticeTone }) {
  const palette =
    tone === 'success'
      ? { bg: '$green5', border: '$green9', color: '$green10' }
      : tone === 'warning'
        ? { bg: '$yellow5', border: '$yellow9', color: '$yellow10' }
        : { bg: '$red2', border: '$red7', color: '$red10' }
  return (
    <YStack
      rounded={10}
      borderWidth={1}
      borderColor={palette.border as any}
      bg={palette.bg as any}
      px={14}
      py={10}
    >
      <Text fontSize={13} color={palette.color as any}>
        {text}
      </Text>
    </YStack>
  )
}

function StationCell({ text }: { text: string }) {
  return (
    <Text fontSize={12} color="$color" numberOfLines={2}>
      {text || '-'}
    </Text>
  )
}

function NumberCell({ value }: { value: number }) {
  return (
    <Text fontSize={12} color="$color" text="right">
      {formatNumber(value)}
    </Text>
  )
}

export default function PowerGenerationStatisticsPage() {
  const { width } = useWindowDimensions()
  const wide = width >= 900

  const [unit, setUnit] = useState<GenerationGranularity>('day')
  const [startDate, setStartDate] = useState(() => defaultRange('day').start)
  const [endDate, setEndDate] = useState(() => defaultRange('day').end)

  const [stations, setStations] = useState<StationOption[]>([])
  const [stationsLoading, setStationsLoading] = useState(true)
  const [stationError, setStationError] = useState<null | string>(null)
  const [stationHint, setStationHint] = useState<null | string>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [keyword, setKeyword] = useState('')
  const [province, setProvince] = useState('')
  const [provinceStations, setProvinceStations] = useState<StationOption[] | null>(null)
  const [provinceLoading, setProvinceLoading] = useState(false)
  const [provinces, setProvinces] = useState<ProvinceStationStatistic[]>([])
  const [provinceError, setProvinceError] = useState<null | string>(null)

  const [rows, setRows] = useState<GenerationRow[]>([])
  const [bucketKeys, setBucketKeys] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [lastRange, setLastRange] = useState<[string, string] | null>(null)
  const [queried, setQueried] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  /** 省份电站请求序号，用于丢弃过期响应 */
  const provinceRequestRef = useRef(0)

  const unitLabel = unit === 'day' ? '时' : unit === 'month' ? '日' : '月'
  const datePlaceholder = unit === 'day' ? 'YYYY-MM-DD' : unit === 'month' ? 'YYYY-MM' : 'YYYY'
  const dateHint =
    unit === 'day'
      ? '日视图按小时统计，日期区间内每天一行'
      : unit === 'month'
        ? '月视图按天统计，月份格式 YYYY-MM（后端只接受完整日期，查询时会自动展开）'
        : '年视图按月统计，年份填 4 位数字（查询时自动展开为全年）'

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
            provincecitydistrict: String(row.provincecitydistrict ?? '').trim(),
            uuid: String(row.uuid ?? '').trim(),
          }))
          .filter((option) => option.uuid !== '')
      )
      setStationHint(
        list.length === 0 ? '当前账号没有可用电站，发电量统计需要先有电站权限' : null
      )
    } catch (err) {
      setStations([])
      setStationError(
        statisticErrorMessage(err, '电站列表加载失败，请刷新页面重试')
      )
    } finally {
      setStationsLoading(false)
    }
  }, [])

  const loadProvinces = useCallback(async () => {
    setProvinceError(null)
    try {
      const list = await getStationNumberByProvince()
      setProvinces(
        Array.isArray(list) ? list.filter((item) => String(item.province ?? '').trim() !== '') : []
      )
    } catch (err) {
      setProvinces([])
      setProvinceError(
        statisticErrorMessage(err, '省份电站统计加载失败，可直接按电站名称搜索')
      )
    }
  }, [])

  useEffect(() => {
    void loadStations()
    void loadProvinces()
  }, [loadProvinces, loadStations])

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
        setQueried(false)
        setLastRange(null)
        setNotice({ text: '请先选择电站，再点击查询', tone: 'warning' })
        return false
      }

      const resolved = resolveRange({ end: nextEnd, start: nextStart, unit: nextUnit })
      if ('error' in resolved) {
        setError(resolved.error)
        return false
      }

      setLoading(true)
      setError(null)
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
        setQueried(true)
        setLastRange(resolved.range)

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
        setQueried(false)
        setLastRange(null)
        setError(statisticErrorMessage(err))
        return false
      } finally {
        setLoading(false)
      }
    },
    []
  )

  /**
   * 省份 → 电站：优先用后端按省份返回的清单（与原站左侧树一致）；
   * 该接口不可用时回退为对已加载电站按 `provincecitydistrict` 做本地筛选。
   */
  const changeProvince = async (name: string) => {
    // 连续切省份时只接受最后一次请求的结果，避免旧响应覆盖新省份
    const requestId = provinceRequestRef.current + 1
    provinceRequestRef.current = requestId
    setProvinceError(null)
    if (name === '' || name === province) {
      setProvince('')
      setProvinceStations(null)
      setProvinceLoading(false)
      return
    }
    setProvince(name)
    setProvinceStations(null)
    setProvinceLoading(true)
    try {
      const list = await getSitesByProvince(name)
      if (provinceRequestRef.current !== requestId) return
      setProvinceStations(mapProvinceSites(Array.isArray(list) ? list : []))
    } catch (err) {
      if (provinceRequestRef.current !== requestId) return
      setProvinceStations(null)
      setProvinceError(
        statisticErrorMessage(err, '按省份加载电站失败，已回退为本地筛选，可直接搜索电站名称')
      )
    } finally {
      if (provinceRequestRef.current === requestId) setProvinceLoading(false)
    }
  }

  const stationPool = province !== '' && provinceStations ? provinceStations : stations
  const localProvinceFilter = province !== '' && provinceStations === null

  const selectedStations = useMemo(
    () =>
      selectedIds.map((id) => {
        const matched =
          stationPool.find((station) => station.uuid === id) ??
          stations.find((station) => station.uuid === id)
        return matched ?? { name: id, provincecitydistrict: '', uuid: id }
      }),
    [selectedIds, stationPool, stations]
  )

  const matchedStations = useMemo(() => {
    const query = keyword.trim()
    return stationPool.filter((station) => {
      if (localProvinceFilter && !station.provincecitydistrict.includes(province)) return false
      if (!query) return true
      return (
        station.name.includes(query) || station.provincecitydistrict.includes(query)
      )
    })
  }, [keyword, localProvinceFilter, province, stationPool])

  const visibleStations = useMemo(
    () => matchedStations.slice(0, STATION_LIMIT),
    [matchedStations]
  )

  const toggleStation = (station: StationOption) => {
    if (selectedIds.includes(station.uuid)) {
      setSelectedIds(selectedIds.filter((id) => id !== station.uuid))
      return
    }
    if (selectedIds.length >= MAX_STATIONS) {
      setNotice({
        text: `最多同时统计 ${MAX_STATIONS} 个电站，请先取消一个再选择「${station.name || station.uuid}」`,
        tone: 'warning',
      })
      return
    }
    setNotice(null)
    setSelectedIds([...selectedIds, station.uuid])
  }

  const totalGeneration = useMemo(
    () => rows.reduce((sum, row) => sum + row.totalGeneration, 0),
    [rows]
  )

  const stationCount = useMemo(
    () => new Set(rows.map((row) => row.powerstationname)).size,
    [rows]
  )

  const peak = useMemo(() => {
    let bestTime = ''
    let bestValue = 0
    for (const time of bucketKeys) {
      let sum = 0
      for (const row of rows) sum += Number(row.cells[time] ?? 0)
      if (sum > bestValue) {
        bestTime = time
        bestValue = sum
      }
    }
    return { time: bestTime, value: bestValue }
  }, [bucketKeys, rows])

  const allZero = rows.length > 0 && Math.abs(totalGeneration) < 1e-6

  const summaryText = useMemo(() => {
    if (rows.length === 0) return ''
    const rangeText = lastRange ? `查询区间 ${lastRange[0]} ~ ${lastRange[1]}` : ''
    return [
      `共 ${rows.length} 条`,
      `${stationCount} 个电站`,
      `合计 ${formatNumber(totalGeneration)} kWh`,
      rangeText,
    ]
      .filter(Boolean)
      .join(' · ')
  }, [lastRange, rows.length, stationCount, totalGeneration])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pageRows = useMemo(
    () => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [page, rows]
  )

  const columns = useMemo<DataTableColumn<GenerationRow>[]>(() => {
    const base: DataTableColumn<GenerationRow>[] = [
      {
        key: 'powerstationname',
        title: '电站名称',
        width: 220,
        render: (row) => <StationCell text={row.powerstationname} />,
      },
      {
        key: 'date',
        title: '日期',
        width: 110,
        render: (row) => (
          <Text fontSize={12} color="$color">
            {row.date || '-'}
          </Text>
        ),
      },
    ]

    const totalColumn: DataTableColumn<GenerationRow> = {
      key: 'totalGeneration',
      title: '总发电量(kWh)',
      width: 140,
      render: (row) => <NumberCell value={row.totalGeneration} />,
    }

    if (!wide) {
      // 窄屏 DataTable 会折叠成卡片，24 个小时列会把卡片撑爆，改为展示汇总 + 非零明细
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

    const timeWidth = unit === 'year' ? 96 : 70
    const timeColumns: DataTableColumn<GenerationRow>[] = bucketKeys.map((time) => ({
      key: `t${time}`,
      title: `${time}${unitLabel}`,
      width: timeWidth,
      render: (row) => <NumberCell value={Number(row.cells[time] ?? 0)} />,
    }))
    return [...base, ...timeColumns, totalColumn]
  }, [bucketKeys, unit, unitLabel, wide])

  const chart = useMemo(() => {
    if (rows.length === 0 || bucketKeys.length === 0) {
      return { categories: [] as string[], hidden: 0, series: [] as Array<{ color: string; data: number[]; name: string }> }
    }
    const visible = rows.slice(0, CHART_SERIES_LIMIT)
    const duplicatedStation =
      new Set(visible.map((row) => row.powerstationname)).size < visible.length
    const used = new Set<string>()
    const series = visible.map((row, index) => {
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
        color: PALETTE[index % PALETTE.length] ?? '#1677ff',
        data: bucketKeys.map((time) => round2(Number(row.cells[time] ?? 0))),
        name,
      }
    })

    // 同一周期多站时补一条「合计趋势」（与源页面的红线一致）
    const samePeriod = new Set(visible.map((row) => row.date)).size === 1
    if (samePeriod && visible.length > 1) {
      series.push({
        color: TOTAL_COLOR,
        data: bucketKeys.map((time) =>
          round2(visible.reduce((sum, row) => sum + Number(row.cells[time] ?? 0), 0))
        ),
        name: '合计趋势',
      })
    }

    return {
      categories: bucketKeys.map((time) => `${time}${unitLabel}`),
      hidden: Math.max(0, rows.length - visible.length),
      series,
    }
  }, [bucketKeys, rows, unitLabel])

  const handleQuery = () => {
    void runQuery(selectedIds, unit, startDate, endDate)
  }

  const handleReset = () => {
    const nextRange = defaultRange('day')
    setSelectedIds([])
    setUnit('day')
    setStartDate(nextRange.start)
    setEndDate(nextRange.end)
    setRows([])
    setBucketKeys([])
    setPage(1)
    setQueried(false)
    setLastRange(null)
    setError(null)
    setNotice(null)
    setProvince('')
    setProvinceStations(null)
    setProvinceError(null)
    setKeyword('')
  }

  const handleRefresh = () => {
    void runQuery(selectedIds, unit, startDate, endDate).then((ok) => {
      if (ok) setNotice({ text: '刷新成功', tone: 'success' })
    })
  }

  const handleUnitChange = (nextUnit: GenerationGranularity) => {
    if (nextUnit === unit) return
    const nextRange = defaultRange(nextUnit)
    setUnit(nextUnit)
    setStartDate(nextRange.start)
    setEndDate(nextRange.end)
    setRows([])
    setBucketKeys([])
    setPage(1)
    setQueried(false)
    setLastRange(null)
    setError(null)
    setNotice(null)
    // 切换单位后按新粒度自动重查（与源页面一致），日期框已回填本期
    if (selectedIds.length > 0) {
      void runQuery(selectedIds, nextUnit, nextRange.start, nextRange.end)
    }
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

  const emptyText = queried
    ? '所选时段暂无发电量数据'
    : selectedIds.length === 0
      ? '请先选择电站，再点击查询'
      : '已选电站，点击查询开始统计'

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="发电量统计" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          发电量统计
        </Text>
        <Text fontSize={13} color="$gray10">
          {loading
            ? '正在查询发电量…'
            : summaryText
              ? summaryText
              : '按电站查看日 / 月 / 年发电量明细与曲线 · 数据来自 aofeine 统计服务'}
        </Text>
      </YStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={14}
      >
        <YStack gap={8}>
          <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
            <Text fontSize={13} fontWeight="600" color="$color">
              电站（已选 {selectedIds.length} / {MAX_STATIONS}）
            </Text>
            <XStack gap={8}>
              {selectedIds.length > 0 ? (
                <AppButton
                  size="sm"
                  variant="outline"
                  disabled={loading}
                  onPress={() => setSelectedIds([])}
                >
                  清空选择
                </AppButton>
              ) : null}
              <AppButton
                size="sm"
                variant="outline"
                disabled={stationsLoading}
                onPress={() => void loadStations()}
              >
                重新加载
              </AppButton>
            </XStack>
          </XStack>

          <AppInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索电站名称或地区"
          />

          {provinceError ? (
            <Text fontSize={12} color="$yellow10">
              {provinceError}
            </Text>
          ) : null}

          {provinces.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <XStack gap={6} pr={8}>
                <AppButton
                  size="sm"
                  variant={province === '' ? 'primary' : 'outline'}
                  disabled={provinceLoading}
                  onPress={() => void changeProvince('')}
                >
                  全部省份
                </AppButton>
                {provinces.map((item) => {
                  const name = String(item.province ?? '').trim()
                  const active = province === name
                  return (
                    <AppButton
                      key={name}
                      size="sm"
                      variant={active ? 'primary' : 'outline'}
                      disabled={provinceLoading}
                      onPress={() => void changeProvince(name)}
                    >
                      {`${name} ${Number(item.stationNumber ?? 0)}`}
                    </AppButton>
                  )
                })}
              </XStack>
            </ScrollView>
          ) : null}

          {selectedStations.length > 0 ? (
            <XStack gap={6} flexWrap="wrap">
              {selectedStations.map((station) => (
                <Pressable
                  key={station.uuid}
                  onPress={() =>
                    setSelectedIds(selectedIds.filter((id) => id !== station.uuid))
                  }
                >
                  <XStack bg="$blue3" rounded={999} px={10} py={4} gap={4} items="center">
                    <Text fontSize={11} color="$blue10">
                      {station.name || station.uuid}
                    </Text>
                    <Text fontSize={11} color="$blue10">
                      ×
                    </Text>
                  </XStack>
                </Pressable>
              ))}
            </XStack>
          ) : null}

          <YStack
            rounded={10}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$background"
            overflow="hidden"
          >
            <ScrollView style={{ maxHeight: wide ? 280 : 200 }}>
              {stationsLoading || provinceLoading ? (
                <Text fontSize={12} color="$gray10" p={12}>
                  {provinceLoading ? `正在加载「${province}」的电站…` : '正在加载电站列表…'}
                </Text>
              ) : stationError ? (
                <Text fontSize={12} color="$red10" p={12}>
                  {stationError}
                </Text>
              ) : visibleStations.length === 0 ? (
                <Text fontSize={12} color="$gray10" p={12}>
                  {stationHint ??
                    (province
                      ? `「${province}」下没有可用电站，可切换省份或清空省份筛选`
                      : '没有匹配的电站')}
                </Text>
              ) : (
                visibleStations.map((station) => {
                  const active = selectedIds.includes(station.uuid)
                  return (
                    <Pressable key={station.uuid} onPress={() => toggleStation(station)}>
                      <XStack
                        px={12}
                        py={8}
                        gap={10}
                        items="center"
                        bg={active ? '$blue3' : 'transparent'}
                      >
                        <YStack
                          width={16}
                          height={16}
                          rounded={4}
                          borderWidth={1}
                          borderColor={active ? '$blue9' : '$borderColor'}
                          bg={active ? '$blue9' : 'transparent'}
                          items="center"
                          justify="center"
                        >
                          {active ? (
                            <Text fontSize={10} color="#fff" fontWeight="700">
                              ✓
                            </Text>
                          ) : null}
                        </YStack>
                        <YStack flex={1} minW={0}>
                          <Text fontSize={12} color="$color" numberOfLines={1}>
                            {station.name || station.uuid}
                          </Text>
                          <Text fontSize={11} color="$gray10" numberOfLines={1}>
                            {station.provincecitydistrict || '地区未登记'}
                          </Text>
                        </YStack>
                      </XStack>
                    </Pressable>
                  )
                })
              )}
            </ScrollView>
            {matchedStations.length > STATION_LIMIT ? (
              <Text fontSize={11} color="$gray10" px={12} py={8}>
                匹配 {matchedStations.length} 个电站，仅显示前 {STATION_LIMIT} 个，请用搜索缩小范围
              </Text>
            ) : null}
          </YStack>
        </YStack>

        <YStack gap={6}>
          <Text fontSize={12} color="$gray10">
            统计单位
          </Text>
          <XStack gap={8} flexWrap="wrap">
            {UNITS.map((item) => (
              <AppButton
                key={item.value}
                size="sm"
                variant={unit === item.value ? 'primary' : 'outline'}
                disabled={loading}
                onPress={() => handleUnitChange(item.value)}
              >
                {item.label}
              </AppButton>
            ))}
          </XStack>
        </YStack>

        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={150}>
            <Text fontSize={12} color="$gray10" mb={4}>
              开始日期
            </Text>
            <AppInput
              value={startDate}
              onChangeText={setStartDate}
              placeholder={datePlaceholder}
            />
          </YStack>
          <YStack flex={1} minW={150}>
            <Text fontSize={12} color="$gray10" mb={4}>
              结束日期
            </Text>
            <AppInput value={endDate} onChangeText={setEndDate} placeholder={datePlaceholder} />
          </YStack>
          <AppButton size="sm" disabled={loading} onPress={handleQuery}>
            {loading ? '查询中…' : '查询'}
          </AppButton>
          <AppButton size="sm" variant="outline" disabled={loading} onPress={handleReset}>
            重置
          </AppButton>
        </XStack>
        <Text fontSize={11} color="$gray10">
          {dateHint}
        </Text>
      </YStack>

      {error ? <Banner text={error} tone="error" /> : null}
      {notice ? <Banner text={notice.text} tone={notice.tone} /> : null}

      <XStack flexWrap="wrap" gap={12} width="100%">
        <Kpi
          label="查询电站"
          value={rows.length > 0 ? `${stationCount} 个` : selectedIds.length > 0 ? `${selectedIds.length} 个已选` : '-'}
          hint={rows.length > 0 ? '返回数据中的电站数' : '尚未查询'}
        />
        <Kpi
          label="记录条数"
          value={rows.length > 0 ? formatNumber(rows.length, 0) : '-'}
          hint="一行 = 一个电站的一个统计周期"
        />
        <Kpi
          label="合计发电量"
          value={rows.length > 0 ? `${formatNumber(totalGeneration)} kWh` : '-'}
          hint={rows.length > 0 ? `约 ${formatNumber(totalGeneration / 1000, 2)} MWh` : '尚未查询'}
        />
        <Kpi
          label="峰值时段"
          value={peak.time ? `${peak.time}${unitLabel} · ${formatNumber(peak.value)} kWh` : '-'}
          hint={peak.time ? '所选电站该时段合计最高' : '尚未查询'}
        />
      </XStack>

      {allZero ? (
        <Text fontSize={12} color="$gray10">
          所选时段发电量均为 0：日视图默认查今天，凌晨 / 阴天或未并网时本来就是 0，换成历史日期再查即可
        </Text>
      ) : null}

      <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
        <Text fontSize={12} color="$gray10">
          {rows.length > 0 ? '明细：一行 = 一个电站的一个统计周期' : '明细表'}
        </Text>
        <XStack gap={8}>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || selectedIds.length === 0}
            onPress={handleRefresh}
          >
            刷新
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || rows.length === 0}
            onPress={() => void handleExport()}
          >
            导出 CSV
          </AppButton>
        </XStack>
      </XStack>

      {loading && rows.length === 0 ? (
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
          <Text fontSize={14} color="$gray10">
            {emptyText}
          </Text>
          {selectedIds.length === 0 ? (
            <Text fontSize={12} color="$gray10">
              后端要求必须传电站 uuid，未选电站直接查询会返回 500
            </Text>
          ) : null}
        </YStack>
      ) : (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <DataTable columns={columns} rows={pageRows} />
        </YStack>
      )}

      {rows.length > 0 ? (
        <TablePager
          loading={loading}
          onNext={() => setPage((current) => Math.min(pages, current + 1))}
          onPrev={() => setPage((current) => Math.max(1, current - 1))}
          page={page}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={rows.length}
        />
      ) : null}

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={16}
        gap={12}
      >
        <XStack justify="space-between" items="baseline" gap={10} flexWrap="wrap">
          <Text fontSize={14} fontWeight="600" color="$color">
            所选电站发电量
          </Text>
          <Text fontSize={12} color="$gray10">
            曲线：各电站发电量；红线：所选电站合计趋势
          </Text>
        </XStack>

        {chart.series.length > 0 ? (
          <YStack gap={8}>
            <SimpleAreaChart
              categories={chart.categories}
              height={320}
              series={chart.series}
            />
            {chart.hidden > 0 ? (
              <Text fontSize={11} color="$gray10">
                共 {rows.length} 条曲线，为保证可读性仅展示前 {CHART_SERIES_LIMIT} 条（其余请缩短日期范围查看）
              </Text>
            ) : null}
          </YStack>
        ) : (
          <YStack items="center" py={24}>
            <Text fontSize={13} color="$gray10">
              {selectedIds.length === 0 ? '请选择电站后查询发电量' : '暂无发电量数据'}
            </Text>
          </YStack>
        )}
      </YStack>
    </YStack>
  )
}
