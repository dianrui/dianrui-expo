import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Pressable, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppButton } from '@/components/ui/Button'
import { ApiError } from '@/lib/api/client'
import {
  auditWorkOrder,
  getWorkOrderDetail,
  type WorkOrderDetail,
  type WorkOrderType,
} from '@/lib/api/work-order-detail'

/**
 * OAM 工单详情
 *
 * 对应源站 `src/views/oam/devops/work-order/detail.vue`：
 *  查看工单 / 审核工单 → 一张卡片内的 2 列 Descriptions（12 项）
 *  → 底部操作栏（审核通过 / 驳回，仅审核态）+ 返回。
 * 详情接口按 `type` 选择，审核接口同样按类型分发。
 *
 * 源站用路由名区分「查看 / 审核」，Expo 端用 `mode` 查询参数表达：
 *  - `?id=..&type=..&mode=view`  查看工单
 *  - `?id=..&type=..&mode=audit` 审核工单
 * 未带 `mode` 时，组串维护单按源站 `stringAudit` 路由默认进入审核态，
 * 其余类型默认查看态。
 */

const TYPE_META: Record<
  string,
  { bg: string; border: string; color: string; label: string }
> = {
  ALARM_LOSS_ORDER: {
    bg: '$orange2',
    border: '$orange7',
    color: '$orange10',
    label: '告警消缺单',
  },
  INSPECTION_ORDER: {
    bg: '$blue2',
    border: '$blue7',
    color: '$blue10',
    label: '巡检工单',
  },
  STRING_UPHOLD_ORDER: {
    bg: '$teal2',
    border: '$teal7',
    color: '$teal10',
    label: '组串维护工单',
  },
}

const STATE_META: Record<
  string,
  { bg: string; border: string; color: string; label: string }
> = {
  Complete: {
    bg: '$green5',
    border: '$green9',
    color: '$green10',
    label: '已完成',
  },
  PendingAudit: {
    bg: '$orange2',
    border: '$orange7',
    color: '$orange10',
    label: '待审核',
  },
  Processing: {
    bg: '$blue2',
    border: '$blue7',
    color: '$blue10',
    label: '处理中',
  },
  Unstarted: {
    bg: '$gray3',
    border: '$gray5',
    color: '$gray11',
    label: '未开始',
  },
}

const AUDIT_LABELS: Record<string, string> = {
  NOT_PASS: '未通过',
  PASS: '已通过',
  PENDING_AUDIT: '待审核',
}

const FALLBACK_TAG = {
  bg: '$gray3',
  border: '$gray5',
  color: '$gray11',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function isWorkOrderType(value: string): value is WorkOrderType {
  return (
    value === 'ALARM_LOSS_ORDER' ||
    value === 'INSPECTION_ORDER' ||
    value === 'STRING_UPHOLD_ORDER'
  )
}

function firstParam(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] ?? ''
  return value ?? ''
}

function typeTagMeta(row: WorkOrderDetail): {
  bg: string
  border: string
  color: string
  label: string
} {
  const code = String(row.workOrderType ?? '')
  const meta = TYPE_META[code]
  if (meta) return meta
  return {
    ...FALLBACK_TAG,
    label: row.workOrderTypeDesc ?? (code || '-'),
  }
}

function stateTagMeta(row: WorkOrderDetail): {
  bg: string
  border: string
  color: string
  label: string
} {
  const code = String(row.workOrderState ?? '')
  const meta = STATE_META[code]
  if (meta) return meta
  return {
    ...FALLBACK_TAG,
    label: row.workOrderStateDesc ?? (code || '-'),
  }
}

function auditText(row: WorkOrderDetail) {
  const code = String(row.workOrderAudit ?? '')
  if (!code) return '-'
  return AUDIT_LABELS[code] ?? row.workOrderAuditDesc ?? code
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 401) {
      return '未登录或登录已过期，请重新登录后再查看工单。'
    }
    if (error.code === 500) {
      return `工单服务暂时不可用（500）：${error.message}`
    }
    return error.message
  }
  return error instanceof Error ? error.message : '加载工单失败，请稍后重试'
}

function Tag({
  bg,
  border,
  color,
  label,
}: {
  bg: string
  border: string
  color: string
  label: string
}) {
  return (
    <YStack
      self="flex-start"
      px={8}
      py={2}
      rounded={4}
      borderWidth={1}
      bg={bg as any}
      borderColor={border as any}
    >
      <Text fontSize={12} lineHeight={18} color={color as any}>
        {label}
      </Text>
    </YStack>
  )
}

type DescriptionItem = {
  key: string
  label: string
  value: ReactNode
  /** 源站 DescriptionsItem :span="2" */
  span?: 2
}

