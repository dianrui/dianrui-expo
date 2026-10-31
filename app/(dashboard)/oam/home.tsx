import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Image } from 'expo-image'
import { Platform, Pressable, Share, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { FunnelChart } from '@/components/FunnelChart'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  getHomeManagerProgress,
  getHomeProvinceProgress,
  getHomeSiteProgress,
  getHomeStatistics,
  type HomeManagerRow,
  type HomeProvinceRow,
  type HomeSiteRow,
  type HomeStatisticsRow,
} from '@/lib/api/platform-homepage'

const IMAGES = {
  capacity: require('@/assets/images/platform-homepage/install.png'),
  month: require('@/assets/images/platform-homepage/month.png'),
  monthGoal: require('@/assets/images/platform-homepage/month-goal.png'),
  stations: require('@/assets/images/platform-homepage/stations.png'),
  year: require('@/assets/images/platform-homepage/year.png'),
  yearGoal: require('@/assets/images/platform-homepage/year-goal.png'),
}

/** 与原站一致：进入页面即查询，之后每 30 分钟刷新一次 */
const REFRESH_INTERVAL = 30 * 60 * 1000
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

type Accuracy = 'MONTH' | 'YEAR'

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function toUnit(raw: unknown, start = 0, units = ['kWh', 'MWh', 'GWh', 'TWh']) {
  let value = Number(raw) || 0
  let index = start
  while (value >= 10_000 && index < units.length - 1) {
    value /= 1000
    index += 1
  }
  return { unit: units[index], value: value.toFixed(2) }
}

function capacityText(raw: unknown) {
  const item = toUnit(raw, 0, ['kWp', 'MWp', 'GWp', 'TWp'])
  return `${item.value} ${item.unit}`
}

function energyText(raw: unknown) {
  const item = toUnit(raw)
  return `${item.value} ${item.unit}`
}

function progressPercent(raw: unknown) {
  return Math.max(0, Math.min(100, Math.round(Number(raw || 0) * 10_000) / 100))
}

function provinceTarget(row: HomeProvinceRow | HomeSiteRow, mode: 'serviceHours' | 'energyKwh') {
  return mode === 'serviceHours'
    ? Number(row.energyKwhAsOfTodayServiceHours || 0).toFixed(2)
    : (Number(row.energyKwhAsOfToday || 0) / 1000).toFixed(2)
}

function provinceCurrent(row: HomeProvinceRow | HomeSiteRow, mode: 'serviceHours' | 'energyKwh') {
  return mode === 'serviceHours'
    ? Number(row.energyKwhCurrentAsOfTodayServiceHours || 0).toFixed(2)
    : (Number(row.energyKwhCurrentAsOfToday || 0) / 1000).toFixed(2)
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    const message = error.message.trim()
    if (message && !/notlogin|not login|401/i.test(message)) return message
  }
  return '登录状态已失效，请重新登录后查看国内首页'
}

function ProgressBar({ percent, color }: { percent: number; color: string }) {
  return (
    <YStack height={6} rounded={999} bg="$gray3" overflow="hidden" width="100%">
      <YStack height={6} rounded={999} bg={color as any} width={`${percent}%`} />
    </YStack>
  )
}

function Segmented({
  options,
  value,
  onChange,
}: {
  options: Array<{ label: string; value: string }>
  value: string
  onChange: (value: string) => void
}) {
  return (
    <XStack rounded={7} bg="$gray3" p={2} gap={2}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <Pressable key={option.value} onPress={() => onChange(option.value)}>
            <YStack px={10} py={5} rounded={6} bg={active ? '$backgroundStrong' : 'transparent'}>
              <Text fontSize={12} color={active ? '$color' : '$gray10'}>
                {option.label}
              </Text>
            </YStack>
          </Pressable>
        )
      })}
    </XStack>
  )
}

