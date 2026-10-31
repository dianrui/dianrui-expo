import type { ReactNode } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Image, Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { CardBox } from '@/components/kit/TableShell'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal } from '@/components/kit/Modal'
import { Tag } from '@/components/kit/Tag'
import { RadioGroupField } from '@/components/form/Radio'
import { AppTextArea } from '@/components/form/TextArea'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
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
 *    下一步建议 → 底部 审核 / 返回；
 *  - `mode=audit`：基础信息 → 告警逆变器列表 → 下一步建议 → 审核信息（表单）
 *    → 底部 提交 / 返回。
 *
 * 源站每个区块是带蓝色竖条的 `section-card`，这里用 `CardBox` + 同一个标题行
 * 复刻；基础信息换成 kit `Descriptions`（3 列、完成时间 span 2 与源站一致），
 * 告警列表换成 `DataTable`，状态一律用 kit `Tag`。
 */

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

function auditTagVariant(audit?: null | string) {
  if (audit === 'PASS') return 'success' as const
  if (audit === 'REJECT') return 'error' as const
  return 'warning' as const
}

function itemKey(item: AlarmOrderItem, index: number) {
  const id = item.id
  if (id === null || id === undefined || id === '') return `row-${index}`
  return String(id)
}

/** 源站 `.section-card`：白卡 + 蓝色竖条标题 + 16px 内边距。 */
function Section({ children, title }: { children: ReactNode; title: string }) {
  const { brandColor } = useTemplateConfig()

  return (
    <CardBox p={16} gap={16} width="100%">
      <XStack
        items="center"
        gap={8}
        pb={8}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <YStack width={3} height={16} rounded={2} bg={brandColor as never} />
        <Text fontSize={16} fontWeight="600" lineHeight={24} color="$color">
          {title}
        </Text>
      </XStack>
      {children}
    </CardBox>
  )
}

/** 源站 Table「附件」列：100×100 外框 + 82×82 缩略图。 */
function AttachmentCell({
  onPreview,
  urls,
}: {
  onPreview: (url: string) => void
  urls?: null | string[]
}) {
  const { brandColor } = useTemplateConfig()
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
        <XStack
          key={`${url}-${index}`}
          width={100}
          height={100}
          p={8}
          borderWidth={1}
          borderColor="$borderColor"
          rounded={8}
          items="center"
          justify="center"
          cursor="pointer"
          onPress={() => onPreview(url)}
          aria-label={`查看附件 ${index + 1}`}
          hoverStyle={{ borderColor: brandColor as never }}
          pressStyle={{ opacity: 0.7 }}
        >
          <Image
            src={url}
            alt={`附件 ${index + 1}`}
            width={82}
            height={82}
            objectFit="cover"
            rounded={4}
          />
        </XStack>
      ))}
    </XStack>
  )
}

