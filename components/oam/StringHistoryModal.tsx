import { useCallback, useEffect, useMemo, useState } from 'react'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { ChartCard } from '@/components/kit/ChartCard'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal } from '@/components/kit/Modal'
import { TableTabs } from '@/components/kit/TableTabs'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { success, warning } from '@/theme/colors'
import { getHistoryDev, type HistorySeries } from '@/lib/api/monitor'
import { getStringUpholdDetail, type StringUpholdItem } from '@/lib/api/work-order-detail'
import { getWorkOrderPage, type WorkOrderRow } from '@/lib/api/work-orders'

/**
 * 组串历史记录
 *
 * 数据来自设备监测同一个历史接口 `POST /aofei-online-monitor/app/power_device/getHistoryDev`：
 * - 发电量：逆变器整机 `GENERATION` 曲线（取「当日发电量」）；
 * - 直流电流：`CURRENT_DC` 会返回多条曲线（每条对应一个组串），按组串编号匹配；
 * - 工单历史：按电站查组串维护单，再按逆变器 SN + 组串编号匹配历史工单。
 *
 * 源站没有单独的「组串历史」接口，这里复用逆变器历史监控与组串维护单详情，避免造假数据。
 */

type Metric = 'CURRENT_DC' | 'GENERATION' | 'WORK_ORDER'

export type StringHistoryModalProps = {
  /** 组串所属逆变器名称（弹窗标题用） */
  deviceName?: string
  /** 组串所属逆变器 SN（查询参数） */
  deviceSn: string
  onClose: () => void
  open: boolean
  /** 组串编号，如 PV1 / 1 */
  pvIndex: string
  /** 电站名称（工单历史查询参数） */
  siteName?: string
  /** 组串编码（表格里的组串名称） */
  stringName?: string
}

const METRICS: Array<{ label: string; value: Metric }> = [
  { label: '发电量(kWh)', value: 'GENERATION' },
  { label: '直流电流(A)', value: 'CURRENT_DC' },
  { label: '工单历史', value: 'WORK_ORDER' },
]

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

