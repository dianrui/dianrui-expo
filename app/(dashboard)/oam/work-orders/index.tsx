import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { ApiError } from '@/lib/api/client'
import {
  getWorkOrderPage,
  type WorkOrderRow,
  type WorkOrderType,
} from '@/lib/api/work-orders'

const PAGE_SIZE = 10

const TYPE_OPTIONS: { label: string; value: WorkOrderType }[] = [
  { label: '告警消缺', value: 'ALARM_LOSS_ORDER' },
  { label: '巡检', value: 'INSPECTION_ORDER' },
  { label: '组串维护', value: 'STRING_UPHOLD_ORDER' },
]

const TYPE_LABELS: Record<WorkOrderType, string> = {
  ALARM_LOSS_ORDER: '告警消缺单',
  INSPECTION_ORDER: '巡检单',
  STRING_UPHOLD_ORDER: '组串维护单',
}

const STATE_META: Record<
  string,
  { bg: string; color: string; label: string }
> = {
  Complete: { bg: '$green5', color: '$green10', label: '已完成' },
  Processing: { bg: '$blue2', color: '$blue10', label: '进行中' },
  Unstarted: { bg: '$gray3', color: '$gray11', label: '未开始' },
}

const AUDIT_META: Record<string, { bg: string; color: string; label: string }> = {
  NOT_PASS: { bg: '$red5', color: '$red10', label: '未通过' },
  PASS: { bg: '$green5', color: '$green10', label: '已通过' },
  PENDING_AUDIT: { bg: '$yellow5', color: '$yellow10', label: '待审核' },
}

/** 后端枚举只接受这三个值（PendingAudit 会返回“参数有误”） */
const STATE_OPTIONS = [
  { label: '全部', value: '' },
  { label: '未开始', value: 'Unstarted' },
  { label: '进行中', value: 'Processing' },
  { label: '已完成', value: 'Complete' },
]

const AUDIT_OPTIONS = [
  { label: '全部', value: '' },
  { label: '待审核', value: 'PENDING_AUDIT' },
  { label: '已通过', value: 'PASS' },
  { label: '未通过', value: 'NOT_PASS' },
]

type Filters = {
  workOrderAudit: string
  workOrderName: string
  siteName: string
  workOrderState: string
}

const EMPTY_FILTERS: Filters = {
  workOrderAudit: '',
  workOrderName: '',
  siteName: '',
  workOrderState: '',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 只取日期部分（源站列表同样截取前 10 位） */
function datePart(value?: null | string) {
  const text = display(value, '')
  if (!text) return '-'
  return text.slice(0, 10)
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 401) {
      return '未登录或登录已过期，请重新登录后再查询工单。'
    }
    if (error.code === 500) {
      return `工单服务暂时不可用（500）：${error.message}`
    }
    return error.message
  }
  return error instanceof Error ? error.message : '加载工单失败，请稍后重试'
}

function StateTag({ row }: { row: WorkOrderRow }) {
  const code = row.workOrderState ?? ''
  const meta = STATE_META[code]
  const label = meta?.label ?? row.workOrderStateDesc ?? (code || '-')
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(meta?.bg ?? '$gray3') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(meta?.color ?? '$gray11') as any}>
        {label}
      </Text>
    </YStack>
  )
}

function AuditTag({ row }: { row: WorkOrderRow }) {
  const code = row.workOrderAudit ?? ''
  const meta = AUDIT_META[code]
  const label = meta?.label ?? row.workOrderAuditDesc ?? (code || '-')
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(meta?.bg ?? '$gray3') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(meta?.color ?? '$gray11') as any}>
        {label}
      </Text>
    </YStack>
  )
}