function AlarmTable({
  items,
  onPreview,
}: {
  items: AlarmOrderItem[]
  onPreview: (url: string) => void
}) {
  const columns = useMemo<DataTableColumn<AlarmOrderItem>[]>(
    () => [
      {
        key: 'index',
        title: '序号',
        width: 60,
        align: 'center',
        render: (_row, index) => (
          <Text fontSize={14} lineHeight={22} color="$color">
            {index + 1}
          </Text>
        ),
      },
      {
        key: 'devName',
        title: '逆变器名称',
        width: 270,
        render: (row) => (
          <Text fontSize={14} lineHeight={22} color="$color" numberOfLines={2}>
            {display(row.devName)}
          </Text>
        ),
      },
      {
        key: 'alarmName',
        title: '告警类型',
        width: 164,
        render: (row) => (
          <Text fontSize={14} lineHeight={22} color="$color" numberOfLines={2}>
            {display(row.alarmName)}
          </Text>
        ),
      },
      {
        key: 'alarmLevelDesc',
        title: '告警级别',
        width: 164,
        align: 'center',
        render: (row) => (
          <Tag
            variant={row.alarmLevel === 'URGENT' ? 'error' : 'warning'}
            size="sm"
          >
            {display(row.alarmLevelDesc)}
          </Tag>
        ),
      },
      {
        key: 'checkResult',
        title: '检查结果/修复',
        width: 160,
        align: 'center',
        render: (row) => (
          <Text fontSize={14} lineHeight={22} color="$color" numberOfLines={2}>
            {display(row.checkResult)}
          </Text>
        ),
      },
      {
        key: 'showUrlList',
        title: '附件',
        width: 280,
        render: (row) => (
          <AttachmentCell urls={row.showUrlList} onPreview={onPreview} />
        ),
      },
    ],
    [onPreview]
  )

  return (
    <DataTable
      columns={columns}
      rows={items}
      rowKey={itemKey}
      size="small"
      emptyText="暂无数据"
    />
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

  const items = detail?.itemList ?? []
  const remark = detail?.remark ?? ''
  const stateText = auditStateText(detail?.workOrderAudit)
  const pendingAudit = detail?.workOrderAudit === 'PENDING_AUDIT'
  const pageTitle = isAudit ? '审核工单' : '查看工单'

  const basicItems = useMemo<DescriptionItem[]>(
    () => [
      { label: '电站名称', value: display(detail?.siteName) },
      { label: '业主名', value: display(detail?.contactOwner) },
      { label: '业主电话', value: display(detail?.contactPhone) },
      { label: '派单时间', value: display(detail?.appointTime) },
      {
        label: '完成时间',
        value: display(detail?.actualProcessingEndTime),
        span: 2,
      },
    ],
    [detail]
  )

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
      // 与源站一致：未选审核状态时展示字段错误，不发起请求。
      setAuditError(true)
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
    <PageShell title={pageTitle} description={headerSubtitle}>
      {notice ? (
        <Alert variant="success" title="提交成功" message="正在返回工单列表…" />
      ) : null}

      {error ? (
        <YStack width="100%" gap={10} items="flex-start">
          <Alert variant="error" title="工单加载失败" message={error} />
          {routeId ? (
            <AppButton
              variant="default"
              onPress={() => setReloadToken((token) => token + 1)}
            >
              重试
            </AppButton>
          ) : null}
        </YStack>
      ) : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : !detail ? (
        !error ? (
          <CardBox p={28} items="center" gap={10}>
            <Text fontSize={14} color="$gray11">
              工单不存在
            </Text>
            <Text fontSize={12} color="$gray10">
              请确认链接中的 id 是否正确，或返回工单列表重新进入。
            </Text>
            <AppButton variant="default" onPress={() => router.back()}>
              返回工单列表
            </AppButton>
          </CardBox>
        ) : null
      ) : (
        <>
          <Section title="基础信息">
            <Descriptions columns={3} items={basicItems} />
          </Section>

          {!isAudit ? (
            <Section title="审核信息">
              <YStack gap={6}>
                <XStack minH={32} items="center" gap={8}>
                  <Text fontSize={14} lineHeight={22} color="$gray10">
                    审核状态：
                  </Text>
                  <Tag variant={auditTagVariant(detail.workOrderAudit)}>
                    {stateText}
                  </Tag>
                </XStack>
                <XStack minH={32} items="flex-start" gap={8}>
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
            <YStack gap={6} width="100%">
              <YStack
                width="100%"
                minH={120}
                borderWidth={1}
                borderColor="$borderColor"
                rounded={6}
                bg="$background"
                px={11}
                py={8}
              >
                <Text fontSize={14} lineHeight={22} color="$color">
                  {remark}
                </Text>
              </YStack>
              <Text fontSize={12} lineHeight={18} color="$gray10" self="flex-end">
                {`${remark.length} / 255`}
              </Text>
            </YStack>
          </Section>

          {isAudit ? (
            <Section title="审核信息">
              <YStack gap={24} width="100%">
                <FormItem
                  label="审核状态"
                  required
                  horizontal
                  labelWidth={80}
                  error={auditError ? '请输入审核状态' : undefined}
                >
                  <RadioGroupField
                    value={audit ?? ''}
                    onChange={(value) =>
                      handleAuditChange(value as AlarmOrderAudit)
                    }
                    orientation="horizontal"
                    disabled={submitting || submitted}
                    options={[
                      { label: '通过', value: 'PASS' },
                      { label: '不通过', value: 'REJECT' },
                    ]}
                  />
                </FormItem>

                <FormItem label="审核备注" horizontal labelWidth={80}>
                  <YStack width="100%" maxW={428} gap={4}>
                    <AppTextArea
                      value={auditRemark}
                      onChangeText={(text) => setAuditRemark(text.slice(0, 200))}
                      placeholder="请输入"
                      numberOfLines={3}
                      disabled={submitting || submitted}
                    />
                    <Text
                      fontSize={12}
                      lineHeight={18}
                      color="$gray10"
                      self="flex-end"
                    >
                      {`${auditRemark.length} / 200`}
                    </Text>
                  </YStack>
                </FormItem>
              </YStack>
            </Section>
          ) : null}

          {submitError ? (
            <Alert variant="error" title="提交失败" message={submitError} />
          ) : null}

          <XStack
            width="100%"
            justify="flex-end"
            items="center"
            gap={10}
            flexWrap="wrap"
            pt={16}
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            {isAudit ? (
              <AppButton
                disabled={submitting || submitted}
                loading={submitting}
                onPress={() => void submitAudit()}
              >
                {submitting ? '提交中…' : '提 交'}
              </AppButton>
            ) : pendingAudit ? (
              <AppButton onPress={gotoAudit}>审核</AppButton>
            ) : null}
            <AppButton variant="default" onPress={() => router.back()}>
              返回
            </AppButton>
          </XStack>
        </>
      )}

      <AppModal
        open={previewUrl !== null}
        onClose={() => setPreviewUrl(null)}
        title="附件预览"
        width={720}
        footer={
          <AppButton variant="default" onPress={() => setPreviewUrl(null)}>
            关闭
          </AppButton>
        }
      >
        <YStack
          width="100%"
          items="center"
          justify="center"
          bg="$background"
          rounded={8}
          p={8}
        >
          {previewUrl ? (
            <Image
              src={previewUrl}
              alt="附件预览"
              width="100%"
              height={360}
              maxW={640}
              objectFit="contain"
              rounded={4}
            />
          ) : null}
        </YStack>
      </AppModal>
    </PageShell>
  )
}