function formatDateTime(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function defaultRange() {
  const now = new Date()
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return [formatDateTime(start), formatDateTime(now)] as const
}

function timeLabel(value: string) {
  const text = String(value ?? '').trim()
  if (!text) return '-'
  const parts = text.split(/[T ]/)
  const clock = parts.length > 1 ? parts[parts.length - 1] ?? text : text
  return /^\d{1,2}:\d{2}(:\d{2})?$/.test(clock) ? clock.slice(0, 5) : clock
}

/** 5 分钟粒度一天约 288 个点：时间轴只显示约 16 个不重叠的标签。 */
function sparseLabels(labels: string[]) {
  const every = Math.max(1, Math.ceil(labels.length / 16))
  return labels.map((label, index) =>
    index % every === 0 || index === labels.length - 1
      ? label
      : '\u200B'.repeat(index + 1)
  )
}

function pvNumber(value: string) {
  const match = String(value ?? '').match(/(\d+)/)
  return match ? Number(match[1]) : null
}

/** 从 `[{ category, echartVOList }]` 里挑出当前组串的曲线。 */
function pickSeries(list: HistorySeries[], pvIndex: string, metric: Metric) {
  if (list.length === 0) return null
  // 发电量接口同时返回「累计发电量」和「当日发电量」，历史曲线用当日值更有意义。
  if (metric === 'GENERATION') {
    return list.find((item) => String(item.category ?? '').includes('当日')) ?? list[0] ?? null
  }
  const target = pvNumber(pvIndex)
  if (target === null) return list[0] ?? null
  const matched = list.find((item) => {
    const match = String(item.category ?? '').match(/(\d+)\s*$/)
    return match ? Number(match[1]) === target : false
  })
  return matched ?? list[0] ?? null
}

type OrderHistoryRow = {
  item: StringUpholdItem
  order: WorkOrderRow
}

const ORDER_STATE_LABELS: Record<string, string> = {
  Complete: '已完成',
  Processing: '进行中',
  Unstarted: '未开始',
}

const AUDIT_LABELS: Record<string, string> = {
  NotAudit: '未审核',
  NotPass: '审核驳回',
  PASS: '审核通过',
  Pass: '审核通过',
}

const CHECK_RESULT_LABELS: Record<string, string> = {
  A: '接线脱落',
  B: '污染严重',
  C: '遮挡',
  D: '设备故障',
  E: '其他',
}

const HEALTH_LABELS: Record<number, string> = {
  0: '差',
  1: '可',
  2: '中',
  3: '良',
  4: '优',
}

function orderStateVariant(state?: null | string): TagVariant {
  switch (state) {
    case 'Complete': {
      return 'success'
    }
    case 'Processing': {
      return 'processing'
    }
    case 'Unstarted': {
      return 'default'
    }
    default: {
      return 'default'
    }
  }
}

function healthVariant(level: number): TagVariant {
  if (level >= 4) return 'success'
  if (level >= 3) return 'processing'
  if (level >= 2) return 'warning'
  return 'error'
}

function displayText(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function checkResultText(item: StringUpholdItem) {
  const code = String(item.checkResult ?? '').trim()
  if (!code) return '-'
  const label = item.checkResultDesc || CHECK_RESULT_LABELS[code] || code
  const remark = String(item.checkResultRemark ?? '').trim()
  return remark ? `${label}：${remark}` : label
}

export function StringHistoryModal({
  deviceName,
  deviceSn,
  onClose,
  open,
  pvIndex,
  siteName,
  stringName,
}: StringHistoryModalProps) {
  const { brandColor } = useTemplateConfig()
  const initial = useMemo(defaultRange, [])
  const [metric, setMetric] = useState<Metric>('GENERATION')
  const [start, setStart] = useState(initial[0])
  const [end, setEnd] = useState(initial[1])
  const [seriesList, setSeriesList] = useState<HistorySeries[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [matchedCategory, setMatchedCategory] = useState('')
  const [orders, setOrders] = useState<OrderHistoryRow[]>([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState<null | string>(null)

  const fetchHistory = useCallback(
    async (next: { end: string; metric: Metric; start: string }) => {
      if (!deviceSn) {
        setSeriesList([])
        setError('缺少逆变器 SN，无法查询历史数据')
        setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const data = await getHistoryDev({
          deviceParameterEnum: next.metric,
          endTime: next.end,
          sn: deviceSn,
          startTime: next.start,
        })
        const list = Array.isArray(data) ? data : []
        setSeriesList(list)
        const picked = pickSeries(list, pvIndex, next.metric)
        setMatchedCategory(String(picked?.category ?? ''))
      } catch (err) {
        setSeriesList([])
        setError(err instanceof Error ? err.message : '历史数据加载失败')
      } finally {
        setLoading(false)
      }
    },
    [deviceSn, pvIndex]
  )

  /**
   * 工单历史：先按电站查组串维护单，再逐单读详情，按「逆变器 SN + 组串编号」
   * 匹配出当前组串参与过的任务。电站下组串维护单通常不多，限制最多查 50 单。
   */
  const loadOrders = useCallback(async () => {
    if (!siteName) {
      setOrders([])
      setOrdersError('缺少电站名称，无法查询工单历史')
      return
    }
    setOrdersLoading(true)
    setOrdersError(null)
    try {
      const body = await getWorkOrderPage({
        current: 1,
        pageSize: 100,
        siteName,
        workOrderType: 'STRING_UPHOLD_ORDER',
      })
      const list = (body.data ?? []).filter(
        (order) => order?.id !== undefined && order?.id !== null
      )
      const targetPv = pvNumber(pvIndex)
      const details = await Promise.all(
        list.slice(0, 50).map(async (order) => {
          try {
            const detail = await getStringUpholdDetail(String(order.id))
            return { items: detail?.data ?? [], order }
          } catch {
            return { items: [], order }
          }
        })
      )
      const rows: OrderHistoryRow[] = []
      for (const { items, order } of details) {
        for (const item of items) {
          const sn = String(item.inverterSn ?? '').trim()
          if (sn && sn !== deviceSn) continue
          if (targetPv === null || pvNumber(String(item.stringName ?? '')) !== targetPv) continue
          rows.push({ item, order })
        }
      }
      rows.sort((a, b) =>
        String(b.order.appointTime ?? b.order.createdDate ?? '').localeCompare(
          String(a.order.appointTime ?? a.order.createdDate ?? '')
        )
      )
      setOrders(rows)
    } catch (err) {
      setOrders([])
      setOrdersError(err instanceof Error ? err.message : '工单历史加载失败')
    } finally {
      setOrdersLoading(false)
    }
  }, [deviceSn, pvIndex, siteName])

  useEffect(() => {
    if (!open) return
    const range = defaultRange()
    setStart(range[0])
    setEnd(range[1])
    setMetric('GENERATION')
    setSeriesList([])
    setMatchedCategory('')
    setError(null)
    setOrders([])
    setOrdersError(null)
    void fetchHistory({ end: range[1], metric: 'GENERATION', start: range[0] })
  }, [fetchHistory, open])

  const view = useMemo(() => {
    if (metric === 'WORK_ORDER') return null
    const picked = pickSeries(seriesList, pvIndex, metric)
    const points = (picked?.echartVOList ?? [])
      .map((point) => ({ time: String(point.time ?? ''), value: Number(point.data) }))
      .filter((point) => Number.isFinite(point.value))
    if (points.length === 0) return null
    return {
      categories: sparseLabels(points.map((point) => timeLabel(point.time))),
      series: [
        {
          color: metric === 'GENERATION' ? brandColor : warning[500],
          data: points.map((point) => point.value),
          name: metric === 'GENERATION' ? '当日发电量(kWh)' : `直流电流${pvIndex}(A)`,
        },
      ],
      values: points.map((point) => point.value),
    }
  }, [brandColor, metric, pvIndex, seriesList])

  const summary = useMemo(() => {
    if (!view || view.values.length === 0) return null
    const values = view.values
    return {
      avg: values.reduce((sum, value) => sum + value, 0) / values.length,
      max: Math.max(...values),
      min: Math.min(...values),
    }
  }, [view])

  const orderColumns: DataTableColumn<OrderHistoryRow>[] = [
    {
      key: 'workOrderName',
      title: '工单名称',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {displayText(row.order.workOrderName)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'workOrderState',
      title: '状态',
      width: 80,
      render: (row) => (
        <Tag size="sm" variant={orderStateVariant(row.order.workOrderState)}>
          {ORDER_STATE_LABELS[String(row.order.workOrderState ?? '')] ??
            displayText(row.order.workOrderState)}
        </Tag>
      ),
    },
    {
      key: 'responsiblePerson',
      title: '工作负责人',
      width: 90,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {displayText(row.order.responsiblePerson)}
        </Text>
      ),
    },
    {
      key: 'operationMan',
      title: '接单人',
      width: 80,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {displayText(row.order.operationMan)}
        </Text>
      ),
    },
    {
      key: 'appointTime',
      title: '派单时间',
      width: 145,
      render: (row) => (
        <Text fontSize={13} color="$color" numberOfLines={1}>
          {displayText(row.order.appointTime ?? row.order.createdDate)}
        </Text>
      ),
    },
    {
      key: 'completeTime',
      title: '完成时间',
      width: 145,
      render: (row) => (
        <Text fontSize={13} color="$color" numberOfLines={1}>
          {displayText(row.order.actualProcessingEndTime)}
        </Text>
      ),
    },
    {
      key: 'checkResult',
      title: '检查结果/修复',
      width: 190,
      render: (row) => (
        <Text fontSize={13} color="$color" numberOfLines={2}>
          {checkResultText(row.item)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'audit',
      title: '审核',
      width: 80,
      render: (row) => (
        <Text fontSize={13} color="$color" numberOfLines={1}>
          {AUDIT_LABELS[String(row.order.workOrderAudit ?? '')] ??
            displayText(row.order.workOrderAudit)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'health',
      title: '组串状态',
      width: 80,
      render: (row) => {
        const level = Number(row.item.stringHealthLevel ?? 0)
        return (
          <Tag size="sm" variant={healthVariant(level)}>
            {HEALTH_LABELS[level] ?? String(level)}
          </Tag>
        )
      },
    },
    {
      key: 'remark',
      title: '备注',
      width: 140,
      render: (row) => (
        <Text fontSize={13} color="$gray10" numberOfLines={2}>
          {displayText(row.item.remark ?? row.order.remark)}
        </Text>
      ),
    },
  ]

  return (
    <AppModal
      open={open}
      onClose={onClose}
      title={`组串历史记录${stringName ? ` · ${stringName}` : ''}`}
      width={1280}
      footer={
        <XStack justify="flex-end" width="100%">
          <AppButton variant="default" onPress={onClose}>
            关闭
          </AppButton>
        </XStack>
      }
    >
      <YStack width="100%" gap={12}>
        <Text fontSize={12} color="$gray10">
          {deviceName ? `${deviceName} · ` : ''}
          逆变器 SN：{deviceSn || '-'} · 组串 {pvIndex || '-'}
        </Text>

        <TableTabs
          tabs={METRICS.map((item) => ({ label: item.label, value: item.value }))}
          value={metric}
          onChange={(next) => {
            const nextMetric = next as Metric
            setMetric(nextMetric)
            if (nextMetric === 'WORK_ORDER') {
              void loadOrders()
              return
            }
            void fetchHistory({ end, metric: nextMetric, start })
          }}
        />

        {metric === 'WORK_ORDER' ? (
          <YStack width="100%" gap={12}>
            <XStack width="100%" items="center" justify="space-between" gap={12} flexWrap="wrap">
              <YStack gap={2}>
                <Text fontSize={14} fontWeight="500" color="$color">
                  组串 {pvIndex} 的工单历史（{orders.length}）
                </Text>
                <Text fontSize={12} color="$gray10">
                  按电站组串维护单匹配，最多展示最近 50 张工单
                </Text>
              </YStack>
              <AppButton
                size="sm"
                variant="default"
                loading={ordersLoading}
                onPress={() => void loadOrders()}
              >
                刷新
              </AppButton>
            </XStack>

            {ordersError ? (
              <Alert variant="error" title="工单历史加载失败" message={ordersError} />
            ) : null}

            {ordersLoading ? (
              <XStack width="100%" items="center" justify="center" py={60}>
                <Spinner size="large" color="$gray9" />
              </XStack>
            ) : orders.length === 0 ? (
              <EmptyState text="暂无工单历史" />
            ) : (
              <DataTable
                columns={orderColumns}
                rows={orders}
                size="small"
                emptyText="暂无工单历史"
                rowKey={(row) => `${row.order.id}-${row.item.id}`}
              />
            )}
          </YStack>
        ) : (
          <>
            <XStack width="100%" items="flex-end" gap={12} flexWrap="wrap">
              <YStack width={190}>
                <DateField
                  mode="datetime"
                  onChange={setStart}
                  placeholder="开始时间"
                  size="sm"
                  value={start}
                />
              </YStack>
              <Text fontSize={14} color="$gray10">
                至
              </Text>
              <YStack width={190}>
                <DateField
                  mode="datetime"
                  onChange={setEnd}
                  placeholder="结束时间"
                  size="sm"
                  value={end}
                />
              </YStack>
              <AppButton
                variant="primary"
                loading={loading}
                onPress={() => void fetchHistory({ end, metric, start })}
              >
                查询
              </AppButton>
            </XStack>

            {error ? <Alert variant="error" title="加载失败" message={error} /> : null}

            {metric === 'CURRENT_DC' && matchedCategory ? (
              <Text fontSize={12} color="$gray10">
                已匹配曲线：{matchedCategory}
              </Text>
            ) : null}

            <ChartCard
              extra={
                <Text fontSize={12} color="$gray9">
                  {metric === 'GENERATION' ? '当日发电量' : `组串 ${pvIndex} 直流电流`}
                </Text>
              }
              title="历史曲线"
            >
              {loading ? (
                <XStack width="100%" items="center" justify="center" py={60}>
                  <Spinner size="large" color="$gray9" />
                </XStack>
              ) : view ? (
                <SimpleAreaChart
                  categories={view.categories}
                  height={360}
                  series={view.series}
                />
              ) : (
                <EmptyState text="暂无数据" />
              )}
            </ChartCard>

            {summary ? (
              <XStack width="100%" gap={12} flexWrap="wrap">
                {[
                  { color: success[600], label: '最大值', value: summary.max },
                  { color: warning[600], label: '平均值', value: summary.avg },
                  { color: brandColor, label: '最小值', value: summary.min },
                ].map((item) => (
                  <YStack
                    key={item.label}
                    flex={1}
                    minW={140}
                    p={12}
                    rounded={8}
                    borderWidth={1}
                    borderColor="$borderColor"
                    gap={4}
                  >
                    <Text fontSize={12} color="$gray10">
                      {item.label}
                    </Text>
                    <Text fontSize={20} fontWeight="600" color={item.color as never}>
                      {item.value.toFixed(2)}
                    </Text>
                  </YStack>
                ))}
              </XStack>
            ) : null}
          </>
        )}
      </YStack>
    </AppModal>
  )
}
