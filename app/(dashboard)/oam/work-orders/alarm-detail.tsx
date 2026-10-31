import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Image } from 'expo-image'
import { useLocalSearchParams, useRouter } from 'expo-router'
import {
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { Radio } from '@/components/form/Radio'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import { ApiError, getApiOrigin } from '@/lib/api/client'
import {
  auditWorkOrder,
  getWorkOrderDetail,
  type AlarmOrderAudit,
  type AlarmOrderDetail,
  type AlarmOrderItem,
} from '@/lib/api/work-order-alarm-detail'

/**
 * 告警消缺工单详情 / 审核
 *
 * 对应源站 src/views/oam/devops/work-order/alarm/detail.vue：
 *  - `mode=view`（默认）：基础信息 → 审核信息（只读）→ 告警逆变器列表 →
 *    下一步建议；
 *  - `mode=audit`：基础信息 → 告警逆变器列表 → 下一步建议 → 审核信息（表单）
 *    → 底部提交栏。
 */

/** 源站 Table 的 `scroll={{ x: 1020 }}` */
const TABLE_MIN_WIDTH = 1020

const COLUMN_WIDTH = {
  alarmLevel: 164,
  alarmName: 164,
  checkResult: 160,
  devName: 270,
  index: 60,
} as const

const FIXED_COLUMNS_WIDTH =
  COLUMN_WIDTH.index +
  COLUMN_WIDTH.devName +
  COLUMN_WIDTH.alarmName +
  COLUMN_WIDTH.alarmLevel +
  COLUMN_WIDTH.checkResult

const ATTACHMENT_MIN_WIDTH = 200

const WORK_ORDER_LIST_PATH = '/oam/work-orders?type=ALARM_LOSS_ORDER'

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function describeError(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.code === 401 || error.status === 401) {
      return '登录已过期，请重新登录后再查看工单。'
    }
    if (error.code === 500 || error.status >= 500) {
      return `工单服务异常（${error.status || error.code}）：${error.message}`
    }
    return error.message || fallback
  }
  return error instanceof Error ? error.message : fallback
}

/** 源站 showUrlList 多为绝对地址；相对地址按当前 API 网关补全。 */
function resolveAttachmentUrl(url: string) {
  const text = url.trim()
  if (!text) return ''
  if (/^(data:|blob:|https?:\/\/)/i.test(text)) return text
  const origin = getApiOrigin()
  if (!origin) return text
  return `${origin}${text.startsWith('/') ? '' : '/'}${text}`
}

function auditStateText(audit?: null | string) {
  if (audit === 'PASS') return '审核通过'
  if (audit === 'REJECT') return '审核不通过'
  return '待审核'
}

function itemKey(item: AlarmOrderItem, index: number) {
  const id = item.id
  if (id === null || id === undefined || id === '') return `row-${index}`
  return String(id)
}

type AlarmGroup = {
  devName: string
  key: string
  rows: { index: number; item: AlarmOrderItem }[]
}

/** 与源站 `_rowSpan` 一致：仅合并连续且 devName 相同的行。 */
function groupAlarmItems(items: AlarmOrderItem[]): AlarmGroup[] {
  const groups: AlarmGroup[] = []
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]
    if (!item) continue
    const devName = display(item.devName, '')
    const last = groups[groups.length - 1]
    const row = { index: index + 1, item }
    if (last && last.devName === devName) {
      last.rows.push(row)
      continue
    }
    groups.push({ devName, key: `${devName || 'device'}-${index}`, rows: [row] })
  }
  return groups
}

function Section({ children, title }: { children: ReactNode; title: string }) {
  return (
    <YStack
      width="100%"
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={12}
      p={16}
      gap={16}
    >
      <XStack
        items="center"
        gap={8}
        pb={8}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <YStack width={3} height={16} rounded={2} bg="$blue9" />
        <Text fontSize={16} fontWeight="600" lineHeight={24} color="$color">
          {title}
        </Text>
      </XStack>
      {children}
    </YStack>
  )
}

