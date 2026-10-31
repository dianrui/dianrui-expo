import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import {
  Descriptions,
  type DescriptionItem,
} from '@/components/kit/Descriptions'
import { CardBox } from '@/components/kit/TableShell'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { ApiError } from '@/lib/api/client'
import {
  auditWorkOrder,
  getWorkOrderDetail,
  type WorkOrderDetail,
  type WorkOrderType,
} from '@/lib/api/work-order-detail'

/**
 * OAM 工单详情 / 审核
 *
 * 对照 aofeine-yz `src/views/oam/devops/work-order/detail.vue`：
 * `Page(查看工单 | 审核工单)` → 单张卡片（参考页只有一张 `bg-card`）
 * → `Descriptions bordered :column="2" size="small"` 的 12 项
 * → 卡片底部操作条：审核态 `审核通过(primary)` / `驳回(danger)`，最后 `返回(default)`。
 *
 * 详情与审核接口都按工单类型分发（`@/lib/api/work-order-detail`），
 * 查看 / 审核由 `mode` 查询参数表达（源站用路由名区分）：
 *  - `?id=..&type=..&mode=view`  查看工单
 *  - `?id=..&type=..&mode=audit` 审核工单
 * 未带 `mode` 时，组串维护单按源站 `stringAudit` 路由默认进入审核态，其余类型默认查看态。
 *
 * 类型 / 状态标签：kit `Descriptions` 把 value 统一包在 `<Text>` 内，
 * 直接放 kit `Tag`（`XStack`）会在 native 上触发 “View inside Text”，
 * 因此用同色 token 的 `Text` 内联标签还原 AntD `a-tag` 外观。
 */

type ChipTone = 'blue' | 'gray' | 'green' | 'orange' | 'teal'

const CHIP_TONE: Record<ChipTone, { bg: string; border: string; color: string }> =
  {
    blue: { bg: '$blue2', border: '$blue7', color: '$blue10' },
    gray: { bg: '$gray3', border: '$gray5', color: '$gray11' },
    green: { bg: '$green5', border: '$green9', color: '$green10' },
    orange: { bg: '$orange2', border: '$orange7', color: '$orange10' },
    teal: { bg: '$teal2', border: '$teal7', color: '$teal10' },
  }

/** 源站 typeColor：告警 orange / 巡检 blue / 组串 cyan */
const TYPE_META: Record<string, { label: string; tone: ChipTone }> = {
  ALARM_LOSS_ORDER: { label: '告警消缺单', tone: 'orange' },
  INSPECTION_ORDER: { label: '巡检工单', tone: 'blue' },
  STRING_UPHOLD_ORDER: { label: '组串维护工单', tone: 'teal' },
}

/** 源站 stateColor：完成 green / 待审核 orange / 处理中 blue / 未开始 default */
const STATE_META: Record<string, { label: string; tone: ChipTone }> = {
  Complete: { label: '已完成', tone: 'green' },
  PendingAudit: { label: '待审核', tone: 'orange' },
  Processing: { label: '处理中', tone: 'blue' },
  Unstarted: { label: '未开始', tone: 'gray' },
}

