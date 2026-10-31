import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Pressable,
  ScrollView,
  Text as RNText,
  useWindowDimensions,
  View,
} from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  getAllSites,
  getInspectionTypeTree,
  getWorkOrderTimeline,
  type TimelineDictNode,
  type TimelineEvent,
  type TimelineGroup,
  type TimelineSite,
} from '@/lib/api/work-order-timeline'

/** 每页事件数（与源站每次追加的条数一致） */
const PAGE_SIZE = 8
/** 摘要超过 90 字折叠 */
const SUMMARY_LIMIT = 90

const TYPE_LABELS: Record<string, string> = {
  ALARM_LOSS_ORDER: '告警消缺单',
  INSPECTION_ORDER: '巡检单',
  STRING_UPHOLD_ORDER: '组串维护单',
}

const STATE_LABELS: Record<string, string> = {
  Complete: '已完成',
  PendingAudit: '待审核',
  Processing: '处理中',
  Unstarted: '未开始',
}

const AUDIT_LABELS: Record<string, string> = {
  NotAudit: '未审核',
  NotPass: '审核不通过',
  Pass: '审核通过',
  PendingAudit: '待审核',
}

const TYPE_COLORS: Record<string, string> = {
  ALARM_LOSS_ORDER: '#ff4d4f',
  INSPECTION_ORDER: '#1677ff',
  STRING_UPHOLD_ORDER: '#722ed1',
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 本年 1 月 1 日（源站默认的派单开始时间） */
function startOfYear() {
  return `${new Date().getFullYear()}-01-01`
}

/** 校验并规范化 YYYY-MM-DD；非法输入返回 null */
function normalizeDateInput(value: string): null | string {
  const text = value.trim()
  const matched = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text)
  if (!matched) return null
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const parsed = new Date(year, month - 1, day)
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null
  }
  return `${year}-${pad(month)}-${pad(day)}`
}

/** 解析后端时间（支持 YYYY-MM-DD、YYYY-MM-DD HH:mm:ss、ISO、时间戳） */
function parseTimestamp(value?: null | string): null | number {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  if (/^\d{10,13}$/.test(text)) {
    const numeric = Number(text)
    const millis = text.length <= 10 ? numeric * 1000 : numeric
    return Number.isFinite(millis) ? millis : null
  }
  const iso = text.includes('T') ? text : text.replace(' ', 'T')
  const parsed = Date.parse(iso)
  if (Number.isFinite(parsed)) return parsed
  const fallback = Date.parse(text)
  return Number.isFinite(fallback) ? fallback : null
}