function InfoItem({
  label,
  value,
  width,
}: {
  label: string
  value: string
  width: string
}) {
  return (
    <XStack width={width as any} minH={32} items="center">
      <Text shrink={0} fontSize={14} lineHeight={22} color="$gray10">
        {label}
      </Text>
      <Text
        flex={1}
        minW={0}
        fontSize={14}
        lineHeight={22}
        color="$color"
        numberOfLines={1}
      >
        {value}
      </Text>
    </XStack>
  )
}

function LevelTag({
  label,
  level,
}: {
  label?: null | string
  level?: null | string
}) {
  const urgent = level === 'URGENT'
  return (
    <XStack
      minW={40}
      height={24}
      px={8}
      rounded={12}
      borderWidth={1}
      items="center"
      justify="center"
      bg={urgent ? 'rgba(255, 0, 0, 0.10)' : 'rgba(250, 140, 22, 0.10)'}
      borderColor={
        urgent ? 'rgba(255, 0, 0, 0.227)' : 'rgba(250, 140, 22, 0.227)'
      }
    >
      <Text fontSize={14} lineHeight={22} color={urgent ? '#ff0000' : '#fa8c16'}>
        {display(label)}
      </Text>
    </XStack>
  )
}

function Attachments({
  onPreview,
  urls,
}: {
  onPreview: (url: string) => void
  urls?: null | string[]
}) {
  const list = (urls ?? [])
    .filter((url): url is string => typeof url === 'string' && url.trim() !== '')
    .map(resolveAttachmentUrl)

  if (list.length === 0) {
    return (
      <Text fontSize={14} lineHeight={22} color="$gray10">
        -
      </Text>
    )
  }

  return (
    <XStack flexWrap="wrap" gap={8}>
      {list.map((url, index) => (
        <Pressable
          key={`${url}-${index}`}
          accessibilityRole="imagebutton"
          accessibilityLabel={`查看附件 ${index + 1}`}
          onPress={() => onPreview(url)}
        >
          <YStack
            width={100}
            height={100}
            p={8}
            borderWidth={1}
            borderColor="$gray5"
            rounded={8}
            bg="$backgroundStrong"
          >
            <Image
              source={{ uri: url }}
              style={{ width: 82, height: 82 }}
              contentFit="cover"
            />
          </YStack>
        </Pressable>
      ))}
    </XStack>
  )
}

function HeaderCell({
  align = 'left',
  children,
  width,
}: {
  align?: 'center' | 'left'
  children: ReactNode
  width: number
}) {
  return (
    <XStack
      width={width}
      px={8}
      py={12}
      borderRightWidth={1}
      borderColor="$borderColor"
      items="center"
      justify={align === 'center' ? 'center' : 'flex-start'}
    >
      <Text fontSize={14} lineHeight={22} fontWeight="600" color="$color">
        {children}
      </Text>
    </XStack>
  )
}

function BodyCell({
  align = 'left',
  children,
  width,
}: {
  align?: 'center' | 'left'
  children: ReactNode
  width: number
}) {
  return (
    <XStack
      width={width}
      px={8}
      py={10}
      borderRightWidth={1}
      borderColor="$borderColor"
      items="center"
      justify={align === 'center' ? 'center' : 'flex-start'}
    >
      {children}
    </XStack>
  )
}

function AlarmMobileCards({
  items,
  onPreview,
}: {
  items: AlarmOrderItem[]
  onPreview: (url: string) => void
}) {
  return (
    <YStack gap={10}>
      {items.map((item, index) => (
        <YStack
          key={itemKey(item, index)}
          borderWidth={1}
          borderColor="$borderColor"
          rounded={10}
          p={12}
          gap={8}
        >
          <XStack gap={10} items="flex-start">
            <Text width={104} shrink={0} fontSize={12} color="$gray10">
              序号
            </Text>
            <Text flex={1} minW={0} fontSize={13} color="$color">
              {index + 1}
            </Text>
          </XStack>
          <XStack gap={10} items="flex-start">
            <Text width={104} shrink={0} fontSize={12} color="$gray10">
              逆变器名称
            </Text>
            <Text flex={1} minW={0} fontSize={13} color="$color">
              {display(item.devName)}
            </Text>
          </XStack>
          <XStack gap={10} items="flex-start">
            <Text width={104} shrink={0} fontSize={12} color="$gray10">
              告警类型
            </Text>
            <Text flex={1} minW={0} fontSize={13} color="$color">
              {display(item.alarmName)}
            </Text>
          </XStack>
          <XStack gap={10} items="center">
            <Text width={104} shrink={0} fontSize={12} color="$gray10">
              告警级别
            </Text>
            <LevelTag level={item.alarmLevel} label={item.alarmLevelDesc} />
          </XStack>
          <XStack gap={10} items="flex-start">
            <Text width={104} shrink={0} fontSize={12} color="$gray10">
              检查结果/修复
            </Text>
            <Text flex={1} minW={0} fontSize={13} color="$color">
              {display(item.checkResult)}
            </Text>
          </XStack>
          <YStack gap={6}>
            <Text fontSize={12} color="$gray10">
              附件
            </Text>
            <Attachments urls={item.showUrlList} onPreview={onPreview} />
          </YStack>
        </YStack>
      ))}
    </YStack>
  )
}