function FilterPills({
  label,
  onChange,
  options,
  value,
}: {
  label: string
  onChange: (value: string) => void
  options: { label: string; value: string }[]
  value: string
}) {
  return (
    <YStack gap={6}>
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <XStack gap={6} flexWrap="wrap">
        {options.map((option) => {
          const active = option.value === value
          return (
            <Pressable
              key={option.value || 'all'}
              accessibilityRole="button"
              onPress={() => onChange(option.value)}
            >
              <YStack
                px={12}
                py={6}
                rounded={999}
                borderWidth={1}
                borderColor={active ? '$blue7' : '$borderColor'}
                bg={active ? '$blue2' : '$background'}
              >
                <Text
                  fontSize={12}
                  fontWeight={active ? '600' : '400'}
                  color={active ? '$blue10' : '$gray11'}
                >
                  {option.label}
                </Text>
              </YStack>
            </Pressable>
          )
        })}
      </XStack>
    </YStack>
  )
}

export default function WorkOrderListPage() {
  const router = useRouter()
  const { type } = useLocalSearchParams<{ type?: string }>()
  const initialType: WorkOrderType =
    type === 'INSPECTION_ORDER' || type === 'STRING_UPHOLD_ORDER'
      ? type
      : 'ALARM_LOSS_ORDER'
  const [activeType, setActiveType] = useState<WorkOrderType>(initialType)
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [rows, setRows] = useState<WorkOrderRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const requestSeq = useRef(0)

  const load = useCallback(
    async (type: WorkOrderType, nextPage: number, nextFilters: Filters) => {
      const seq = requestSeq.current + 1
      requestSeq.current = seq
      setLoading(true)
      setError(null)
      try {
        const body = await getWorkOrderPage({
          current: nextPage,
          pageSize: PAGE_SIZE,
          siteName: nextFilters.siteName.trim() || undefined,
          workOrderAudit: nextFilters.workOrderAudit || undefined,
          workOrderName: nextFilters.workOrderName.trim() || undefined,
          workOrderState: nextFilters.workOrderState || undefined,
          workOrderType: type,
        })
        // 快速切换类型 / 翻页时丢弃过期响应
        if (seq !== requestSeq.current) return
        setRows(Array.isArray(body.data) ? body.data : [])
        setTotal(typeof body.total === 'number' ? body.total : 0)
        setPage(nextPage)
      } catch (err) {
        if (seq !== requestSeq.current) return
        setRows([])
        setTotal(0)
        setPage(1)
        setError(errorText(err))
      } finally {
        if (seq === requestSeq.current) setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load('ALARM_LOSS_ORDER', 1, EMPTY_FILTERS)
  }, [load])

  const updateFilter = useCallback((key: keyof Filters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }, [])

  const handleTypeChange = useCallback(
    (next: WorkOrderType) => {
      if (next === activeType) return
      setActiveType(next)
      // 与源站切换路由时一致：切换类型后清空筛选条件并从第一页重新查询
      setFilters(EMPTY_FILTERS)
      void load(next, 1, EMPTY_FILTERS)
    },
    [activeType, load]
  )

  const handleQuery = useCallback(() => {
    void load(activeType, 1, filters)
  }, [activeType, filters, load])

  const handleReset = useCallback(() => {
    setFilters(EMPTY_FILTERS)
    void load(activeType, 1, EMPTY_FILTERS)
  }, [activeType, load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const typeLabel = TYPE_LABELS[activeType]

  const columns: DataTableColumn<WorkOrderRow>[] = [
    {
      key: 'number',
      title: '工单编号',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={1}>
          {display(row.workOrderNumber ?? row.number ?? row.id)}
        </Text>
      ),
    },
    {
      key: 'workOrderName',
      title: '名称',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.workOrderName)}
        </Text>
      ),
    },
    {
      key: 'siteName',
      title: '电站',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'workOrderType',
      title: '工单类型',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(
            row.workOrderTypeDesc ??
              TYPE_LABELS[row.workOrderType as WorkOrderType] ??
              row.workOrderType
          )}
        </Text>
      ),
    },
    ...(activeType === 'INSPECTION_ORDER'
      ? [
          {
            key: 'inspectionType',
            title: '巡检类型',
            width: 110,
            render: (row: WorkOrderRow) => (
              <Text fontSize={12} color="$color" numberOfLines={2}>
                {display(row.inspectionTypeDesc ?? row.inspectionType)}
              </Text>
            ),
          } satisfies DataTableColumn<WorkOrderRow>,
        ]
      : []),
    {
      key: 'responsiblePerson',
      title: '工作负责人',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.responsiblePerson)}
        </Text>
      ),
    },
    {
      key: 'operationMan',
      title: '接单人',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.operationMan)}
        </Text>
      ),
    },
    {
      key: 'workOrderState',
      title: '工单状态',
      width: 100,
      render: (row) => <StateTag row={row} />,
    },
    {
      key: 'workOrderAudit',
      title: '审核状态',
      width: 100,
      render: (row) => <AuditTag row={row} />,
    },
    {
      key: 'actualProcessingStartTime',
      title: '开始时间',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {datePart(row.actualProcessingStartTime)}
        </Text>
      ),
    },
    {
      key: 'actualProcessingEndTime',
      title: '完成时间',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {datePart(row.actualProcessingEndTime)}
        </Text>
      ),
    },
    {
      key: 'operation',
      title: '操作',
      width: 80,
      render: (row) => {
        const rowType = (row.workOrderType ?? activeType) as WorkOrderType
        const pathname =
          rowType === 'ALARM_LOSS_ORDER'
            ? '/oam/work-orders/alarm-detail'
            : rowType === 'INSPECTION_ORDER'
              ? '/oam/work-orders/inspection'
              : '/oam/work-orders/detail'
        return (
          <Pressable
            onPress={() =>
              router.push({ pathname, params: { id: row.id, type: rowType } } as any)
            }
          >
            <Text fontSize={12} color="$blue10">
              查看
            </Text>
          </Pressable>
        )
      },
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="工单列表" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          工单列表
        </Text>
        <Text fontSize={13} color="$gray10">
          当前类型：{typeLabel} · 共 {total} 条 · 数据来自 aofeine 工单服务
        </Text>
        <Text fontSize={12} color="$gray10">
          列表接口支持名称、电站、工单状态、审核状态筛选；时间范围筛选接口暂未提供。
        </Text>
      </YStack>

      <XStack gap={8} flexWrap="wrap">
        {TYPE_OPTIONS.map((option) => (
          <AppButton
            key={option.value}
            size="sm"
            variant={option.value === activeType ? 'primary' : 'outline'}
            onPress={() => handleTypeChange(option.value)}
          >
            {option.label}
          </AppButton>
        ))}
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={12}
      >
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={200} gap={6}>
            <Text fontSize={12} color="$gray10">
              名称
            </Text>
            <AppInput
              value={filters.workOrderName}
              onChangeText={(text) => updateFilter('workOrderName', text)}
              placeholder="工单名称"
            />
          </YStack>
          <YStack flex={1} minW={200} gap={6}>
            <Text fontSize={12} color="$gray10">
              电站
            </Text>
            <AppInput
              value={filters.siteName}
              onChangeText={(text) => updateFilter('siteName', text)}
              placeholder="电站名称"
            />
          </YStack>
          <XStack gap={8}>
            <AppButton size="sm" onPress={handleQuery}>
              查询
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={handleReset}>
              重置
            </AppButton>
          </XStack>
        </XStack>

        <FilterPills
          label="工单状态"
          value={filters.workOrderState}
          onChange={(value) => updateFilter('workOrderState', value)}
          options={STATE_OPTIONS}
        />

        <FilterPills
          label="审核状态"
          value={filters.workOrderAudit}
          onChange={(value) => updateFilter('workOrderAudit', value)}
          options={AUDIT_OPTIONS}
        />
      </YStack>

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
            加载工单失败：{error}
          </Text>
          <XStack>
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => void load(activeType, 1, filters)}
            >
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : error ? null : rows.length === 0 ? (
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
            暂无{typeLabel}
          </Text>
          <Text fontSize={12} color="$gray10" text="center">
            当前筛选条件下没有记录，可调整名称、电站或状态后重新查询。
          </Text>
        </YStack>
      ) : (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <DataTable columns={columns} rows={rows} />
        </YStack>
      )}

      {error ? null : (
        <TablePager
          loading={loading}
          onNext={() => void load(activeType, page + 1, filters)}
          onPrev={() => void load(activeType, page - 1, filters)}
          page={page}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={total}
        />
      )}
    </YStack>
  )
}