/** 事件日期键（YYYY-MM-DD）：直接取日期前缀，避免时区偏移 */
function toDateKey(value?: null | string): string {
  if (value === null || value === undefined) return '-'
  const text = String(value).trim()
  if (!text) return '-'
  const matched = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(text)
  if (matched) {
    return `${matched[1]}-${pad(Number(matched[2]))}-${pad(Number(matched[3]))}`
  }
  const parsed = parseTimestamp(text)
  if (parsed === null) return '-'
  const date = new Date(parsed)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function formatMonthDay(key: string) {
  const parts = key.split('-')
  return parts.length === 3 ? `${parts[1]}.${parts[2]}` : '-'
}

function formatYear(key: string) {
  const parts = key.split('-')
  return parts.length === 3 ? parts[0] : '-'
}

/**
 * 展平分组并按「派单开始时间」过滤、按日期倒序排列（与源站一致）：
 * 只保留派单时间不早于所选日期的当天 0 点的事件。
 */
function flattenTimeline(groups: TimelineGroup[], day: string) {
  const dayStart = Date.parse(`${day}T00:00:00`)
  const events: TimelineEvent[] = []

  for (const group of groups) {
    for (const event of group.events ?? []) {
      const date = group.date || event.date
      const time = parseTimestamp(event.appointTime || date)
      if (time === null || !Number.isFinite(dayStart) || time < dayStart) continue
      events.push({ ...event, date })
    }
  }

  events.sort((left, right) => {
    const byDate =
      (parseTimestamp(right.date) ?? 0) - (parseTimestamp(left.date) ?? 0)
    if (byDate !== 0) return byDate
    return (
      (parseTimestamp(right.appointTime) ?? 0) -
      (parseTimestamp(left.appointTime) ?? 0)
    )
  })

  return events
}

function normalizeAudit(code?: null | string) {
  switch (String(code ?? '').replace(/_/g, '').toUpperCase()) {
    case 'NOTAUDIT': {
      return 'NotAudit'
    }
    case 'NOTPASS': {
      return 'NotPass'
    }
    case 'PASS': {
      return 'Pass'
    }
    case 'PENDINGAUDIT': {
      return 'PendingAudit'
    }
    default: {
      return ''
    }
  }
}

function typeLabel(event: TimelineEvent) {
  const label = TYPE_LABELS[event.workOrderType]
  if (label) return label
  return event.workOrderTypeDesc || event.workOrderType || '-'
}

/** 卡片左侧色条 / 类型标签色（描述里的中文优先，与源站一致） */
function typeAccent(event: TimelineEvent) {
  const desc = event.workOrderTypeDesc ?? ''
  if (desc.includes('告警')) return TYPE_COLORS.ALARM_LOSS_ORDER
  if (desc.includes('巡检')) return TYPE_COLORS.INSPECTION_ORDER
  if (desc.includes('组串')) return TYPE_COLORS.STRING_UPHOLD_ORDER
  return TYPE_COLORS[event.workOrderType] || '#8c8c8c'
}

function isInspection(event: TimelineEvent) {
  return (
    event.workOrderType === 'INSPECTION_ORDER' ||
    (event.workOrderTypeDesc ?? '').includes('巡检')
  )
}

function inspectionLabel(
  event: TimelineEvent,
  inspectionTypeMap: Record<string, string>
) {
  const code = event.inspectionType
  if (!code) return '-'
  return inspectionTypeMap[code] ?? event.inspectionTypeDesc ?? code
}

function stateText(event: TimelineEvent) {
  const label = STATE_LABELS[event.workOrderState]
  if (label) return label
  return event.workOrderStateDesc || event.workOrderState || ''
}

function auditText(event: TimelineEvent) {
  const label = AUDIT_LABELS[normalizeAudit(event.workOrderAudit)]
  if (label) return label
  return event.workOrderAuditDesc || ''
}

/** 已完成展示审核结果，其余展示工单状态（与源站一致） */
function ribbonText(event: TimelineEvent) {
  const completed =
    event.workOrderState === 'Complete' ||
    event.workOrderStateDesc === '已完成'
  if (!completed) return stateText(event)
  return auditText(event) || stateText(event)
}

function ribbonColor(text: string) {
  if (!text) return '#1677ff'
  if (text.includes('审核通过') || text.includes('完成')) return '#52c41a'
  if (text.includes('处理') || text.includes('进行')) return '#1677ff'
  if (
    text.includes('审核不通过') ||
    text.includes('取消') ||
    text.includes('驳回') ||
    text.includes('失败')
  ) {
    return '#ff4d4f'
  }
  if (text.includes('待') || text.includes('未开始') || text.includes('延期')) {
    return '#faad14'
  }
  return '#1677ff'
}

/** 递归展开巡检项目字典树，得到 code → 名称 */
function flattenDict(
  node: TimelineDictNode,
  target: Record<string, string>
): Record<string, string> {
  for (const child of node.children ?? []) {
    if (child.code && child.desc) target[child.code] = child.desc
    flattenDict(child, target)
  }
  return target
}

function EmptyCard({ hint, title }: { hint?: string; title: string }) {
  return (
    <YStack
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={28}
      items="center"
      gap={6}
    >
      <Text fontSize={14} color="$gray11" text="center">
        {title}
      </Text>
      {hint ? (
        <Text fontSize={12} color="$gray10" text="center">
          {hint}
        </Text>
      ) : null}
    </YStack>
  )
}

function EventCard({
  event,
  inspectionTypeMap,
  isLast,
}: {
  event: TimelineEvent
  inspectionTypeMap: Record<string, string>
  isLast: boolean
}) {
  const { width } = useWindowDimensions()
  const compact = width < 600
  const [expanded, setExpanded] = useState(false)
  const accent = typeAccent(event)
  const summary = event.remarkPrompt?.trim() || '-'
  const collapsible = summary.length > SUMMARY_LIMIT
  const visibleSummary =
    collapsible && !expanded
      ? `${summary.slice(0, SUMMARY_LIMIT)}...`
      : summary
  const inspection = isInspection(event)
  const ribbon = ribbonText(event)

  return (
    <YStack
      rounded={8}
      borderWidth={1}
      borderColor="$borderColor"
      borderLeftWidth={4}
      borderLeftColor={accent as any}
      bg="$backgroundStrong"
      px={compact ? 12 : 16}
      py={compact ? 12 : 14}
      pr={compact ? 44 : 56}
      mb={isLast ? 0 : 12}
      overflow="hidden"
      position="relative"
    >
      <Text fontSize={15} fontWeight="600" color="$color" numberOfLines={2}>
        {display(event.workOrderName)}
      </Text>

      <XStack flexWrap="wrap" gap={12} mt={8}>
        <Text fontSize={12} color="$gray11">
          负责人：{display(event.responsiblePerson)}
        </Text>
        <XStack gap={4} items="center">
          <Text fontSize={12} color="$gray11">
            工单类型：
          </Text>
          <YStack px={6} py={1} rounded={4} bg={`${accent}1f` as any}>
            <Text fontSize={11} color={accent as any}>
              {typeLabel(event)}
            </Text>
          </YStack>
        </XStack>
        {inspection ? (
          <Text fontSize={12} color="$gray11">
            巡检类型：{inspectionLabel(event, inspectionTypeMap)}
          </Text>
        ) : null}
      </XStack>

      <XStack mt={8} gap={8} items="flex-end" flexWrap="wrap">
        <Text
          flex={1}
          minW={0}
          fontSize={12}
          color="$color"
          numberOfLines={expanded ? undefined : 3}
        >
          摘要：{visibleSummary}
        </Text>
        {collapsible ? (
          <Pressable onPress={() => setExpanded((value) => !value)}>
            <Text fontSize={12} color="$blue10">
              {expanded ? '收起' : '展开全文'}
            </Text>
          </Pressable>
        ) : null}
      </XStack>

      {ribbon ? (
        <View
          pointerEvents="none"
          style={{
            alignItems: 'center',
            backgroundColor: ribbonColor(ribbon),
            height: 24,
            justifyContent: 'center',
            position: 'absolute',
            right: -32,
            top: 8,
            transform: [{ rotate: '45deg' }],
            width: 110,
          }}
        >
          <RNText
            numberOfLines={1}
            style={{ color: '#ffffff', fontSize: 10, fontWeight: '600' }}
          >
            {ribbon}
          </RNText>
        </View>
      ) : null}
    </YStack>
  )
}

export default function WorkOrderTimelinePage() {
  const { width } = useWindowDimensions()
  const wide = width >= 760

  const [sites, setSites] = useState<TimelineSite[]>([])
  const [siteUuid, setSiteUuid] = useState('')
  const [siteKeyword, setSiteKeyword] = useState('')
  const [sitePanelOpen, setSitePanelOpen] = useState(false)
  const [sitesLoading, setSitesLoading] = useState(true)
  const [sitesError, setSitesError] = useState<null | string>(null)
  const [date, setDate] = useState(startOfYear)
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [inspectionTypeMap, setInspectionTypeMap] = useState<
    Record<string, string>
  >({})
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const loadTimeline = useCallback(async (nextSite: string, nextDate: string) => {
    if (!nextSite) {
      setEvents([])
      setPage(1)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const body = await getWorkOrderTimeline({
        current: 1,
        date: nextDate,
        pageSize: 9999,
        siteUuid: nextSite,
      })
      const groups = Array.isArray(body.data) ? body.data : []
      setEvents(flattenTimeline(groups, nextDate))
      setPage(1)
    } catch (err) {
      setEvents([])
      setPage(1)
      setError(`获取工单时间线失败：${errorMessage(err)}`)
    } finally {
      setLoading(false)
    }
  }, [])

  const loadSites = useCallback(async () => {
    setSitesLoading(true)
    setSitesError(null)
    try {
      const list = await getAllSites()
      const nextSites = Array.isArray(list) ? list : []
      setSites(nextSites)
      return nextSites
    } catch (err) {
      setSites([])
      setSitesError(errorMessage(err))
      return []
    } finally {
      setSitesLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const list = await loadSites()
      if (cancelled) return
      const first = list[0]?.siteUuid ?? ''
      if (!first) {
        setLoading(false)
        return
      }
      setSiteUuid(first)
      await loadTimeline(first, startOfYear())
    })()
    return () => {
      cancelled = true
    }
  }, [loadSites, loadTimeline])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const tree = await getInspectionTypeTree()
        if (!cancelled) {
          setInspectionTypeMap(tree ? flattenDict(tree, {}) : {})
        }
      } catch {
        if (!cancelled) setInspectionTypeMap({})
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const selectedSite = useMemo(
    () => sites.find((site) => site.siteUuid === siteUuid) ?? null,
    [siteUuid, sites]
  )

  const filteredSites = useMemo(() => {
    const query = siteKeyword.trim().toLowerCase()
    const list = query
      ? sites.filter((site) => (site.siteName ?? '').toLowerCase().includes(query))
      : sites
    return list.slice(0, 80)
  }, [siteKeyword, sites])

  const pages = Math.max(1, Math.ceil(events.length / PAGE_SIZE))

  const pagedEvents = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return events.slice(start, start + PAGE_SIZE)
  }, [events, page])

  const groups = useMemo(() => {
    const grouped = new Map<string, TimelineEvent[]>()
    for (const event of pagedEvents) {
      const key = toDateKey(event.date || event.appointTime)
      const bucket = grouped.get(key)
      if (bucket) bucket.push(event)
      else grouped.set(key, [event])
    }
    return [...grouped.entries()].map(([groupDate, items]) => ({
      date: groupDate,
      items,
    }))
  }, [pagedEvents])

  const handleQuery = useCallback(() => {
    const normalized = normalizeDateInput(date)
    if (!normalized) {
      setError('派单开始时间格式不正确，请使用 YYYY-MM-DD')
      return
    }
    const nextSite = siteUuid || sites[0]?.siteUuid || ''
    if (!nextSite) {
      setError('请先选择电站后再查询')
      return
    }
    setDate(normalized)
    setSiteUuid(nextSite)
    setSitePanelOpen(false)
    void loadTimeline(nextSite, normalized)
  }, [date, loadTimeline, siteUuid, sites])

  const handleReset = useCallback(() => {
    const day = startOfYear()
    const first = sites[0]?.siteUuid ?? ''
    setDate(day)
    setSiteKeyword('')
    setSitePanelOpen(false)
    setSiteUuid(first)
    setError(null)
    if (!first) {
      setEvents([])
      setPage(1)
      setLoading(false)
      return
    }
    void loadTimeline(first, day)
  }, [loadTimeline, sites])

  const retrySites = useCallback(async () => {
    const list = await loadSites()
    const first = list[0]?.siteUuid ?? ''
    if (!first) {
      setLoading(false)
      return
    }
    setSiteUuid(first)
    await loadTimeline(first, normalizeDateInput(date) ?? startOfYear())
  }, [date, loadSites, loadTimeline])

  const siteLabel =
    selectedSite?.siteName ?? (siteUuid ? '已选电站' : '请选择电站')

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="工单时间线" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          工单时间线
        </Text>
        <Text fontSize={13} color="$gray10">
          {selectedSite ? `${selectedSite.siteName} · ` : ''}共 {events.length} 条 ·
          数据来自 aofeine 工单服务
        </Text>
        <Text fontSize={12} color="$gray10">
          按派单日期倒序聚合工单事件，默认从本年初开始查询。
        </Text>
      </YStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={12}
      >
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={240} gap={6}>
            <Text fontSize={12} color="$gray10">
              电站
            </Text>
            <Pressable
              disabled={sitesLoading || sites.length === 0}
              onPress={() => setSitePanelOpen((open) => !open)}
            >
              <XStack
                px={12}
                py={10}
                rounded={8}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$background"
                justify="space-between"
                items="center"
                gap={8}
                opacity={sitesLoading || sites.length === 0 ? 0.6 : 1}
              >
                <Text
                  flex={1}
                  minW={0}
                  fontSize={13}
                  color={selectedSite ? '$color' : '$gray10'}
                  numberOfLines={1}
                >
                  {sitesLoading ? '电站加载中…' : siteLabel}
                </Text>
                <Text fontSize={11} color="$gray10">
                  ▾
                </Text>
              </XStack>
            </Pressable>

            {sitePanelOpen ? (
              <YStack
                borderWidth={1}
                borderColor="$borderColor"
                rounded={8}
                bg="$background"
                p={8}
                gap={8}
              >
                <AppInput
                  value={siteKeyword}
                  onChangeText={setSiteKeyword}
                  placeholder="搜索电站名称"
                />
                <ScrollView style={{ maxHeight: 200 }}>
                  {filteredSites.map((site) => {
                    const active = site.siteUuid === siteUuid
                    return (
                      <Pressable
                        key={site.siteUuid}
                        onPress={() => {
                          setSiteUuid(site.siteUuid)
                          setSitePanelOpen(false)
                          setSiteKeyword('')
                        }}
                      >
                        <XStack
                          px={8}
                          py={8}
                          rounded={6}
                          bg={active ? '$blue3' : 'transparent'}
                        >
                          <Text
                            fontSize={12}
                            color="$color"
                            fontWeight={active ? '600' : '400'}
                            numberOfLines={1}
                          >
                            {display(site.siteName)}
                          </Text>
                        </XStack>
                      </Pressable>
                    )
                  })}
                  {filteredSites.length === 0 ? (
                    <Text fontSize={12} color="$gray10" p={6}>
                      没有匹配的电站
                    </Text>
                  ) : null}
                </ScrollView>
              </YStack>
            ) : null}
          </YStack>

          <YStack width={wide ? 200 : '100%'} gap={6}>
            <Text fontSize={12} color="$gray10">
              派单开始时间
            </Text>
            <AppInput
              value={date}
              onChangeText={setDate}
              placeholder="YYYY-MM-DD"
            />
          </YStack>

          <XStack gap={8}>
            <AppButton
              size="sm"
              disabled={loading || sitesLoading}
              onPress={handleQuery}
            >
              查询
            </AppButton>
            <AppButton
              size="sm"
              variant="outline"
              disabled={loading || sitesLoading}
              onPress={handleReset}
            >
              重置
            </AppButton>
          </XStack>
        </XStack>
      </YStack>

      {sitesError ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$red7"
          bg="$red2"
          px={14}
          py={10}
          gap={8}
        >
          <Text fontSize={13} color="$red10">
            电站列表加载失败：{sitesError}
          </Text>
          <XStack>
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => void retrySites()}
            >
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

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

      {error || sitesError ? null : loading || sitesLoading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : !siteUuid ? (
        <EmptyCard
          title="暂无可选电站"
          hint="当前账号没有返回可见电站，无法查询工单时间线。可稍后重试。"
        />
      ) : events.length === 0 ? (
        <EmptyCard
          title="暂无工单事件"
          hint={`${selectedSite?.siteName ?? '所选电站'} 自 ${date} 起没有派单记录，可更换电站或调整派单开始时间后重新查询。`}
        />
      ) : (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={16}
        >
          {groups.map((group, groupIndex) => {
            const lastGroup = groupIndex === groups.length - 1
            return (
              <XStack
                key={`${group.date}-${groupIndex}`}
                items="stretch"
                pb={lastGroup ? 0 : 28}
              >
                <YStack
                  width={wide ? 72 : 56}
                  items="flex-end"
                  pr={6}
                  gap={4}
                >
                  <Text
                    fontSize={wide ? 16 : 14}
                    fontWeight="700"
                    color="$blue10"
                  >
                    {formatMonthDay(group.date)}
                  </Text>
                  <Text fontSize={11} color="$gray10">
                    {formatYear(group.date)}
                  </Text>
                </YStack>

                <YStack
                  width={wide ? 30 : 20}
                  items="center"
                  position="relative"
                >
                  {lastGroup ? null : (
                    <YStack
                      position="absolute"
                      t={18}
                      b={-28}
                      width={1}
                      bg="$borderColor"
                    />
                  )}
                  <YStack
                    mt={6}
                    width={10}
                    height={10}
                    rounded={999}
                    borderWidth={2}
                    borderColor="$blue9"
                    bg="$background"
                  />
                </YStack>

                <YStack flex={1} minW={0} gap={12}>
                  {group.items.map((event, eventIndex) => (
                    <EventCard
                      key={
                        event.id !== undefined && event.id !== null
                          ? String(event.id)
                          : `${group.date}-${eventIndex}`
                      }
                      event={event}
                      inspectionTypeMap={inspectionTypeMap}
                      isLast={eventIndex === group.items.length - 1}
                    />
                  ))}
                </YStack>
              </XStack>
            )
          })}
        </YStack>
      )}

      {!loading && events.length > 0 ? (
        <TablePager
          loading={loading}
          onNext={() => setPage((value) => Math.min(pages, value + 1))}
          onPrev={() => setPage((value) => Math.max(1, value - 1))}
          page={page}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={events.length}
        />
      ) : null}
    </YStack>
  )
}