function AlarmTable({
  items,
  onPreview,
}: {
  items: AlarmOrderItem[]
  onPreview: (url: string) => void
}) {
  const { width } = useWindowDimensions()
  const wide = width >= 900
  const [tableWidth, setTableWidth] = useState(TABLE_MIN_WIDTH)

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const next = Math.max(TABLE_MIN_WIDTH, Math.round(event.nativeEvent.layout.width))
    setTableWidth((prev) => (prev === next ? prev : next))
  }, [])

  if (items.length === 0) {
    return (
      <Text fontSize={14} lineHeight={22} color="$gray10">
        暂无数据
      </Text>
    )
  }

  if (!wide) {
    return <AlarmMobileCards items={items} onPreview={onPreview} />
  }

  const groups = groupAlarmItems(items)
  const attachmentWidth = tableWidth - FIXED_COLUMNS_WIDTH

  return (
    <YStack width="100%" onLayout={handleLayout}>
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <YStack
          width={tableWidth}
          borderWidth={1}
          borderColor="$borderColor"
          rounded={8}
          overflow="hidden"
        >
          <XStack bg="$blue2" borderBottomWidth={1} borderColor="$borderColor">
            <HeaderCell width={COLUMN_WIDTH.index} align="center">
              序号
            </HeaderCell>
            <HeaderCell width={COLUMN_WIDTH.devName}>逆变器名称</HeaderCell>
            <HeaderCell width={COLUMN_WIDTH.alarmName}>告警类型</HeaderCell>
            <HeaderCell width={COLUMN_WIDTH.alarmLevel} align="center">
              告警级别
            </HeaderCell>
            <HeaderCell width={COLUMN_WIDTH.checkResult} align="center">
              检查结果/修复
            </HeaderCell>
            <XStack
              width={attachmentWidth}
              px={8}
              py={12}
              items="center"
              justify="flex-start"
            >
              <Text fontSize={14} lineHeight={22} fontWeight="600" color="$color">
                附件
              </Text>
            </XStack>
          </XStack>

          {groups.map((group, groupIndex) => (
            <XStack
              key={group.key}
              width="100%"
              position="relative"
              borderBottomWidth={groupIndex === groups.length - 1 ? 0 : 1}
              borderColor="$borderColor"
            >
              {/* 源站对 devName 做了 rowSpan 合并，这里用拉伸的左侧单元复刻。 */}
              <YStack
                position="absolute"
                t={0}
                b={0}
                l={0}
                width={COLUMN_WIDTH.devName}
                px={8}
                py={10}
                justify="center"
                borderRightWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
              >
                <Text fontSize={14} lineHeight={22} color="$color">
                  {display(group.devName)}
                </Text>
              </YStack>

              <YStack ml={COLUMN_WIDTH.devName} flex={1} minW={0}>
                {group.rows.map((row, rowIndex) => (
                  <XStack
                    key={itemKey(row.item, row.index)}
                    items="stretch"
                    borderBottomWidth={
                      rowIndex === group.rows.length - 1 ? 0 : 1
                    }
                    borderColor="$borderColor"
                  >
                    <BodyCell width={COLUMN_WIDTH.index} align="center">
                      <Text fontSize={14} lineHeight={22} color="$color">
                        {row.index}
                      </Text>
                    </BodyCell>
                    <BodyCell width={COLUMN_WIDTH.alarmName}>
                      <Text fontSize={14} lineHeight={22} color="$color">
                        {display(row.item.alarmName)}
                      </Text>
                    </BodyCell>
                    <BodyCell width={COLUMN_WIDTH.alarmLevel} align="center">
                      <LevelTag
                        level={row.item.alarmLevel}
                        label={row.item.alarmLevelDesc}
                      />
                    </BodyCell>
                    <BodyCell width={COLUMN_WIDTH.checkResult} align="center">
                      <Text
                        fontSize={14}
                        lineHeight={22}
                        color="$color"
                        text="center"
                      >
                        {display(row.item.checkResult)}
                      </Text>
                    </BodyCell>
                    <YStack
                      flex={1}
                      minW={ATTACHMENT_MIN_WIDTH}
                      px={8}
                      py={10}
                      justify="center"
                    >
                      <Attachments
                        urls={row.item.showUrlList}
                        onPreview={onPreview}
                      />
                    </YStack>
                  </XStack>
                ))}
              </YStack>
            </XStack>
          ))}
        </YStack>
      </ScrollView>
    </YStack>
  )
}

export default function AlarmWorkOrderDetailPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{
    id?: string | string[]
    mode?: string | string[]
  }>()
  const routeId = Array.isArray(params.id) ? (params.id[0] ?? '') : (params.id ?? '')
  const modeParam = Array.isArray(params.mode)
    ? (params.mode[0] ?? '')
    : (params.mode ?? '')
  const isAudit = modeParam === 'audit'

  const { width: windowWidth } = useWindowDimensions()

  const [detail, setDetail] = useState<AlarmOrderDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const [audit, setAudit] = useState<AlarmOrderAudit | undefined>(undefined)
  const [auditRemark, setAuditRemark] = useState('')
  const [auditError, setAuditError] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [submitError, setSubmitError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const [previewUrl, setPreviewUrl] = useState<null | string>(null)

  const navigateTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (navigateTimer.current) clearTimeout(navigateTimer.current)
    },
    []
  )

  useEffect(() => {
    if (!routeId) {
      setDetail(null)
      setError('缺少工单 ID（请从工单列表进入）')
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)
    setNotice(null)
    setSubmitError(null)
    setSubmitted(false)

    void (async () => {
      try {
        const data = await getWorkOrderDetail(routeId)
        if (cancelled) return
        setDetail(data)
        setAuditRemark(data?.auditRemark ?? '')
      } catch (err) {
        if (cancelled) return
        setDetail(null)
        setError(describeError(err, '工单加载失败'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [reloadToken, routeId])

  const infoColumns = windowWidth >= 900 ? 3 : windowWidth >= 600 ? 2 : 1
  const infoWidth =
    infoColumns === 3 ? '31.5%' : infoColumns === 2 ? '47.5%' : '100%'
  const wideInfoWidth =
    infoColumns === 3 ? '65%' : infoColumns === 2 ? '97%' : '100%'

  const items = detail?.itemList ?? []
  const remark = detail?.remark ?? ''
  const stateText = auditStateText(detail?.workOrderAudit)
  const pendingAudit = detail?.workOrderAudit === 'PENDING_AUDIT'
  const pageTitle = isAudit ? '审核工单' : '查看工单'

  const gotoAudit = useCallback(() => {
    const id = String(detail?.id ?? routeId)
    router.push(
      `/oam/work-orders/alarm-detail?id=${encodeURIComponent(id)}&mode=audit` as any
    )
  }, [detail?.id, routeId, router])

  const handleAuditChange = useCallback((value: AlarmOrderAudit) => {
    setAudit(value)
    setAuditError(false)
    setSubmitError(null)
  }, [])

  const submitAudit = useCallback(async () => {
    if (!audit) {
      setAuditError(true)
      setSubmitError('请填写审核信息')
      return
    }
    if (!detail) return

    setSubmitting(true)
    setSubmitError(null)
    setNotice(null)
    try {
      await auditWorkOrder({
        audit,
        auditRemark,
        id: detail.id,
      })
      setSubmitted(true)
      setNotice('提交成功')
      navigateTimer.current = setTimeout(() => {
        router.replace(WORK_ORDER_LIST_PATH as any)
      }, 900)
    } catch (err) {
      setSubmitError(describeError(err, '提交失败！'))
    } finally {
      setSubmitting(false)
    }
  }, [audit, auditRemark, detail, router])

  const openPreview = useCallback((url: string) => {
    setPreviewUrl(url)
  }, [])

  const headerSubtitle = detail
    ? `${display(detail.workOrderName)} · ${display(detail.siteName)} · ${stateText}`
    : routeId
      ? `工单 ID：${routeId}`
      : '缺少工单 ID'

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb
        pageTitle={pageTitle}
        items={[{ label: '工单列表' }, { label: '告警消缺单' }]}
       hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            {pageTitle}
          </Text>
          <Text fontSize={13} color="$gray10">
            {headerSubtitle}
          </Text>
        </YStack>
        <XStack gap={8} flexWrap="wrap">
          {!isAudit && pendingAudit ? (
            <AppButton size="sm" onPress={gotoAudit}>
              审核
            </AppButton>
          ) : null}
          <AppButton size="sm" variant="outline" onPress={() => router.back()}>
            返回
          </AppButton>
        </XStack>
      </XStack>

      {error ? (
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
            {error}
          </Text>
          {routeId ? (
            <XStack>
              <AppButton
                size="sm"
                variant="outline"
                onPress={() => setReloadToken((token) => token + 1)}
              >
                重试
              </AppButton>
            </XStack>
          ) : null}
        </YStack>
      ) : null}

      {notice ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$green7"
          bg="$green2"
          px={14}
          py={10}
        >
          <Text fontSize={13} color="$green10">
            {notice}
          </Text>
        </YStack>
      ) : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : !detail ? (
        !error ? (
          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={28}
            items="center"
            gap={8}
          >
            <Text fontSize={14} color="$gray11">
              工单不存在
            </Text>
            <Text fontSize={12} color="$gray10" text="center">
              请确认链接中的 id 是否正确，或返回工单列表重新进入。
            </Text>
            <AppButton size="sm" variant="outline" onPress={() => router.back()}>
              返回工单列表
            </AppButton>
          </YStack>
        ) : null
      ) : (
        <>
          <Section title="基础信息">
            <XStack flexWrap="wrap" gap={16}>
              <InfoItem
                label="电站名称："
                value={display(detail.siteName)}
                width={infoWidth}
              />
              <InfoItem
                label="业主名："
                value={display(detail.contactOwner)}
                width={infoWidth}
              />
              <InfoItem
                label="业主电话："
                value={display(detail.contactPhone)}
                width={infoWidth}
              />
              <InfoItem
                label="派单时间："
                value={display(detail.appointTime)}
                width={infoWidth}
              />
              <InfoItem
                label="完成时间："
                value={display(detail.actualProcessingEndTime)}
                width={wideInfoWidth}
              />
            </XStack>
          </Section>

          {!isAudit ? (
            <Section title="审核信息">
              <YStack gap={6}>
                <XStack minH={32} items="center">
                  <Text fontSize={14} lineHeight={22} color="$gray10">
                    审核状态：
                  </Text>
                  <Text flex={1} minW={0} fontSize={14} lineHeight={22} color="$color">
                    {stateText}
                  </Text>
                </XStack>
                <XStack minH={32} items="center">
                  <Text fontSize={14} lineHeight={22} color="$gray10">
                    审核备注：
                  </Text>
                  <Text
                    flex={1}
                    minW={0}
                    fontSize={14}
                    lineHeight={22}
                    color="$color"
                  >
                    {display(detail.auditRemark)}
                  </Text>
                </XStack>
              </YStack>
            </Section>
          ) : null}

          <Section title="告警逆变器列表">
            <AlarmTable items={items} onPreview={openPreview} />
          </Section>

          <Section title="下一步建议">
            <YStack gap={6}>
              <YStack
                minH={120}
                borderWidth={1}
                borderColor="$borderColor"
                rounded={8}
                bg="$background"
                px={12}
                py={10}
              >
                <Text fontSize={14} lineHeight={22} color="$color">
                  {remark}
                </Text>
              </YStack>
              <Text fontSize={12} color="$gray10" self="flex-end">
                {`${remark.length} / 255`}
              </Text>
            </YStack>
          </Section>

          {isAudit ? (
            <Section title="审核信息">
              <YStack gap={24}>
                <XStack
                  gap={12}
                  items="flex-start"
                  flexDirection={windowWidth >= 700 ? 'row' : 'column'}
                >
                  <Text
                    width={windowWidth >= 700 ? 80 : undefined}
                    pt={windowWidth >= 700 ? 5 : 0}
                    text={windowWidth >= 700 ? 'right' : 'left'}
                    fontSize={14}
                    lineHeight={22}
                    color="$color"
                  >
                    <Text color="$red10">*</Text>审核状态：
                  </Text>
                  <YStack flex={1} minW={0} gap={6}>
                    <XStack gap={24} items="center" minH={32}>
                      <Radio
                        label="通过"
                        checked={audit === 'PASS'}
                        disabled={submitting || submitted}
                        onChange={() => handleAuditChange('PASS')}
                      />
                      <Radio
                        label="不通过"
                        checked={audit === 'REJECT'}
                        disabled={submitting || submitted}
                        onChange={() => handleAuditChange('REJECT')}
                      />
                    </XStack>
                    {auditError ? (
                      <Text fontSize={14} lineHeight={22} color="$red10">
                        请输入审核状态
                      </Text>
                    ) : null}
                  </YStack>
                </XStack>

                <XStack
                  gap={12}
                  items="flex-start"
                  flexDirection={windowWidth >= 700 ? 'row' : 'column'}
                >
                  <Text
                    width={windowWidth >= 700 ? 80 : undefined}
                    pt={windowWidth >= 700 ? 5 : 0}
                    text={windowWidth >= 700 ? 'right' : 'left'}
                    fontSize={14}
                    lineHeight={22}
                    color="$color"
                  >
                    审核备注：
                  </Text>
                  <YStack flex={1} minW={0} gap={4} maxW={428}>
                    <AppTextArea
                      value={auditRemark}
                      onChangeText={(text) => setAuditRemark(text.slice(0, 200))}
                      placeholder="请输入"
                      numberOfLines={3}
                      disabled={submitting || submitted}
                    />
                    <Text fontSize={12} color="$gray10" self="flex-end">
                      {`${auditRemark.length} / 200`}
                    </Text>
                  </YStack>
                </XStack>
              </YStack>
            </Section>
          ) : null}

          {isAudit ? (
            <YStack gap={10}>
              {submitError ? (
                <YStack
                  rounded={10}
                  borderWidth={1}
                  borderColor="$red7"
                  bg="$red2"
                  px={14}
                  py={10}
                >
                  <Text fontSize={13} color="$red10">
                    {submitError}
                  </Text>
                </YStack>
              ) : null}
              <XStack
                justify="flex-end"
                items="center"
                py={15}
                px={windowWidth >= 768 ? 40 : 16}
                borderTopWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
              >
                <AppButton
                  size="md"
                  disabled={submitting || submitted}
                  onPress={() => void submitAudit()}
                >
                  {submitting ? '提交中…' : '提 交'}
                </AppButton>
              </XStack>
            </YStack>
          ) : null}
        </>
      )}

      <Modal
        transparent
        visible={previewUrl !== null}
        animationType="fade"
        onRequestClose={() => setPreviewUrl(null)}
      >
        <Pressable style={{ flex: 1 }} onPress={() => setPreviewUrl(null)}>
          <YStack
            flex={1}
            bg="rgba(0, 0, 0, 0.85)"
            p={20}
            gap={12}
            items="center"
            justify="center"
          >
            {previewUrl ? (
              <Image
                source={{ uri: previewUrl }}
                style={{ width: '100%', height: '75%' }}
                contentFit="contain"
              />
            ) : null}
            <Text fontSize={13} color="#ffffff">
              点击任意位置关闭
            </Text>
          </YStack>
        </Pressable>
      </Modal>
    </YStack>
  )
}
