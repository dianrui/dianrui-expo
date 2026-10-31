import { useEffect, useMemo, useState } from 'react'
import { useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { Checkbox } from '@/components/form/Checkbox'
import { AppSelect } from '@/components/form/Select'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Tag } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  getSitesByProvince,
  getStationNumberByProvince,
  type ProvinceSite,
} from '@/lib/api/power-generation'
import { getGenerationCurve, type CurvePoint } from '@/lib/api/statistic'
import { brand, error as errorPalette, gray, success, warning } from '@/theme/colors'

/**
 * 发电曲线 —— 对照 aofeine-yz `views/oam/statistical/curve/index.vue`：
 * 左侧「选择电站」（多选摘要 + 省份树，最多 10 个），右侧「时间：日期 / 重置 / 查询」，
 * 500px 曲线 + 两条公式说明。接口仍为 `getGenerationCurve`。
 */

const MAX_STATIONS = 10
/** 单个电站一次请求；后端 10 个电站会超过 60s 网关超时，故按电站拆并发请求 */
const CURVE_CONCURRENCY = 3
const BREAKPOINT = 768
const TREE_MAX_HEIGHT = 600

/** 与原站一致的曲线配色（取自主题 token，避免写死品牌色） */
const PALETTE = [
  brand[500],
  success[500],
  warning[500],
  errorPalette[500],
  brand[300],
  gray[500],
  brand[700],
  warning[600],
  success[600],
  gray[400],
]

const TIP_1 =
  '图表共展示365天（或并网天数）数据，图表中可以显示每天的数据，每天的数据通过计算得出'
const TIP_2 =
  '数据计算方式：以某一天为基准，倒推365天，将365天的发电量累加后再除于365得出，如若并网天数少于365则取并网天数'

type ProvinceNode = { province: string; stationNumber: number }

type CurveSeriesData = { name: string; points: CurvePoint[] }

type ChartData = {
  categories: string[]
  series: Array<{ color: string; data: number[]; name: string }>
}

function today() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function curveLabel(time: number | string) {
  const text = String(time)
  return text.length >= 8 ? `${text.slice(4, 6)}-${text.slice(6, 8)}` : text
}

function errorText(err: unknown, fallback: string) {
  if (err instanceof Error && err.message.trim()) return err.message.trim()
  return fallback
}

function seriesColor(index: number) {
  return PALETTE[index % PALETTE.length] ?? brand[500]
}