function MetricCard({
  image,
  label,
  unit,
  value,
}: {
  image: number
  label: string
  unit: string
  value: string
}) {
  return (
    <XStack
      flex={1}
      minW={200}
      items="center"
      justify="space-between"
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={12}
      px={18}
      py={14}
      gap={8}
    >
      <YStack gap={6} minW={0}>
        <Text fontSize={15} color="$gray10" numberOfLines={1}>
          {label}
        </Text>
        <XStack items="baseline" gap={4}>
          <Text fontSize={24} fontWeight="600" color="$color" numberOfLines={1}>
            {value}
          </Text>
          <Text fontSize={15} color="$gray10">
            {unit}
          </Text>
        </XStack>
      </YStack>
      <Image source={image} style={{ width: 72, height: 72 }} contentFit="contain" />
    </XStack>
  )
}

export default function OamHomePage() {
  const { width } = useWindowDimensions()
  const wide = width >= 1024
  const [accuracy, setAccuracy] = useState<Accuracy>('MONTH')
  const [metricMode, setMetricMode] = useState<'energyKwh' | 'serviceHours'>('serviceHours')
  const [month, setMonth] = useState(currentMonth)
  const [monthInput, setMonthInput] = useState(currentMonth)
  const [selectedProvince, setSelectedProvince] = useState<null | string>(null)
  const [page, setPage] = useState(0)

  const [statistics, setStatistics] = useState<HomeStatisticsRow | null>(null)
  const [provinceRows, setProvinceRows] = useState<HomeProvinceRow[]>([])
  const [managerRows, setManagerRows] = useState<HomeManagerRow[]>([])
  const [siteRows, setSiteRows] = useState<HomeSiteRow[]>([])
  const [boardsLoading, setBoardsLoading] = useState(true)
  const [sitesLoading, setSitesLoading] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const statsRequest = useRef(0)
  const boardsRequest = useRef(0)
  const sitesRequest = useRef(0)

  /** 分数据源记录失败原因：某一块失败时其他块仍可正常展示 */
  const reportError = useCallback((key: string, err: unknown) => {
    setErrors((prev) => ({ ...prev, [key]: errorMessage(err) }))
  }, [])

  const clearError = useCallback((key: string) => {
    setErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  const error = Object.values(errors)[0] ?? null

  /** 顶部指标（当年 / 当月发电量等）走实时接口，和原站同一数据源 */
  const loadStatistics = useCallback(async () => {
    const request = statsRequest.current + 1
    statsRequest.current = request
    try {
      const data = await getHomeStatistics()
      if (statsRequest.current !== request) return
      setStatistics(data)
      clearError('statistics')
    } catch (err) {
      if (statsRequest.current !== request) return
      setStatistics(null)
      reportError('statistics', err)
    }
  }, [clearError, reportError])

  /** 全国省市看板 + 运维经理看板 */
  const loadBoards = useCallback(async () => {
    const request = boardsRequest.current + 1
    boardsRequest.current = request
    setBoardsLoading(true)
    try {
      const [provinces, managers] = await Promise.all([
        getHomeProvinceProgress({ accuracy, month }),
        getHomeManagerProgress({ accuracy, month }),
      ])
      if (boardsRequest.current !== request) return
      setProvinceRows(provinces)
      setManagerRows(managers)
      clearError('boards')
    } catch (err) {
      if (boardsRequest.current !== request) return
      setProvinceRows([])
      setManagerRows([])
      reportError('boards', err)
    } finally {
      if (boardsRequest.current === request) setBoardsLoading(false)
    }
  }, [accuracy, month, clearError, reportError])

  /** 省份下钻：该省电站明细 */
  const loadSites = useCallback(
    async (province: string) => {
      const request = sitesRequest.current + 1
      sitesRequest.current = request
      setSitesLoading(true)
      try {
        const list = await getHomeSiteProgress({ accuracy, month, province })
        if (sitesRequest.current !== request) return
        setSiteRows(list)
        clearError('sites')
      } catch (err) {
        if (sitesRequest.current !== request) return
        setSiteRows([])
        reportError('sites', err)
      } finally {
        if (sitesRequest.current === request) setSitesLoading(false)
      }
    },
    [accuracy, clearError, month, reportError]
  )

  const refreshAll = useCallback(() => {
    void loadStatistics()
    void loadBoards()
    if (selectedProvince) void loadSites(selectedProvince)
  }, [loadBoards, loadSites, loadStatistics, selectedProvince])

  useEffect(() => {
    void loadStatistics()
  }, [loadStatistics])

  // 年 / 月切换、月份变化后重新查询两个看板
  useEffect(() => {
    void loadBoards()
  }, [loadBoards])

  // 原站每 30 分钟自动刷新一次，保证发电量与线上一致
  useEffect(() => {
    const timer = setInterval(() => {
      void loadStatistics()
      void loadBoards()
    }, REFRESH_INTERVAL)
    return () => clearInterval(timer)
  }, [loadBoards, loadStatistics])

  // 月份输入：格式合法后防抖生效，避免每次击键都打后端
  useEffect(() => {
    if (!MONTH_PATTERN.test(monthInput) || monthInput === month) return
    // 与原站一致：不允许查询未来月份
    if (monthInput > currentMonth()) return
    const timer = setTimeout(() => setMonth(monthInput), 500)
    return () => clearTimeout(timer)
  }, [month, monthInput])

  // 切换省份 / 月份 / 年视图时重新取下钻明细
  useEffect(() => {
    if (!selectedProvince) {
      setSiteRows([])
      clearError('sites')
      return
    }
    void loadSites(selectedProvince)
  }, [clearError, loadSites, selectedProvince])

  const provincePages = useMemo(() => {
    const pages: HomeProvinceRow[][] = []
    for (let index = 0; index < provinceRows.length; index += 9) {
      pages.push(provinceRows.slice(index, index + 9))
    }
    return pages
  }, [provinceRows])
  const currentPage = Math.min(page, Math.max(0, provincePages.length - 1))
  const pageRows = provincePages[currentPage] ?? []

  useEffect(() => {
    setPage(0)
  }, [accuracy, month])

  const periodText = accuracy === 'YEAR' ? `${month.slice(0, 4)}年` : `${month.slice(0, 4)}年${month.slice(5, 7)}月`
  const modeLabel = metricMode === 'serviceHours' ? '满发' : '电量'
  const unit = metricMode === 'serviceHours' ? 'h' : 'MWh'
  const monthInvalid = monthInput !== '' && !MONTH_PATTERN.test(monthInput)
  const monthInFuture = MONTH_PATTERN.test(monthInput) && monthInput > currentMonth()

  const tableSiteRows = useMemo(
    () =>
      siteRows.map((row, index) => ({
        ...row,
        // 原站存在重复 id / 重复 siteUuid 的历史数据，用行号保证 key 唯一
        id: `site-${row.siteUuid ?? row.siteName ?? index}-${index}`,
      })),
    [siteRows]
  )

  const siteColumns: DataTableColumn<(typeof tableSiteRows)[number]>[] = [
    {
      key: 'siteName',
      title: '电站名称',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {row.siteName}
        </Text>
      ),
    },
    {
      key: 'installcapacity',
      title: '装机容量(kWp)',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {Number(row.installcapacity || 0).toFixed(2)}
        </Text>
      ),
    },
    {
      key: 'target',
      title: `${accuracy === 'YEAR' ? '全年' : '当月'}目标${modeLabel}(${unit})`,
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {provinceTarget(row, metricMode)}
        </Text>
      ),
    },
    {
      key: 'current',
      title: `当前达成${modeLabel}(${unit})`,
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {provinceCurrent(row, metricMode)}
        </Text>
      ),
    },
    {
      key: 'progress',
      title: '当前达成率',
      width: 110,
      render: (row) => (
        <Text
          fontSize={12}
          color={(Number(row.progressAsOfToday) >= 1 ? '$green10' : '$red10') as any}
        >
          {progressPercent(row.progressAsOfToday)}%
        </Text>
      ),
    },
  ]

  const productionMetrics = [
    {
      bg: '#E4E8FC',
      image: IMAGES.yearGoal,
      progress: null,
      title: '全年目标电量',
      ...toUnit(statistics?.energyKwh),
    },
    {
      bg: '#FFE6EC',
      color: '#F379BA',
      image: IMAGES.year,
      progress: statistics ? progressPercent(statistics.progressAsOfToday) : null,
      title: '当年发电量',
      ...toUnit(statistics?.energyKwhCurrentAsOfToday),
    },
    {
      bg: '#DCFCE7',
      image: IMAGES.monthGoal,
      progress: null,
      title: '当月目标电量',
      ...toUnit(statistics?.energyKwhMonth),
    },
    {
      bg: '#FDF4EB',
      color: '#FEA047',
      image: IMAGES.month,
      progress: statistics ? progressPercent(statistics.progressMonthAsOfToday) : null,
      title: '当月发电量',
      ...toUnit(statistics?.energyKwhMonthCurrentAsOfToday),
    },
  ]

  const exportCsv = async () => {
    let headers: string[]
    let rows: Array<Array<number | string | undefined>>
    if (selectedProvince) {
      if (tableSiteRows.length === 0) return
      headers = [
        '电站名称',
        '装机容量(kWp)',
        `目标${modeLabel}(${unit})`,
        `当前达成${modeLabel}(${unit})`,
        '达成率',
      ]
      rows = tableSiteRows.map((row) => [
        row.siteName,
        Number(row.installcapacity).toFixed(2),
        provinceTarget(row, metricMode),
        provinceCurrent(row, metricMode),
        progressPercent(row.progressAsOfToday),
      ])
    } else {
      if (provinceRows.length === 0) return
      headers = ['省份', '电站数量', '装机容量(kWp)', `目标${modeLabel}(${unit})`, '当前达成率']
      rows = provinceRows.map((row) => [
        row.province,
        row.stationNum,
        Number(row.installcapacity).toFixed(2),
        provinceTarget(row, metricMode),
        progressPercent(row.progressAsOfToday),
      ])
    }
    const content = [headers, ...rows]
      .map((line) => line.map((cell) => `"${cell ?? ''}"`).join(','))
      .join('\r\n')
    const filename = `${selectedProvince || '全国省市'}发电数据-${periodText}.csv`
    if (Platform.OS === 'web') {
      const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } else {
      await Share.share({ message: content })
    }
  }

  return (
    <YStack gap={16} width="100%">
      <PageBreadcrumb pageTitle="国内首页" hideTitle />

      <YStack gap={16} width="100%">
        <XStack flexDirection={wide ? 'row' : 'column'} gap={16} width="100%">
          <XStack flex={wide ? 0 : 1} gap={16} minW={0} flexBasis={wide ? '36%' : undefined}>
            <MetricCard
              image={IMAGES.stations}
              label="电站数量"
              unit="个"
              value={statistics ? String(statistics.stationNum ?? 0) : '—'}
            />
            <MetricCard
              image={IMAGES.capacity}
              label="装机容量"
              unit={toUnit(statistics?.installcapacity, 0, ['kWp', 'MWp', 'GWp', 'TWp']).unit}
              value={
                statistics
                  ? toUnit(statistics.installcapacity, 0, ['kWp', 'MWp', 'GWp', 'TWp']).value
                  : '—'
              }
            />
          </XStack>

          <XStack
            flex={1}
            gap={10}
            bg="$backgroundStrong"
            rounded={12}
            p={12}
            flexWrap={wide ? 'nowrap' : 'wrap'}
          >
            {productionMetrics.map((metric) => (
              <XStack key={metric.title} flex={1} minW={wide ? 150 : 240} items="center" gap={10}>
                <YStack
                  width={44}
                  height={44}
                  rounded={10}
                  items="center"
                  justify="center"
                  bg={metric.bg as any}
                >
                  <Image source={metric.image} style={{ width: 26, height: 26 }} contentFit="contain" />
                </YStack>
                <YStack gap={4} flex={1} minW={0}>
                  <Text fontSize={12} color="$gray10" numberOfLines={1}>
                    {metric.title}
                  </Text>
                  <XStack items="baseline" gap={3}>
                    <Text fontSize={18} fontWeight="600" color="$color">
                      {statistics ? metric.value : '—'}
                    </Text>
                    <Text fontSize={11} color="$gray10">
                      {statistics ? metric.unit : ''}
                    </Text>
                  </XStack>
                  {metric.progress !== null ? (
                    <YStack gap={2}>
                      <ProgressBar percent={metric.progress} color="#F379BA" />
                      <Text fontSize={10} color="$gray10">
                        {metric.progress}%
                      </Text>
                    </YStack>
                  ) : null}
                </YStack>
              </XStack>
            ))}
          </XStack>
        </XStack>

        {error ? (
          <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10} gap={8}>
            <Text fontSize={13} color="$red10">
              {error}
            </Text>
            <XStack>
              <AppButton onPress={refreshAll} size="sm" variant="outline">
                重试
              </AppButton>
            </XStack>
          </YStack>
        ) : null}

        <XStack flexDirection={wide ? 'row' : 'column'} gap={16} width="100%" items="flex-start">
          <YStack
            flex={wide ? 1.55 : undefined}
            width="100%"
            bg="$backgroundStrong"
            rounded={12}
            borderWidth={1}
            borderColor="$borderColor"
            p={16}
            gap={12}
          >
            <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                全国省市发电看板
              </Text>
              <XStack gap={8} flexWrap="wrap" items="center">
                <Segmented
                  options={[
                    { label: '满发小时数', value: 'serviceHours' },
                    { label: '发电量', value: 'energyKwh' },
                  ]}
                  value={metricMode}
                  onChange={(value) => setMetricMode(value as 'energyKwh' | 'serviceHours')}
                />
                {accuracy === 'MONTH' ? (
                  <YStack width={132}>
                    <AppInput
                      value={monthInput}
                      onChangeText={setMonthInput}
                      placeholder="2026-10"
                      error={monthInvalid || monthInFuture}
                    />
                  </YStack>
                ) : null}
                <Segmented
                  options={[
                    { label: '年', value: 'YEAR' },
                    { label: '月', value: 'MONTH' },
                  ]}
                  value={accuracy}
                  onChange={(value) => setAccuracy(value as Accuracy)}
                />
                <AppButton size="sm" variant="outline" onPress={refreshAll}>
                  刷新
                </AppButton>
                <AppButton size="sm" onPress={() => void exportCsv()}>
                  导出
                </AppButton>
              </XStack>
            </XStack>

            {accuracy === 'MONTH' && (monthInvalid || monthInFuture) ? (
              <Text fontSize={12} color="$red10">
                {monthInvalid
                  ? '月份格式需为 YYYY-MM，例如 2026-10'
                  : '不能查询未来月份，请选择当前月或更早的月份'}
              </Text>
            ) : null}

            {selectedProvince ? (
              <YStack gap={10}>
                <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                  <XStack gap={6} items="center">
                    <Pressable onPress={() => setSelectedProvince(null)}>
                      <Text fontSize={13} color="$blue10">
                        全国
                      </Text>
                    </Pressable>
                    <Text fontSize={13} color="$gray10">
                      / {selectedProvince} · {periodText}
                    </Text>
                  </XStack>
                  <AppButton size="sm" variant="outline" onPress={() => setSelectedProvince(null)}>
                    返回全国
                  </AppButton>
                </XStack>
                {sitesLoading ? (
                  <Text fontSize={13} color="$gray10">
                    正在加载电站明细…
                  </Text>
                ) : null}
                {!sitesLoading && tableSiteRows.length === 0 ? (
                  <Text fontSize={13} color="$gray10">
                    该省份在 {periodText} 暂无电站达成数据
                  </Text>
                ) : null}
                {tableSiteRows.length > 0 ? (
                  <DataTable columns={siteColumns} rows={tableSiteRows} />
                ) : null}
              </YStack>
            ) : (
              <YStack gap={10}>
                {boardsLoading && provinceRows.length === 0 ? (
                  <Text fontSize={13} color="$gray10">
                    正在加载全国省市发电数据…
                  </Text>
                ) : null}
                {!boardsLoading && provinceRows.length === 0 ? (
                  <Text fontSize={13} color="$gray10">
                    暂无 {periodText} 的省市发电数据
                  </Text>
                ) : null}

                <XStack flexWrap="wrap" gap={10} width="100%">
                  {pageRows.map((province) => (
                    <Pressable
                      key={province.province}
                      onPress={() => province.province && setSelectedProvince(province.province)}
                      style={{ flexGrow: 1, flexBasis: wide ? '31%' : '100%', minWidth: 220 }}
                    >
                      <YStack
                        rounded={10}
                        borderWidth={1}
                        borderColor="$borderColor"
                        p={12}
                        gap={6}
                        hoverStyle={{ bg: '$backgroundHover' }}
                      >
                        <XStack justify="space-between" items="center" gap={6}>
                          <Text fontSize={14} fontWeight="600" color="$color">
                            {province.province}
                          </Text>
                          <YStack px={6} py={1} rounded={999} bg="$blue2">
                            <Text fontSize={10} color="$blue10">
                              {province.stationNum}个
                            </Text>
                          </YStack>
                        </XStack>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            装机容量
                          </Text>
                          <Text fontSize={11} color="$color">
                            {capacityText(province.installcapacity)}
                          </Text>
                        </XStack>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            {accuracy === 'YEAR' ? '全年' : '当月'}目标{modeLabel}
                          </Text>
                          <Text fontSize={11} color="$color">
                            {provinceTarget(province, metricMode)} {unit}
                          </Text>
                        </XStack>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            当前达成{modeLabel}
                          </Text>
                          <Text fontSize={11} color="$color">
                            {provinceCurrent(province, metricMode)} {unit}
                          </Text>
                        </XStack>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            当前达成率
                          </Text>
                          <Text
                            fontSize={11}
                            color={(Number(province.progressAsOfToday) >= 1 ? '$green10' : '$red10') as any}
                          >
                            {progressPercent(province.progressAsOfToday)}%
                          </Text>
                        </XStack>
                        <ProgressBar
                          percent={progressPercent(province.progressAsOfToday)}
                          color="#14A0E1"
                        />
                      </YStack>
                    </Pressable>
                  ))}
                </XStack>

                {provincePages.length > 1 ? (
                  <XStack justify="center" items="center" gap={10}>
                    <AppButton
                      size="sm"
                      variant="outline"
                      disabled={currentPage === 0}
                      onPress={() => setPage((value) => Math.max(0, value - 1))}
                    >
                      上一页
                    </AppButton>
                    <XStack gap={4}>
                      {provincePages.map((_, index) => (
                        <Pressable key={index} onPress={() => setPage(index)}>
                          <YStack
                            width={8}
                            height={8}
                            rounded={999}
                            bg={index === currentPage ? '$blue9' : '$gray5'}
                          />
                        </Pressable>
                      ))}
                    </XStack>
                    <AppButton
                      size="sm"
                      variant="outline"
                      disabled={currentPage >= provincePages.length - 1}
                      onPress={() =>
                        setPage((value) => Math.min(provincePages.length - 1, value + 1))
                      }
                    >
                      下一页
                    </AppButton>
                  </XStack>
                ) : null}
              </YStack>
            )}
          </YStack>

          <YStack
            flex={1}
            width="100%"
            minW={0}
            bg="$backgroundStrong"
            rounded={12}
            borderWidth={1}
            borderColor="$borderColor"
            p={16}
            gap={12}
          >
            <XStack justify="space-between" items="center" gap={8} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                运维经理看板
              </Text>
              <XStack gap={8} items="center">
                {accuracy === 'MONTH' ? (
                  <YStack width={132}>
                    <AppInput
                      value={monthInput}
                      onChangeText={setMonthInput}
                      placeholder="2026-10"
                      error={monthInvalid || monthInFuture}
                    />
                  </YStack>
                ) : null}
                <Segmented
                  options={[
                    { label: '年', value: 'YEAR' },
                    { label: '月', value: 'MONTH' },
                  ]}
                  value={accuracy}
                  onChange={(value) => setAccuracy(value as Accuracy)}
                />
              </XStack>
            </XStack>

            <YStack gap={10}>
              {boardsLoading && managerRows.length === 0 ? (
                <Text fontSize={13} color="$gray10">
                  正在加载运维经理看板…
                </Text>
              ) : null}
              {!boardsLoading && managerRows.length === 0 ? (
                <Text fontSize={13} color="$gray10">
                  暂无 {periodText} 的运维经理看板数据
                </Text>
              ) : null}

              {managerRows.map((manager, managerIndex) => {
                const total = Number(manager.normalTotal || 1)
                const funnel = [
                  ['优', manager.niceTotal, '#60D8AA'],
                  ['良', manager.goodTotal, '#37B4D1'],
                  ['中', manager.generalTotal, '#FFC371'],
                  ['可', manager.differenceTotal, '#FFA176'],
                  ['差', manager.noPowerGenerationTotal, '#FD716D'],
                ].map(([name, value, color]) => ({
                  color: color as string,
                  name: String(name),
                  proportion: Math.round((Number(value || 0) / total) * 1000) / 10,
                  value: Number(value || 0),
                }))

                return (
                  <XStack
                    key={`${manager.uuid ?? manager.id ?? managerIndex}-${managerIndex}`}
                    gap={12}
                    rounded={10}
                    borderWidth={1}
                    borderColor="$borderColor"
                    p={12}
                    flexWrap="wrap"
                  >
                    <YStack flex={1} minW={240} gap={8}>
                      <XStack gap={10} items="center">
                        <YStack
                          width={42}
                          height={42}
                          rounded={999}
                          bg="$blue2"
                          items="center"
                          justify="center"
                        >
                          <Text fontSize={13} fontWeight="700" color="$blue10">
                            {String(manager.fullName ?? '').slice(-2)}
                          </Text>
                        </YStack>
                        <YStack gap={4} flex={1} minW={0}>
                          <Text fontSize={15} fontWeight="600" color="$color">
                            {manager.fullName}
                          </Text>
                          <XStack gap={6} flexWrap="wrap">
                            <YStack px={6} py={1} rounded={999} bg="$gray3">
                              <Text fontSize={10} color="$gray11">
                                电站数量:{manager.stationNum}个
                              </Text>
                            </YStack>
                            <YStack px={6} py={1} rounded={999} bg="$gray3">
                              <Text fontSize={10} color="$gray11">
                                装机容量:{(Number(manager.installcapacity) / 1000).toFixed(2)} MWp
                              </Text>
                            </YStack>
                          </XStack>
                        </YStack>
                      </XStack>

                      <XStack justify="space-between" gap={6}>
                        <Text fontSize={11} color="$gray10">
                          {accuracy === 'YEAR' ? '全年' : '当月'}目标电量
                        </Text>
                        <Text fontSize={11} color="$color">
                          {energyText(manager.energyKwh)}
                        </Text>
                      </XStack>
                      <XStack justify="space-between" gap={6}>
                        <Text fontSize={11} color="$gray10">
                          当前目标电量
                        </Text>
                        <Text fontSize={11} color="$color">
                          {energyText(manager.energyKwhAsOfToday)}
                        </Text>
                      </XStack>
                      <XStack justify="space-between" gap={6}>
                        <Text fontSize={11} color="$gray10">
                          当前达成
                        </Text>
                        <Text fontSize={11} color="$color">
                          {energyText(manager.energyKwhCurrentAsOfToday)}
                        </Text>
                      </XStack>
                      <YStack gap={4}>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            当前达成率
                          </Text>
                          <Text
                            fontSize={11}
                            color={
                              (Number(manager.progressAsOfToday) >= 1
                                ? '$green10'
                                : '$red10') as any
                            }
                          >
                            {progressPercent(manager.progressAsOfToday)}%
                          </Text>
                        </XStack>
                        <ProgressBar
                          percent={progressPercent(manager.progressAsOfToday)}
                          color={Number(manager.progressAsOfToday) >= 1 ? '#0BBCAA' : '#FE4F4F'}
                        />
                      </YStack>
                    </YStack>

                    <YStack width={220} minW={210} justify="center">
                      <FunnelChart items={funnel} />
                    </YStack>
                  </XStack>
                )
              })}
            </YStack>
          </YStack>
        </XStack>
      </YStack>
    </YStack>
  )
}