function buildDescriptionItems(row: WorkOrderDetail): DescriptionItem[] {
  const typeMeta = typeTagMeta(row)
  const stateMeta = stateTagMeta(row)
  return [
    {
      key: 'workOrderName',
      label: '工单名称',
      value: display(row.workOrderName),
    },
    {
      key: 'workOrderType',
      label: '工单类型',
      value: <Tag {...typeMeta} />,
    },
    {
      key: 'siteName',
      label: '电站名称',
      value: display(row.siteName),
    },
    {
      key: 'workOrderState',
      label: '工单状态',
      value: <Tag {...stateMeta} />,
    },
    {
      key: 'responsiblePerson',
      label: '负责人',
      value: display(row.responsiblePerson),
    },
    {
      key: 'operationMan',
      label: '操作人',
      value: display(row.operationMan),
    },
    {
      key: 'actualProcessingStartTime',
      label: '处理开始时间',
      value: display(row.actualProcessingStartTime),
    },
    {
      key: 'actualProcessingEndTime',
      label: '处理结束时间',
      value: display(row.actualProcessingEndTime),
    },
    {
      key: 'createdDate',
      label: '创建时间',
      value: display(row.createdDate),
      span: 2,
    },
    {
      key: 'createPerson',
      label: '创建人',
      value: display(row.createPerson),
    },
    {
      key: 'workOrderAudit',
      label: '审核状态',
      value: auditText(row),
    },
    {
      key: 'description',
      label: '工单说明',
      value: display(row.description),
      span: 2,
    },
  ]
}

/** 按 2 列切行，`:span="2"` 独占一行（与 Ant Descriptions 的 column=2 一致） */
function groupDescriptionRows(items: DescriptionItem[]) {
  const rows: DescriptionItem[][] = []
  let pending: DescriptionItem[] = []
  const flush = () => {
    if (pending.length > 0) {
      rows.push(pending)
      pending = []
    }
  }
  for (const item of items) {
    if (item.span === 2) {
      flush()
      rows.push([item])
      continue
    }
    pending.push(item)
    if (pending.length === 2) flush()
  }
  flush()
  return rows
}

function renderDescriptionValue(value: ReactNode) {
  if (typeof value === 'string') {
    return (
      <Text fontSize={13} lineHeight={20} color="$color">
        {value}
      </Text>
    )
  }
  return <>{value}</>
}

function Descriptions({
  items,
  stacked,
}: {
  items: DescriptionItem[]
  stacked: boolean
}) {
  const rows = stacked ? items.map((item) => [item]) : groupDescriptionRows(items)
  return (
    <YStack
      width="100%"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={6}
      overflow="hidden"
    >
      {rows.map((row, rowIndex) => (
        <YStack
          key={row.map((item) => item.key).join('|')}
          borderTopWidth={rowIndex === 0 ? 0 : 1}
          borderColor="$borderColor"
        >
          {stacked ? (
            <>
              <YStack bg="$gray2" px={12} py={8}>
                <Text fontSize={12} color="$gray10">
                  {row[0]?.label}
                </Text>
              </YStack>
              <YStack
                px={12}
                py={10}
                borderTopWidth={1}
                borderColor="$borderColor"
              >
                {renderDescriptionValue(row[0]?.value)}
              </YStack>
            </>
          ) : (
            <XStack>
              {row.map((item, index) => (
                <XStack
                  key={item.key}
                  flex={1}
                  minW={0}
                  borderLeftWidth={index === 0 ? 0 : 1}
                  borderColor="$borderColor"
                >
                  <YStack
                    width={132}
                    bg="$gray2"
                    px={12}
                    py={10}
                    justify="center"
                  >
                    <Text fontSize={12} color="$gray10">
                      {item.label}
                    </Text>
                  </YStack>
                  <YStack
                    flex={1}
                    minW={0}
                    px={12}
                    py={10}
                    justify="center"
                    borderLeftWidth={1}
                    borderColor="$borderColor"
                  >
                    {renderDescriptionValue(item.value)}
                  </YStack>
                </XStack>
              ))}
            </XStack>
          )}
        </YStack>
      ))}
    </YStack>
  )
}

/** 源站「驳回」是 danger 按钮；AppButton 只有 primary / outline，这里用红色描边还原 */
function DangerButton({
  children,
  disabled,
  onPress,
}: {
  children: ReactNode
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
    >
      <XStack
        px={16}
        py={12}
        rounded={8}
        borderWidth={1}
        borderColor="$red7"
        bg="$red2"
        items="center"
        justify="center"
        opacity={disabled ? 0.5 : 1}
      >
        <Text fontSize={14} fontWeight="500" color="$red10">
          {children}
        </Text>
      </XStack>
    </Pressable>
  )
}

