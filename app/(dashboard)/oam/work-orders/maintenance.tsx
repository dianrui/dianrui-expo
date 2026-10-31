import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { ApiError } from '@/lib/api/client'
import { getMaintenancePage, type MaintenanceRow } from '@/lib/api/maintenance'

const PAGE_SIZE = 10

/** 巡检记录固定展示的工单类型（源站同样硬编码“巡检单”） */
const WORK_ORDER_TYPE_LABEL = '巡检单'

/** 状态展示元信息（文案与色值取自源站 stateLabel / stateColor） */
const STATE_META: Record<
  string,
  { bg: string; color: string; label: string }
> = {
  Complete: { bg: '$green5', color: '$green10', label: '已完成' },
  Notpass: { bg: '$red5', color: '$red10', label: '未通过' },
  Pass: { bg: '$green5', color: '$green10', label: '通过' },
  Processing: { bg: '$blue2', color: '$blue10', label: '进行中' },
  Unstarted: { bg: '$gray3', color: '$gray11', label: '未开始' },
}

/** 状态筛选值沿用源站枚举（后端只识别这 5 个值） */
const STATE_OPTIONS = [
  { label: '全部', value: '' },
  { label: '未开始', value: 'Unstarted' },
  { label: '进行中', value: 'Processing' },
  { label: '已完成', value: 'Complete' },
  { label: '通过', value: 'Pass' },
  { label: '未通过', value: 'Notpass' },
]

type Filters = {
  name: string
  number: string
  workOrderState: string
}

const EMPTY_FILTERS: Filters = {
  name: '',
  number: '',
  workOrderState: '',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 401) {
      return '未登录或登录已过期，请重新登录后再查询巡检记录。'
    }
    if (error.code === 500) {
      return `巡检记录服务暂时不可用（500）：${error.message}`
    }
    return error.message
  }
  return error instanceof Error ? error.message : '加载巡检记录失败，请稍后重试'
}

function StateTag({ row }: { row: MaintenanceRow }) {
  const code = row.workOrderState ?? ''
  const meta = STATE_META[code]
  const label = meta?.label ?? (code || '-')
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

export default function MaintenanceListPage() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  /** 最近一次已提交的筛选条件：翻页时复用，避免带上未提交的输入 */
  const [appliedFilters, setAppliedFilters] = useState<Filters>(EMPTY_FILTERS)
  const [rows, setRows] = useState<MaintenanceRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const requestSeq = useRef(0)

  const load = useCallback(async (nextPage: number, nextFilters: Filters) => {
    const seq = requestSeq.current + 1
    requestSeq.current = seq
    setLoading(true)
    setError(null)
    try {
      const body = await getMaintenancePage({
        current: nextPage,
        pageSize: PAGE_SIZE,
        name: nextFilters.name.trim() || undefined,
        number: nextFilters.number.trim() || undefined,
        workOrderState: nextFilters.workOrderState || undefined,
      })
      // 快速翻页 / 连续查询时丢弃过期响应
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
  }, [])

  useEffect(() => {
    void load(1, EMPTY_FILTERS)
  }, [load])

  const updateFilter = useCallback((key: keyof Filters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }, [])

  const handleQuery = useCallback(() => {
    setAppliedFilters(filters)
    void load(1, filters)
  }, [filters, load])

  const handleReset = useCallback(() => {
    setFilters(EMPTY_FILTERS)
    setAppliedFilters(EMPTY_FILTERS)
    void load(1, EMPTY_FILTERS)
  }, [load])

  const goPage = useCallback(
    (nextPage: number) => {
      void load(nextPage, appliedFilters)
    },
    [appliedFilters, load]
  )

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<MaintenanceRow>[] = [
    {
      key: 'number',
      title: '编号',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={1}>
          {display(row.number)}
        </Text>
      ),
    },
    {
      key: 'name',
      title: '名称',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'workOrderType',
      title: '工单类型',
      width: 100,
      render: () => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {WORK_ORDER_TYPE_LABEL}
        </Text>
      ),
    },
    {
      key: 'siteNames',
      title: '电站',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.siteNames)}
        </Text>
      ),
    },
    {
      key: 'startTime',
      title: '开始时间',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.startTime)}
        </Text>
      ),
    },
    {
      key: 'completeTime',
      title: '完成时间',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.completeTime)}
        </Text>
      ),
    },
    {
      key: 'chargePerson',
      title: '负责人',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.chargePerson)}
        </Text>
      ),
    },
    {
      key: 'workOrderState',
      title: '状态',
      width: 100,
      render: (row) => <StateTag row={row} />,
    },
    {
      key: 'createdDate',
      title: '创建时间',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.createdDate)}
        </Text>
      ),
    },
    {
      key: 'createPerson',
      title: '创建人',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.createPerson)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="巡检记录" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          巡检记录
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 条 · 数据来自 aofeine 工单服务
        </Text>
        <Text fontSize={12} color="$gray10">
          列表接口支持编号、名称、工单状态筛选；无数据时显示空状态，不生成占位行。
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
          <YStack flex={1} minW={180} gap={6}>
            <Text fontSize={12} color="$gray10">
              编号
            </Text>
            <AppInput
              value={filters.number}
              onChangeText={(text) => updateFilter('number', text)}
              placeholder="请输入编号"
            />
          </YStack>
          <YStack flex={1} minW={180} gap={6}>
            <Text fontSize={12} color="$gray10">
              名称
            </Text>
            <AppInput
              value={filters.name}
              onChangeText={(text) => updateFilter('name', text)}
              placeholder="请输入名称"
            />
          </YStack>
          <XStack gap={8}>
            <AppButton size="sm" disabled={loading} onPress={handleQuery}>
              查询
            </AppButton>
            <AppButton
              size="sm"
              variant="outline"
              disabled={loading}
              onPress={handleReset}
            >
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
            加载巡检记录失败：{error}
          </Text>
          <XStack>
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => void load(page, appliedFilters)}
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
            暂无巡检记录
          </Text>
          <Text fontSize={12} color="$gray10" text="center">
            当前筛选条件下没有记录（该接口对部分账号返回 0
            条），可调整编号、名称或工单状态后重新查询。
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
          onNext={() => goPage(page + 1)}
          onPrev={() => goPage(page - 1)}
          page={page}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={total}
        />
      )}
    </YStack>
  )
}