export default function GenerationCurvePage() {
  const { width } = useWindowDimensions()
  const wide = width >= BREAKPOINT
  const pad = wide ? 24 : 16

  const [provinces, setProvinces] = useState<ProvinceNode[]>([])
  const [expanded, setExpanded] = useState<string[]>([])
  const [sitesByProvince, setSitesByProvince] = useState<Record<string, ProvinceSite[]>>({})
  const [siteNameMap, setSiteNameMap] = useState<Record<string, string>>({})
  const [treeLoading, setTreeLoading] = useState(false)

  const [checkedKeys, setCheckedKeys] = useState<string[]>([])
  const [date, setDate] = useState('')
  const [seriesData, setSeriesData] = useState<CurveSeriesData[]>([])
  const [emptyText, setEmptyText] = useState('请选择电站后点击查询')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = (await getStationNumberByProvince()) ?? []
        if (cancelled) return
        setProvinces(
          list
            .filter((item) => item.stationNumber)
            .map((item) => ({
              province: String(item.province),
              stationNumber: Number(item.stationNumber),
            }))
        )
      } catch (err) {
        if (cancelled) return
        setError(errorText(err, '省份数据加载失败，请刷新重试'))
        setEmptyText('省份数据加载失败，请刷新重试')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const stationOptions = useMemo(() => {
    const seen = new Set<string>()
    const options: Array<{ label: string; value: string }> = []
    for (const sites of Object.values(sitesByProvince)) {
      for (const site of sites) {
        if (seen.has(site.uuid)) continue
        seen.add(site.uuid)
        options.push({ label: site.name, value: site.uuid })
      }
    }
    return options
  }, [sitesByProvince])

  const loadSites = async (province: string) => {
    if (sitesByProvince[province] !== undefined) return
    setTreeLoading(true)
    setError(null)
    try {
      const sites = (await getSitesByProvince(province)) ?? []
      setSitesByProvince((prev) => ({ ...prev, [province]: sites }))
      setSiteNameMap((prev) => {
        const map = { ...prev }
        for (const site of sites) map[site.uuid] = site.name
        return map
      })
    } catch (err) {
      setError(errorText(err, '电站加载失败，请稍后重试'))
    } finally {
      setTreeLoading(false)
    }
  }

  const toggleProvince = (province: string) => {
    const isOpen = expanded.includes(province)
    setExpanded((prev) =>
      isOpen ? prev.filter((item) => item !== province) : [...prev, province]
    )
    if (!isOpen) void loadSites(province)
  }

  const addStation = (uuid: string) => {
    if (!uuid || checkedKeys.includes(uuid)) return
    if (checkedKeys.length >= MAX_STATIONS) {
      setNotice('最多选择10个电站')
      return
    }
    setNotice(null)
    setCheckedKeys((prev) => (prev.includes(uuid) ? prev : [...prev, uuid]))
  }

  const removeStation = (uuid: string) => {
    setCheckedKeys((prev) => prev.filter((item) => item !== uuid))
  }

  const clearStations = () => {
    setCheckedKeys([])
    setNotice(null)
  }

  /** 按电站逐个请求（并发 3），返回按勾选顺序排列的非空曲线。 */
  const fetchCurveByStation = async (uuids: string[], day: string) => {
    const slots: Array<CurveSeriesData | null> = Array.from({ length: uuids.length }, () => null)
    const queue = uuids.map((uuid, index) => ({ index, uuid }))
    let failed = 0

    const worker = async () => {
      for (;;) {
        const task = queue.shift()
        if (!task) return
        try {
          const response = await getGenerationCurve({
            date: day,
            powerStationUuids: [task.uuid],
          })
          const groups = Array.isArray(response) ? response : []
          const points = groups.find((group) => Array.isArray(group) && group.length > 0)
          if (points) {
            slots[task.index] = {
              name: points[0]?.powerStationName || siteNameMap[task.uuid] || task.uuid,
              points: [...points].sort((a, b) => Number(a.time) - Number(b.time)),
            }
          }
        } catch {
          failed += 1
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CURVE_CONCURRENCY, uuids.length) }, worker)
    )

    return {
      failed,
      groups: slots.filter((group): group is CurveSeriesData => group !== null),
    }
  }

  const handleQuery = async () => {
    const uuids = [...new Set(checkedKeys)]
    if (uuids.length === 0) {
      setNotice('请选择电站')
      return
    }
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const { failed, groups } = await fetchCurveByStation(uuids, date || today())
      // 后端对无发电记录的电站会返回 365 个 0，直接画出来是一条 0 线，按无数据处理
      const withValue = groups.filter((group) =>
        group.points.some((point) => Number(point.value) !== 0)
      )

      if (withValue.length === 0) {
        setSeriesData([])
        setEmptyText(
          groups.length === 0 && failed > 0 ? '查询失败，请稍后重试' : '未查询到发电数据'
        )
        if (groups.length > 0) setNotice('未查询到发电数据')
        else if (failed > 0) setNotice(`${failed} 个电站查询失败`)
        return
      }

      setSeriesData(withValue)
      setEmptyText('')

      const notes: string[] = []
      const emptyCount = groups.length - withValue.length
      if (emptyCount > 0) notes.push(`${emptyCount} 个电站无发电数据`)
      if (failed > 0) notes.push(`${failed} 个电站查询失败`)
      if (notes.length > 0) setNotice(`${notes.join('，')}，其余已展示`)
    } catch (err) {
      setSeriesData([])
      setEmptyText('查询失败，请稍后重试')
      setError(errorText(err, '曲线加载失败'))
    } finally {
      setLoading(false)
    }
  }

  const handleReset = () => {
    setCheckedKeys([])
    setDate('')
    setSeriesData([])
    setEmptyText('请选择电站后点击查询')
    setNotice(null)
  }

  const chart = useMemo<ChartData | null>(() => {
    if (seriesData.length === 0) return null
    const times = [
      ...new Set(seriesData.flatMap((item) => item.points.map((point) => Number(point.time)))),
    ].sort((a, b) => a - b)
    if (times.length === 0) return null

    // SimpleAreaChart 没有 ECharts 的 hideOverlap，用零宽字符填充非刻度项：
    // 既能保住完整数据点，又只渲染约 16 个不重叠的日期标签（同时保证 key 唯一）。
    const labelEvery = Math.max(1, Math.ceil(times.length / 16))
    const categories = times.map((time, index) => {
      const show = index % labelEvery === 0 || index === times.length - 1
      return show ? curveLabel(time) : '\u200B'.repeat(index + 1)
    })

    const series = seriesData.map((item, index) => {
      const valueMap = new Map(
        item.points.map((point) => [Number(point.time), Number(point.value ?? 0)])
      )
      return {
        color: seriesColor(index),
        data: times.map((time) => valueMap.get(time) ?? 0),
        name: item.name,
      }
    })

    return { categories, series }
  }, [seriesData])

  return (
    <PageShell title="发电曲线">
      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}
      {notice ? <Alert variant="warning" title="提示" message={notice} /> : null}

      <CardBox p={0} overflow="hidden">
        <XStack width="100%" flexDirection={wide ? 'row' : 'column'}>
          <YStack
            width={wide ? 336 : '100%'}
            p={pad}
            gap={16}
            borderRightWidth={wide ? 1 : 0}
            borderBottomWidth={wide ? 0 : 1}
            borderColor="$borderColor"
          >
            <Text fontSize={16} fontWeight="500" color="$color">
              选择电站
            </Text>

            <AppSelect
              options={stationOptions}
              value=""
              onChange={addStation}
              placeholder="请选择电站"
            />

            {checkedKeys.length > 0 ? (
              <XStack flexWrap="wrap" gap={6} items="center">
                {checkedKeys.map((uuid) => {
                  const name = siteNameMap[uuid] ?? uuid
                  return (
                    <XStack
                      key={uuid}
                      cursor="pointer"
                      aria-label={`移除 ${name}`}
                      onPress={() => removeStation(uuid)}
                      hoverStyle={{ opacity: 0.8 }}
                    >
                      <Tag variant="processing" size="sm">
                        {`${name} ✕`}
                      </Tag>
                    </XStack>
                  )
                })}
                <AppButton size="xs" variant="link" onPress={clearStations}>
                  清空
                </AppButton>
              </XStack>
            ) : null}

            {treeLoading ? (
              <XStack items="center" gap={8}>
                <Spinner size="small" color="$gray9" />
                <Text fontSize={12} color="$gray10">
                  加载中…
                </Text>
              </XStack>
            ) : null}

            <YStack maxH={TREE_MAX_HEIGHT} overflow="scroll" gap={2}>
              {provinces.length === 0 && !treeLoading ? (
                <Text fontSize={13} color="$gray10">
                  暂无可选电站
                </Text>
              ) : null}

              {provinces.map((node) => {
                const open = expanded.includes(node.province)
                const sites = sitesByProvince[node.province]
                return (
                  <YStack key={node.province} gap={2}>
                    <XStack
                      items="center"
                      gap={6}
                      px={4}
                      py={5}
                      rounded={4}
                      cursor="pointer"
                      aria-label={`${open ? '收起' : '展开'} ${node.province}`}
                      onPress={() => toggleProvince(node.province)}
                      hoverStyle={{ bg: '$backgroundHover' }}
                    >
                      <Text fontSize={10} lineHeight={14} color="$gray10">
                        {open ? '▾' : '▸'}
                      </Text>
                      <Text fontSize={14} color="$color" numberOfLines={1}>
                        {`${node.province} ${node.stationNumber}`}
                      </Text>
                    </XStack>

                    {open ? (
                      <YStack gap={2} pl={22}>
                        {sites === undefined ? (
                          <Text fontSize={12} color="$gray10" px={4} py={4}>
                            加载中…
                          </Text>
                        ) : sites.length === 0 ? (
                          <Text fontSize={12} color="$gray10" px={4} py={4}>
                            暂无电站
                          </Text>
                        ) : (
                          sites.map((site) => {
                            const checked = checkedKeys.includes(site.uuid)
                            return (
                              <XStack
                                key={site.uuid}
                                items="center"
                                gap={8}
                                px={4}
                                py={4}
                                rounded={4}
                                hoverStyle={{ bg: '$backgroundHover' }}
                              >
                                <Checkbox
                                  checked={checked}
                                  onChange={() =>
                                    checked ? removeStation(site.uuid) : addStation(site.uuid)
                                  }
                                />
                                <XStack
                                  flex={1}
                                  minW={0}
                                  cursor="pointer"
                                  onPress={() =>
                                    checked ? removeStation(site.uuid) : addStation(site.uuid)
                                  }
                                >
                                  <Text fontSize={13} color="$color" numberOfLines={2}>
                                    {site.name}
                                  </Text>
                                </XStack>
                              </XStack>
                            )
                          })
                        )}
                      </YStack>
                    ) : null}
                  </YStack>
                )
              })}
            </YStack>
          </YStack>

          <YStack flex={1} minW={0} p={pad}>
            <XStack gap={12} flexWrap="wrap" items="center">
              <Text fontSize={14} color="$gray10">
                时间：
              </Text>
              <YStack width={wide ? 180 : '100%'}>
                <DateField value={date} onChange={setDate} placeholder="请选择日期" mode="date" />
              </YStack>
              <AppButton variant="default" onPress={handleReset}>
                重置
              </AppButton>
              <AppButton variant="primary" loading={loading} onPress={() => void handleQuery()}>
                查询
              </AppButton>
            </XStack>

            <YStack mt={20} minH={500} justify="center">
              {loading ? (
                <YStack width="100%" items="center" py={40}>
                  <Spinner size="large" color="$gray9" />
                </YStack>
              ) : chart ? (
                <SimpleAreaChart
                  height={500}
                  series={chart.series}
                  categories={chart.categories}
                />
              ) : (
                <EmptyState text={emptyText} />
              )}
            </YStack>

            <YStack mt={16} gap={5}>
              <Text fontSize={12} color="$gray10">
                1. {TIP_1}
              </Text>
              <Text fontSize={12} color="$gray10">
                2. {TIP_2}
              </Text>
            </YStack>
          </YStack>
        </XStack>
      </CardBox>
    </PageShell>
  )
}