export default function WorkOrderDetailPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{
    id?: string
    mode?: string
    type?: string
  }>()
  const { width } = useWindowDimensions()
  const stacked = width < 620

  const id = firstParam(params.id)
  const rawType = firstParam(params.type)
  const modeParam = firstParam(params.mode)
  const typeIsKnown = rawType === '' || isWorkOrderType(rawType)
  const orderType: WorkOrderType = isWorkOrderType(rawType)
    ? rawType
    : 'INSPECTION_ORDER'
  /** 源站 stringAudit 路由用 detail.vue；未显式指定 mode 时组串维护单默认审核态 */
  const auditMode = modeParam ? modeParam === 'audit' : orderType === 'STRING_UPHOLD_ORDER'
  const pageTitle = auditMode ? '审核工单' : '查看工单'

  const [detail, setDetail] = useState<null | WorkOrderDetail>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [auditing, setAuditing] = useState(false)
  const requestSeq = useRef(0)

  const load = useCallback(
    async (quiet = false) => {
      if (!id) {
        setDetail(null)
        setError('缺少工单 ID（请从工单列表进入）')
        setLoading(false)
        return
      }
      if (!typeIsKnown) {
        setDetail(null)
        setError(`未知的工单类型：${rawType}`)
        setLoading(false)
        return
      }

      const seq = requestSeq.current + 1
      requestSeq.current = seq
      if (!quiet) setLoading(true)
      setError(null)

      try {
        const row = await getWorkOrderDetail(id, orderType)
        if (seq !== requestSeq.current) return
        if (!row || row.id === undefined || row.id === null || row.id === '') {
          setDetail(null)
          return
        }
        setDetail(row)
      } catch (err) {
        if (seq !== requestSeq.current) return
        setDetail(null)
        setError(errorText(err))
      } finally {
        if (seq === requestSeq.current && !quiet) setLoading(false)
      }
    },
    [id, orderType, rawType, typeIsKnown]
  )

  useEffect(() => {
    void load()
  }, [load])

  /** 源站 detail.vue 的 handleBack 同样是 router.back() */
  const goBack = useCallback(() => {
    router.back()
  }, [router])

  const handleAudit = useCallback(
    async (audit: 'NOT_PASS' | 'PASS') => {
      if (!detail) return
      setAuditing(true)
      setError(null)
      setNotice(null)
      try {
        await auditWorkOrder({ audit, id: detail.id, type: orderType })
        setNotice('审核完成')
        await load(true)
      } catch (err) {
        setError(`审核失败：${errorText(err)}`)
      } finally {
        setAuditing(false)
      }
    },
    [detail, load, orderType]
  )

  return (
    <YStack gap={16} width="100%">
      <PageBreadcrumb pageTitle={pageTitle} />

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

      {error ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$red7"
          bg="$red2"
          px={14}
          py={10}
          gap={10}
        >
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
          <XStack gap={8} flexWrap="wrap">
            {id && typeIsKnown ? (
              <AppButton
                size="sm"
                variant="outline"
                disabled={loading}
                onPress={() => void load()}
              >
                重试
              </AppButton>
            ) : null}
            <AppButton size="sm" variant="outline" onPress={goBack}>
              返回
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : !detail ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
          gap={10}
        >
          <Text fontSize={14} color="$gray11" text="center">
            {error ? '工单详情暂不可用' : '工单不存在'}
          </Text>
          <Text fontSize={12} color="$gray10" text="center">
            {error
              ? '请稍后重试，或返回工单列表重新进入。'
              : '请确认链接中的 id 与 type 是否正确，或返回工单列表重新进入。'}
          </Text>
          <XStack gap={8} flexWrap="wrap" justify="center">
            <AppButton size="sm" variant="outline" onPress={goBack}>
              返回
            </AppButton>
          </XStack>
        </YStack>
      ) : (
        <YStack
          width="100%"
          bg="$backgroundStrong"
          rounded={6}
          p={16}
          gap={16}
        >
          <Descriptions
            items={buildDescriptionItems(detail)}
            stacked={stacked}
          />

          <XStack gap={8} flexWrap="wrap">
            {auditMode ? (
              <>
                <AppButton
                  disabled={auditing}
                  onPress={() => void handleAudit('PASS')}
                >
                  {auditing ? '提交中…' : '审核通过'}
                </AppButton>
                <DangerButton
                  disabled={auditing}
                  onPress={() => void handleAudit('NOT_PASS')}
                >
                  驳回
                </DangerButton>
              </>
            ) : null}
            <AppButton
              variant="outline"
              disabled={auditing}
              onPress={goBack}
            >
              返回
            </AppButton>
          </XStack>
        </YStack>
      )}
    </YStack>
  )
}
