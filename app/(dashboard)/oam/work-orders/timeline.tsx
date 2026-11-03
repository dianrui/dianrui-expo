import { useCallback, useEffect, useMemo, useState } from 'react'
import { useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { CardBox, FilterCard, FilterGrid, FilterRow } from '@/components/kit/TableShell'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { AppSelect } from '@/components/form/Select'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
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

/** 卡片左侧色条：全部走主题 token，不写死 hex（对应源站 TYPE_COLOR） */
const TYPE_ACCENTS: Record<string, string> = {
  ALARM_LOSS_ORDER: '$red9',
  INSPECTION_ORDER: '$blue9',
  STRING_UPHOLD_ORDER: '$purple9',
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

/** 卡片左侧色条（描述里的中文优先，与源站一致） */
function typeAccent(event: TimelineEvent) {
  const desc = event.workOrderTypeDesc ?? ''
  if (desc.includes('告警')) return TYPE_ACCENTS.ALARM_LOSS_ORDER
  if (desc.includes('巡检')) return TYPE_ACCENTS.INSPECTION_ORDER
  if (desc.includes('组串')) return TYPE_ACCENTS.STRING_UPHOLD_ORDER
  return TYPE_ACCENTS[event.workOrderType] || '$gray8'
}

/** 工单类型 Tag 变体（替代源站的彩色 Tag，颜色走主题 token） */
function typeVariant(event: TimelineEvent): TagVariant {
  const desc = event.workOrderTypeDesc ?? ''
  if (event.workOrderType === 'ALARM_LOSS_ORDER' || desc.includes('告警')) return 'error'
  if (event.workOrderType === 'INSPECTION_ORDER' || desc.includes('巡检')) {
    return 'processing'
  }
  return 'default'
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

/** 状态 Tag 变体：success / processing / error / warning（对应源站 ribbon 配色） */
function ribbonVariant(text: string): TagVariant {
  if (!text) return 'processing'
  if (text.includes('审核通过') || text.includes('完成')) return 'success'
  if (text.includes('处理') || text.includes('进行')) return 'processing'
  if (
    text.includes('审核不通过') ||
    text.includes('取消') ||
    text.includes('驳回') ||
    text.includes('失败')
  ) {
    return 'error'
  }
  if (text.includes('待') || text.includes('未开始') || text.includes('延期')) {
    return 'warning'
  }
  return 'processing'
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

function EventCard({
  event,
  inspectionTypeMap,
  isLast,
  compact,
}: {
  event: TimelineEvent
  inspectionTypeMap: Record<string, string>
  isLast: boolean
  compact: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const accent = typeAccent(event)
  const summary = event.remarkPrompt?.trim() || '-'
  const collapsible = summary.length > SUMMARY_LIMIT
  const visibleSummary =
    collapsible && !expanded ? `${summary.slice(0, SUMMARY_LIMIT)}...` : summary
  const inspection = isInspection(event)
  const ribbon = ribbonText(event)

  return (
    <CardBox
      px={compact ? 12 : 16}
      py={compact ? 12 : 14}
      mb={isLast ? 0 : 12}
      rounded={8}
      borderLeftWidth={4}
      borderLeftColor={accent as any}
    >
      <XStack items="center" justify="space-between" gap={12} mb={10}>
        <Text flex={1} minW={0} fontSize={15} fontWeight="600" color="$color" numberOfLines={2}>
          {display(event.workOrderName)}
        </Text>
        {ribbon ? (
          <Tag variant={ribbonVariant(ribbon)} size="sm">
            {ribbon}
          </Tag>
        ) : null}
      </XStack>

      <XStack flexWrap="wrap" columnGap={28} rowGap={8} mb={8} items="center">
        <Text fontSize={14} color="$gray11">
          负责人：{display(event.responsiblePerson)}
        </Text>
        <XStack items="center" gap={4} flexWrap="wrap">
          <Text fontSize={14} color="$gray11">
            工单类型：
          </Text>
          <Tag variant={typeVariant(event)} size="sm">
            {typeLabel(event)}
          </Tag>
        </XStack>
        {inspection ? (
          <Text fontSize={14} color="$gray11">
            巡检类型：{inspectionLabel(event, inspectionTypeMap)}
          </Text>
        ) : null}
      </XStack>

      <XStack items="flex-start" gap={8}>
        <Text
          flex={1}
          minW={0}
          fontSize={14}
          color="$color"
          numberOfLines={expanded ? undefined : 3}
        >
          摘要：{visibleSummary}
        </Text>
        {collapsible ? (
          <AppButton
            size="xs"
            variant="link"
            onPress={() => setExpanded((value) => !value)}
          >
            {expanded ? '收起' : '展开全文'}
          </AppButton>
        ) : null}
      </XStack>
    </CardBox>
  )
}

export default function WorkOrderTimelinePage() {
  const { width } = useWindowDimensions()
  const compact = width < 600
  const { brandColor } = useTemplateConfig()

  const [sites, setSites] = useState<TimelineSite[]>([])
  const [siteUuid, setSiteUuid] = useState('')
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

  const siteOptions = useMemo(
    () =>
      sites.map((site) => ({
        label: display(site.siteName, '未命名电站'),
        value: site.siteUuid,
      })),
    [sites]
  )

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
    void loadTimeline(nextSite, normalized)
  }, [date, loadTimeline, siteUuid, sites])

  const handleReset = useCallback(() => {
    const day = startOfYear()
    const first = sites[0]?.siteUuid ?? ''
    setDate(day)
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

  const loadingView = loading || sitesLoading

  return (
    <PageShell title="工单时间线">
      <FilterCard
        actions={
          <>
            <AppButton
              variant="default"
              disabled={loadingView}
              onPress={handleReset}
            >
              重置
            </AppButton>
            <AppButton
              variant="primary"
              disabled={loadingView}
              onPress={handleQuery}
            >
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="电站">
            <AppSelect
              options={siteOptions}
              value={siteUuid}
              onChange={setSiteUuid}
              placeholder="请选择电站"
              allowClear
              disabled={sitesLoading || siteOptions.length === 0}
            />
          </FilterRow>
          <FilterRow label="派单开始时间">
            <DateField
              value={date}
              onChange={setDate}
              mode="date"
              placeholder="请选择日期"
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      {sitesError ? (
        <YStack gap={8}>
          <Alert
            variant="error"
            title="电站列表加载失败"
            message={sitesError}
          />
          <XStack>
            <AppButton
              size="sm"
              variant="default"
              onPress={() => void retrySites()}
            >
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      { error ? <ErrorState title="查询失败" message={error} /> : null }

      {loadingView ? (
        <CardBox p={compact ? 16 : 24} items="center" py={48} flatOnPhone>
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : error ? null : !siteUuid ? (
        <CardBox p={compact ? 16 : 24} flatOnPhone>
          <EmptyState
            text={sites.length > 0 ? '请选择电站后查询' : '暂无可选电站'}
          />
        </CardBox>
      ) : events.length === 0 ? (
        <CardBox p={compact ? 16 : 24} flatOnPhone>
          <EmptyState
            text={
              selectedSite ? `${selectedSite.siteName} 暂无数据` : '暂无数据'
            }
          />
        </CardBox>
      ) : (
        <CardBox p={compact ? 16 : 24} flatOnPhone>
          {groups.map((group, groupIndex) => {
            const lastGroup = groupIndex === groups.length - 1
            return (
              <XStack
                key={`${group.date}-${groupIndex}`}
                items="flex-start"
                pb={lastGroup ? 0 : 28}
              >
                <YStack
                  width={compact ? 56 : 88}
                  items="flex-end"
                  pr={compact ? 4 : 16}
                  gap={4}
                >
                  <Text fontSize={16} fontWeight="700" color={brandColor as any}>
                    {formatMonthDay(group.date)}
                  </Text>
                  <Text fontSize={12} color="$gray10">
                    {formatYear(group.date)}
                  </Text>
                </YStack>

                <YStack
                  width={compact ? 20 : 30}
                  self="stretch"
                  items="center"
                  position="relative"
                >
                  {lastGroup ? null : (
                    <YStack
                      position="absolute"
                      t={18}
                      b={-28}
                      width={1}
                      bg={brandColor as any}
                      opacity={0.25}
                    />
                  )}
                  <YStack
                    mt={5}
                    width={10}
                    height={10}
                    rounded={999}
                    borderWidth={2}
                    borderColor={brandColor as any}
                    bg="$backgroundStrong"
                    z={1}
                  />
                </YStack>

                <YStack flex={1} minW={0} gap={12}>
                  {group.items.map((event, eventIndex) => (
                    <EventCard
                      key={`${event.id ?? 'event'}-${group.date}-${eventIndex}`}
                      event={event}
                      inspectionTypeMap={inspectionTypeMap}
                      compact={compact}
                      isLast={eventIndex === group.items.length - 1}
                    />
                  ))}
                </YStack>
              </XStack>
            )
          })}
        </CardBox>
      )}

      {!loadingView && !error && events.length > 0 ? (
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
    </PageShell>
  )
}
