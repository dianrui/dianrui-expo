import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  getAreaSiteTree,
  getCleaningDailyPage,
  getCleaningPvDetail,
  getCleaningRecommendations,
  getCleaningRegionReport,
  getCleaningSetting,
  getCleaningSiteReport,
  type AreaSiteNode,
  type CleaningDailyRow,
  type CleaningPvGroup,
  type CleaningRegionReport,
  type CleaningSetting,
  type CleaningSiteReport,
} from '@/lib/api/analysis'

function formatDate(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const YESTERDAY = formatDate(new Date(Date.now() - 24 * 60 * 60 * 1000))
const DETAIL_START = formatDate(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '加载失败，请稍后重试'
}

function asNumber(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatNumber(value: unknown, digits = 2) {
  return asNumber(value).toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

function formatPercent(value: unknown) {
  const parsed = asNumber(value)
  const percent = parsed > 0 && parsed <= 1 ? parsed * 100 : parsed
  return `${percent.toFixed(2)}%`
}

function hasChildren(node: AreaSiteNode) {
  return Boolean(node.children && node.children.length > 0)
}

function filterTree(nodes: AreaSiteNode[], keyword: string): AreaSiteNode[] {
  const query = keyword.trim()
  if (!query) return nodes
  const next: AreaSiteNode[] = []
  for (const node of nodes) {
    const children = filterTree(node.children ?? [], query)
    if (node.regionname.includes(query) || children.length > 0) {
      next.push({ ...node, children: children.length ? children : node.children })
    }
  }
  return next
}

type TreeBranchProps = {
  depth: number
  expanded: Set<string>
  forceOpen: boolean
  nodes: AreaSiteNode[]
  onSelect: (node: AreaSiteNode) => void
  onToggle: (uuid: string) => void
  recommended: Set<string>
  selectedUuid?: string
}

function TreeBranch({
  depth,
  expanded,
  forceOpen,
  nodes,
  onSelect,
  onToggle,
  recommended,
  selectedUuid,
}: TreeBranchProps) {
  return (
    <>
      {nodes.map((node) => {
        const children = node.children ?? []
        const branch = children.length > 0
        const open = forceOpen || expanded.has(node.uuid)
        const selected = selectedUuid === node.uuid
        const suggest = recommended.has(node.uuid) || (node.suggestCount ?? 0) > 0

        return (
          <YStack key={node.uuid}>
            <Pressable
              onPress={() => {
                if (branch) onToggle(node.uuid)
                onSelect(node)
              }}
            >
              <XStack
                items="center"
                gap={6}
                py={7}
                pr={8}
                pl={8 + depth * 14}
                rounded={6}
                bg={selected ? '$blue3' : 'transparent'}
                hoverStyle={{ bg: '$backgroundHover' }}
              >
                <Text fontSize={10} color="$gray9" width={10}>
                  {branch ? (open ? '▾' : '▸') : '•'}
                </Text>
                <Text
                  flex={1}
                  minW={0}
                  fontSize={13}
                  color="$color"
                  numberOfLines={1}
                  fontWeight={selected ? '600' : '400'}
                >
                  {node.regionname}
                </Text>
                {suggest ? (
                  <YStack px={6} py={1} rounded={999} bg="$orange3">
                    <Text fontSize={10} color="$orange10">
                      建议
                    </Text>
                  </YStack>
                ) : null}
              </XStack>
            </Pressable>
            {branch && open ? (
              <TreeBranch
                depth={depth + 1}
                expanded={expanded}
                forceOpen={forceOpen}
                nodes={children}
                onSelect={onSelect}
                onToggle={onToggle}
                recommended={recommended}
                selectedUuid={selectedUuid}
              />
            ) : null}
          </YStack>
        )
      })}
    </>
  )
}

function Metric({ label, unit, value }: { label: string; unit?: string; value: string }) {
  return (
    <YStack
      flex={1}
      minW={150}
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={16}
      gap={6}
    >
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <XStack items="baseline" gap={4}>
        <Text fontSize={22} fontWeight="700" color="$color" numberOfLines={1}>
          {value}
        </Text>
        {unit ? (
          <Text fontSize={12} color="$gray10">
            {unit}
          </Text>
        ) : null}
      </XStack>
    </YStack>
  )
}

function ColumnHeader() {
  return (
    <XStack px={12} py={8} gap={8} borderBottomWidth={1} borderColor="$borderColor">
      <Text flex={1.6} minW={0} fontSize={12} color="$gray10">
        日期
      </Text>
      <Text flex={1} fontSize={12} color="$gray10" text="right">
        损失电量
      </Text>
      <Text flex={1} fontSize={12} color="$gray10" text="right">
        污染度
      </Text>
      <Text flex={1} fontSize={12} color="$gray10" text="right">
        达成率
      </Text>
    </XStack>
  )
}

export default function CleaningAnalysisPage() {
  const { width } = useWindowDimensions()
  const wide = width >= 1024
  const { brandColor } = useTemplateConfig()

  const [tree, setTree] = useState<AreaSiteNode[]>([])
  const [recommended, setRecommended] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [keyword, setKeyword] = useState('')
  const [treeLoading, setTreeLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const [selected, setSelected] = useState<null | AreaSiteNode>(null)
  const [selectedKind, setSelectedKind] = useState<'region' | 'station'>('station')
  const [detailLoading, setDetailLoading] = useState(false)
  const [daily, setDaily] = useState<CleaningDailyRow[]>([])
  const [pvGroups, setPvGroups] = useState<CleaningPvGroup[]>([])
  const [setting, setSetting] = useState<CleaningSetting | null>(null)
  const [siteReport, setSiteReport] = useState<CleaningSiteReport | null>(null)
  const [regionReport, setRegionReport] = useState<CleaningRegionReport | null>(null)

  const loadTree = useCallback(async () => {
    setTreeLoading(true)
    setError(null)
    try {
      const [list, recommendations] = await Promise.all([
        getAreaSiteTree({ endDate: YESTERDAY }),
        getCleaningRecommendations({ date: YESTERDAY }).catch(() => ({})),
      ])
      setTree(list ?? [])
      setRecommended(new Set(Object.keys(recommendations ?? {})))
      setExpanded(new Set((list ?? []).map((node) => node.uuid)))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setTreeLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTree()
  }, [loadTree])

  const openStation = useCallback(async (node: AreaSiteNode) => {
    setSelected(node)
    setSelectedKind('station')
    setDetailLoading(true)
    setError(null)
    setDaily([])
    setPvGroups([])
    setSetting(null)
    setSiteReport(null)
    setRegionReport(null)
    try {
      const [dailyResult, pvResult, reportResult, settingResult] = await Promise.allSettled([
        getCleaningDailyPage({
          endDate: YESTERDAY,
          siteUuid: node.uuid,
          startDate: DETAIL_START,
        }),
        getCleaningPvDetail({
          endDate: YESTERDAY,
          siteUuid: node.uuid,
          startDate: YESTERDAY,
        }),
        getCleaningSiteReport({ date: YESTERDAY, siteUuid: node.uuid }),
        getCleaningSetting({ siteUuid: node.uuid }),
      ])

      if (dailyResult.status === 'fulfilled') {
        const rows = (dailyResult.value.data ?? [])
          .map((row) => ({
            ...row,
            countEndTime: row.countEndTime || row.date || '',
          }))
          .sort((a, b) => String(a.countEndTime).localeCompare(String(b.countEndTime)))
        setDaily(rows)
      }
      if (pvResult.status === 'fulfilled') setPvGroups(pvResult.value.data ?? [])
      if (reportResult.status === 'fulfilled') setSiteReport(reportResult.value ?? null)
      if (settingResult.status === 'fulfilled') setSetting(settingResult.value ?? null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setDetailLoading(false)
    }
  }, [])

  const openRegion = useCallback(async (node: AreaSiteNode) => {
    setSelected(node)
    setSelectedKind('region')
    setDetailLoading(true)
    setError(null)
    setDaily([])
    setPvGroups([])
    setSiteReport(null)
    setRegionReport(null)
    const parts = node.pathDesc.split('-')
    try {
      const report = await getCleaningRegionReport({
        city: parts[1],
        date: YESTERDAY,
        province: parts[0] || node.regionname,
      })
      setRegionReport(report ?? null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setDetailLoading(false)
    }
  }, [])

  const handleSelect = useCallback(
    (node: AreaSiteNode) => {
      if (hasChildren(node)) {
        void openRegion(node)
        return
      }
      if (node.path.split('/').length >= 4) void openStation(node)
      else void openRegion(node)
    },
    [openRegion, openStation]
  )

  const handleToggle = useCallback((uuid: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(uuid)) next.delete(uuid)
      else next.add(uuid)
      return next
    })
  }, [])

  const visibleTree = useMemo(() => filterTree(tree, keyword), [keyword, tree])

  const latest = daily.length ? daily[daily.length - 1] : null
  const capacity = asNumber(latest?.installcapacity ?? setting?.installCapacity)
  const lossEnergy = asNumber(latest?.lossEnergyTotal)
  const pollute = asNumber(latest?.pollute)
  const recommendStation =
    Boolean(selected && recommended.has(selected.uuid)) || Boolean(latest?.suggestCleaned)

  const chartRows = daily.slice(-30)
  const chartSeries = [
    {
      name: '损失电量',
      color: brandColor,
      data: chartRows.map((row) => asNumber(row.lossEnergy)),
    },
  ]
  const chartCategories = chartRows.map((row) => row.countEndTime.slice(5))

  const pvSummary = useMemo(
    () =>
      pvGroups
        .map((group) => {
          const values = group.itemList.map((item) => asNumber(item.pollute))
          return {
            count: group.itemList.length,
            maxPollute: Math.max(0, ...values),
            name: group.name,
          }
        })
        .sort((a, b) => b.maxPollute - a.maxPollute)
        .slice(0, 6),
    [pvGroups]
  )

  const reportText =
    siteReport?.generalDiagnosticOutline ||
    siteReport?.diagnosisDetails ||
    siteReport?.review ||
    ''

  const selectedIsStation = selected ? selectedKind === 'station' : false

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="电站清洗分析" />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            电站清洗分析
          </Text>
          <Text fontSize={13} color="$gray10">
            统计日期 {YESTERDAY} · 数据来自 aofeine 运维平台
          </Text>
        </YStack>
        <AppButton variant="outline" size="sm" onPress={() => void loadTree()}>
          刷新
        </AppButton>
      </XStack>

      {error ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$red7"
          bg="$red2"
          px={14}
          py={10}
        >
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      <XStack
        flexDirection={wide ? 'row' : 'column'}
        items="flex-start"
        gap={16}
        width="100%"
      >
        <YStack
          width={wide ? 300 : '100%'}
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={12}
          gap={10}
        >
          <XStack items="center" justify="space-between" gap={8}>
            <Text fontSize={14} fontWeight="600" color="$color">
              选择电站
            </Text>
            <Text fontSize={12} color="$gray10">
              建议 {recommended.size} 个
            </Text>
          </XStack>
          <AppInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索地区 / 电站"
          />
          <ScrollView style={{ maxHeight: wide ? 520 : 300 }}>
            {treeLoading ? (
              <Text fontSize={13} color="$gray10" p={8}>
                加载中…
              </Text>
            ) : visibleTree.length === 0 ? (
              <Text fontSize={13} color="$gray10" p={8}>
                没有匹配的电站
              </Text>
            ) : (
              <TreeBranch
                depth={0}
                expanded={expanded}
                forceOpen={Boolean(keyword.trim())}
                nodes={visibleTree}
                onSelect={handleSelect}
                onToggle={handleToggle}
                recommended={recommended}
                selectedUuid={selected?.uuid}
              />
            )}
          </ScrollView>
        </YStack>

        <YStack flex={1} minW={0} width="100%" gap={16}>
          {!selected ? (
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
                请选择左侧的地区或电站
              </Text>
              <Text fontSize={13} color="$gray10">
                选择电站后查看清洗概览、逐日趋势和组串污染度。
              </Text>
            </YStack>
          ) : selectedIsStation ? (
            <>
              <XStack items="center" gap={10} flexWrap="wrap">
                <Text fontSize={20} fontWeight="600" color="$color">
                  {selected.regionname}
                </Text>
                {recommendStation ? (
                  <YStack px={8} py={2} rounded={999} bg="$orange3">
                    <Text fontSize={11} color="$orange10">
                      建议清洗
                    </Text>
                  </YStack>
                ) : null}
                <Text fontSize={12} color="$gray10">
                  {selected.pathDesc}
                </Text>
              </XStack>

              <XStack flexWrap="wrap" gap={12} width="100%">
                <Metric label="装机容量" unit="kW" value={formatNumber(capacity)} />
                <Metric label="累计损失电量" unit="kWh" value={formatNumber(lossEnergy)} />
                <Metric label="污染度" value={formatPercent(pollute)} />
                <Metric
                  label="度电单价"
                  unit="元"
                  value={formatNumber(setting?.priceEnergy ?? latest?.priceEnergy)}
                />
              </XStack>

              <YStack
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                p={18}
                gap={12}
              >
                <XStack justify="space-between" items="center" gap={8}>
                  <Text fontSize={15} fontWeight="600" color="$color">
                    逐日损失电量
                  </Text>
                  <Text fontSize={12} color="$gray10">
                    最近 {chartRows.length} 天
                  </Text>
                </XStack>
                {detailLoading ? (
                  <Text fontSize={13} color="$gray10">
                    加载中…
                  </Text>
                ) : chartRows.length ? (
                  <SimpleAreaChart
                    series={chartSeries}
                    categories={chartCategories}
                    height={240}
                  />
                ) : (
                  <Text fontSize={13} color="$gray10">
                    该电站暂无可用的逐日数据。
                  </Text>
                )}
              </YStack>

              <YStack
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                overflow="hidden"
              >
                <XStack px={14} py={12} justify="space-between" items="center">
                  <Text fontSize={15} fontWeight="600" color="$color">
                    最近逐日明细
                  </Text>
                  <Text fontSize={12} color="$gray10">
                    共 {daily.length} 天
                  </Text>
                </XStack>
                <ColumnHeader />
                {daily.slice(-7).reverse().map((row) => (
                  <XStack
                    key={`${row.id}-${row.countEndTime}`}
                    px={12}
                    py={9}
                    gap={8}
                    borderBottomWidth={1}
                    borderColor="$borderColor"
                  >
                    <Text flex={1.6} minW={0} fontSize={13} color="$color">
                      {row.countEndTime}
                    </Text>
                    <Text flex={1} fontSize={13} color="$color" text="right">
                      {formatNumber(row.lossEnergy)}
                    </Text>
                    <Text flex={1} fontSize={13} color="$color" text="right">
                      {formatPercent(row.pollute)}
                    </Text>
                    <Text flex={1} fontSize={13} color="$color" text="right">
                      {row.achievementRate ? Number(row.achievementRate).toFixed(2) : '-'}
                    </Text>
                  </XStack>
                ))}
                {daily.length === 0 ? (
                  <Text fontSize={13} color="$gray10" p={14}>
                    暂无逐日明细。
                  </Text>
                ) : null}
              </YStack>

              <YStack
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                p={18}
                gap={12}
              >
                <XStack justify="space-between" items="center" gap={8}>
                  <Text fontSize={15} fontWeight="600" color="$color">
                    组串污染度 · 按逆变器
                  </Text>
                  <Text fontSize={12} color="$gray10">
                    {pvGroups.length} 台逆变器
                  </Text>
                </XStack>
                {pvSummary.length ? (
                  pvSummary.map((group) => (
                    <XStack
                      key={group.name}
                      justify="space-between"
                      items="center"
                      gap={10}
                      borderTopWidth={1}
                      borderColor="$borderColor"
                      pt={10}
                    >
                      <Text flex={1} minW={0} fontSize={13} color="$color" numberOfLines={1}>
                        {group.name}
                      </Text>
                      <Text fontSize={12} color="$gray10">
                        {group.count} 串
                      </Text>
                      <Text fontSize={13} fontWeight="600" color="$orange10">
                        最高 {formatPercent(group.maxPollute)}
                      </Text>
                    </XStack>
                  ))
                ) : (
                  <Text fontSize={13} color="$gray10">
                    暂无组串污染度数据。
                  </Text>
                )}
              </YStack>

              <YStack
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                p={18}
                gap={10}
              >
                <Text fontSize={15} fontWeight="600" color="$color">
                  AI 清洗建议
                </Text>
                <Text fontSize={12} color="$gray10">
                  内容由 AI 生成，仅供参考。
                </Text>
                <Text fontSize={13} color="$color" lineHeight={22}>
                  {reportText || '暂无该电站的 AI 清洗报告。'}
                </Text>
              </YStack>
            </>
          ) : (
            <>
              <XStack items="center" gap={10} flexWrap="wrap">
                <Text fontSize={20} fontWeight="600" color="$color">
                  {selected.regionname}
                </Text>
                <Text fontSize={12} color="$gray10">
                  {selected.pathDesc}
                </Text>
              </XStack>

              <XStack flexWrap="wrap" gap={12} width="100%">
                <Metric label="装机容量" unit="kW" value={formatNumber(regionReport?.capacity)} />
                <Metric label="发电量" unit="kWh" value={formatNumber(regionReport?.energy)} />
                <Metric
                  label="清洗收益"
                  unit="kWh"
                  value={formatNumber(regionReport?.profitEnergy)}
                />
                <Metric label="清洗成本" unit="元" value={formatNumber(regionReport?.cost)} />
              </XStack>

              <YStack
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                p={18}
                gap={10}
              >
                <Text fontSize={15} fontWeight="600" color="$color">
                  地区综合诊断
                </Text>
                <Text fontSize={13} color="$color" lineHeight={22}>
                  {regionReport?.generalDiagnosticOutline || '暂无该地区的综合诊断报告。'}
                </Text>
              </YStack>

              <YStack
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                overflow="hidden"
              >
                <Text fontSize={15} fontWeight="600" color="$color" p={14}>
                  清洗建议清单
                </Text>
                {(regionReport?.items ?? []).slice(0, 12).map((item, index) => (
                  <XStack
                    key={`${item.siteName}-${index}`}
                    px={14}
                    py={10}
                    gap={10}
                    borderTopWidth={1}
                    borderColor="$borderColor"
                  >
                    <Text flex={1.4} minW={0} fontSize={13} color="$color" numberOfLines={1}>
                      {item.siteName}
                    </Text>
                    <Text flex={1} fontSize={12} color="$gray10" text="right">
                      {formatNumber(item.capacity)} kW
                    </Text>
                    <Text flex={1} fontSize={12} color="$gray10" text="right">
                      收益 {formatNumber(item.profitEnergy)}
                    </Text>
                  </XStack>
                ))}
                {(regionReport?.items ?? []).length === 0 ? (
                  <Text fontSize={13} color="$gray10" p={14}>
                    暂无清洗建议清单。
                  </Text>
                ) : null}
              </YStack>
            </>
          )}
        </YStack>
      </XStack>
    </YStack>
  )
}