/** 源站 devops.enum.audit */
const AUDIT_LABELS: Record<string, string> = {
  NOT_PASS: '未通过',
  PASS: '已通过',
  PENDING_AUDIT: '待审核',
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

function typeLabel(row: WorkOrderDetail) {
  const code = String(row.workOrderType ?? '')
  return (
    TYPE_META[code]?.label ?? row.workOrderTypeDesc ?? (code || '-')
  )
}

function typeTone(row: WorkOrderDetail): ChipTone {
  return TYPE_META[String(row.workOrderType ?? '')]?.tone ?? 'gray'
}

function stateLabel(row: WorkOrderDetail) {
  const code = String(row.workOrderState ?? '')
  return (
    STATE_META[code]?.label ?? row.workOrderStateDesc ?? (code || '-')
  )
}

function stateTone(row: WorkOrderDetail): ChipTone {
  return STATE_META[String(row.workOrderState ?? '')]?.tone ?? 'gray'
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

/** AntD `a-tag` 外观：12px 文本 + 4 圆角 + 8/2 内边距（token 取色） */
function StatusChip({ label, tone }: { label: string; tone: ChipTone }) {
  const meta = CHIP_TONE[tone]
  return (
    <Text
      fontSize={12}
      lineHeight={18}
      px={8}
      py={2}
      rounded={4}
      borderWidth={1}
      bg={meta.bg as never}
      borderColor={meta.border as never}
      color={meta.color as never}
    >
      {label}
    </Text>
  )
}

/** 参考页 DescriptionsItem 顺序与 `:span="2"`（创建时间 / 工单说明） */
function buildDescriptionItems(row: WorkOrderDetail): DescriptionItem[] {
  return [
    { label: '工单名称', value: display(row.workOrderName) },
    {
      label: '工单类型',
      value: <StatusChip label={typeLabel(row)} tone={typeTone(row)} />,
    },
    { label: '电站名称', value: display(row.siteName) },
    {
      label: '工单状态',
      value: <StatusChip label={stateLabel(row)} tone={stateTone(row)} />,
    },
    { label: '负责人', value: display(row.responsiblePerson) },
    { label: '操作人', value: display(row.operationMan) },
    { label: '处理开始时间', value: display(row.actualProcessingStartTime) },
    { label: '处理结束时间', value: display(row.actualProcessingEndTime) },
    { label: '创建时间', value: display(row.createdDate), span: 2 },
    { label: '创建人', value: display(row.createPerson) },
    { label: '审核状态', value: auditText(row) },
    { label: '工单说明', value: display(row.description), span: 2 },
  ]
}

/** 源站「驳回」= AntD danger 按钮 → `AppButton variant="danger"` */
export default function WorkOrderDetailPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{
    id?: string
    mode?: string
    type?: string
  }>()

  const id = firstParam(params.id)
  const rawType = firstParam(params.type)
  const modeParam = firstParam(params.mode)
  const typeIsKnown = rawType === '' || isWorkOrderType(rawType)
  const orderType: WorkOrderType = isWorkOrderType(rawType)
    ? rawType
    : 'INSPECTION_ORDER'
  /** 源站 stringAudit 路由用 detail.vue；未显式指定 mode 时组串维护单默认审核态 */
  const auditMode = modeParam
    ? modeParam === 'audit'
    : orderType === 'STRING_UPHOLD_ORDER'
  const pageTitle = auditMode ? '审核工单' : '查看工单'

  const [detail, setDetail] = useState<null | WorkOrderDetail>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [errorTitle, setErrorTitle] = useState('加载失败')
  const [notice, setNotice] = useState<null | string>(null)
  const [auditing, setAuditing] = useState(false)
  const requestSeq = useRef(0)

  const load = useCallback(
    async (quiet = false) => {
      if (!id) {
        setDetail(null)
        setErrorTitle('缺少工单 ID')
        setError('缺少工单 ID（请从工单列表进入）')
        setLoading(false)
        return
      }
      if (!typeIsKnown) {
        setDetail(null)
        setErrorTitle('未知的工单类型')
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
        setErrorTitle('加载失败')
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
        setErrorTitle('审核失败')
        setError(errorText(err))
      } finally {
        setAuditing(false)
      }
    },
    [detail, load, orderType]
  )

  return (
    <PageShell title={pageTitle}>
      {notice ? (
        <Alert variant="success" title="操作成功" message={notice} />
      ) : null}

      {error ? (
        <YStack width="100%" gap={12}>
          <Alert variant="error" title={errorTitle} message={error} />
          <XStack gap={8} flexWrap="wrap" justify="flex-end">
            {id && typeIsKnown ? (
              <AppButton
                variant="default"
                size="sm"
                disabled={loading}
                onPress={() => void load()}
              >
                重试
              </AppButton>
            ) : null}
            <AppButton variant="default" size="sm" onPress={goBack}>
              返回
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : !detail ? (
        <CardBox p={28} items="center" gap={10}>
          <Text fontSize={14} color="$gray11" text="center">
            {error ? '工单详情暂不可用' : '工单不存在'}
          </Text>
          <Text fontSize={12} color="$gray10" text="center">
            {error
              ? '请稍后重试，或返回工单列表重新进入。'
              : '请确认链接中的 id 与 type 是否正确，或返回工单列表重新进入。'}
          </Text>
          <AppButton variant="default" size="sm" onPress={goBack}>
            返回
          </AppButton>
        </CardBox>
      ) : (
        <CardBox p={24} gap={20}>
          {/* 参考页：a-descriptions bordered :column="2" size="small" */}
          <Descriptions
            items={buildDescriptionItems(detail)}
            columns={2}
            bordered
            size="sm"
          />

          {/* 参考页卡片底部操作条：审核通过 / 驳回（仅审核态）+ 返回 */}
          <XStack width="100%" gap={8} flexWrap="wrap" justify="flex-end">
            {auditMode ? (
              <>
                <AppButton
                  variant="primary"
                  loading={auditing}
                  disabled={auditing}
                  onPress={() => void handleAudit('PASS')}
                >
                  审核通过
                </AppButton>
                <AppButton
                  variant="danger"
                  loading={auditing}
                  disabled={auditing}
                  onPress={() => void handleAudit('NOT_PASS')}
                >
                  驳回
                </AppButton>
              </>
            ) : null}
            <AppButton
              variant="default"
              disabled={auditing}
              onPress={goBack}
            >
              返回
            </AppButton>
          </XStack>
        </CardBox>
      )}
    </PageShell>
  )
}
