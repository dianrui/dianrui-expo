import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { useSessionState } from '@/lib/useSessionState'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal } from '@/components/kit/Modal'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { AppInput } from '@/components/form/Input'
import { AppSelect, type SelectOption } from '@/components/form/Select'
import { Checkbox } from '@/components/form/Checkbox'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { ApiError, requestBody } from '@/lib/api/client'
import { type WorkOrderRow, type WorkOrderType } from '@/lib/api/work-orders'

/**
 * 告警消缺工单列表 —— 对照 aofeine-yz
 * `oam/devops/work-order/alarm/list.vue`：
 *
 *   页头 → 筛选卡（名称 / 电站 / 工作负责人 / 接单人 / 工单状态 / 审核状态）
 *   → 表格卡（工具栏：一键派单 + 刷新 / 密度 / 列设置）
 *   → 表格（名称 / 电站 / 工单类型 / 开始时间 / 完成时间 / 工作负责人 /
 *     接单人 / 工单状态 / 审核状态 / 创建时间 / 创建人 / 操作）
 *   → 分页（10 / 20 / 50）
 *   → 行操作（查看 / 审核）与审核备注弹窗。
 *
 * 顶部「工单类型」由路由参数决定：`/oam/work-orders?type=ALARM_LOSS_ORDER`
 * 渲染本页；巡检 / 组串维护类型重定向到 `inspection` 列表页（源站按路由
 * 区分两张列表页）。
 *
 * 列表接口：与 `@/lib/api/work-orders.getWorkOrderPage` 同一地址 / envelope，
 * 因 lib 参数白名单缺「工作负责人 / 接单人」而用 `requestBody` 直接调用；
 * 分页、错误处理与空态保持原实现。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50]
const DEFAULT_PAGE_SIZE = 10

/** 源站 `stateLabel` / `stateStatus`（告警列表用「处理中」） */
const STATE_LABELS: Record<string, string> = {
  Complete: '已完成',
  Processing: '处理中',
  Unstarted: '未开始',
}

const STATE_TAGS: Record<string, TagVariant> = {
  Complete: 'success',
  Processing: 'processing',
  Unstarted: 'default',
}

/** 源站 `auditLabel` / `auditStatus`（告警单为 REJECT 不通过） */
const AUDIT_LABELS: Record<string, string> = {
  PASS: '通过',
  PENDING_AUDIT: '待审核',
  REJECT: '不通过',
}

const AUDIT_TAGS: Record<string, TagVariant> = {
  PASS: 'success',
  PENDING_AUDIT: 'warning',
  REJECT: 'error',
}

const STATE_OPTIONS: SelectOption[] = Object.entries(STATE_LABELS).map(
  ([value, label]) => ({ label, value })
)
const AUDIT_OPTIONS: SelectOption[] = Object.entries(AUDIT_LABELS).map(
  ([value, label]) => ({ label, value })
)

/** 列设置（源站 `ALL_COLUMN_KEYS` / `baseColumns`） */
const OPTIONAL_COLUMNS = [
  { key: 'workOrderName', label: '名称' },
  { key: 'siteName', label: '电站' },
  { key: 'workOrderType', label: '工单类型' },
  { key: 'actualProcessingStartTime', label: '开始时间' },
  { key: 'actualProcessingEndTime', label: '完成时间' },
  { key: 'responsiblePerson', label: '工作负责人' },
  { key: 'operationMan', label: '接单人' },
  { key: 'workOrderState', label: '工单状态' },
  { key: 'workOrderAudit', label: '审核状态' },
  { key: 'createdDate', label: '创建时间' },
  { key: 'createPerson', label: '创建人' },
]

/* -------------------------------------------------------------------------- */
/* 列表接口                                                                    */
/* -------------------------------------------------------------------------- */

const WORK_ORDER_URL = '/api/aofei-work-order/v2/workOrder/getWorkOrder'

type AlarmPageParams = {
  current: number
  operationMan?: string
  pageSize: number
  responsiblePerson?: string
  siteName?: string
  workOrderAudit?: string
  workOrderName?: string
  workOrderState?: string
  workOrderType: WorkOrderType
}

/**
 * 告警消缺工单分页
 *
 * 与 `@/lib/api/work-orders.getWorkOrderPage` 同一接口 / 同一 envelope 处理，
 * 但源站 `alarm/list.vue` 额外按「工作负责人 / 接单人」过滤，而 lib 的参数
 * 白名单尚未包含这两个字段，因此这里用 `requestBody` 直接调用（保留 `total`）。
 */
function getAlarmOrderPage(params: AlarmPageParams) {
  return requestBody<WorkOrderRow[] | null>(WORK_ORDER_URL, { params })
}

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 只取日期部分（源站 `formatDate`） */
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

function toggleKey(list: string[], key: string) {
  return list.includes(key)
    ? list.filter((item) => item !== key)
    : [...list, key]
}

/* -------------------------------------------------------------------------- */
/* 路由入口：巡检 / 组串类型转交独立列表页                                      */
/* -------------------------------------------------------------------------- */

export default function WorkOrderListRoute() {
  const params = useLocalSearchParams<{ type?: string }>()
  const type = Array.isArray(params.type) ? params.type[0] : params.type

  if (type === 'INSPECTION_ORDER' || type === 'STRING_UPHOLD_ORDER') {
    return (
      <Redirect
        href={
          {
            pathname: '/oam/work-orders/inspection',
            params: { type },
          } as any
        }
      />
    )
  }

  return <AlarmWorkOrderList />
}

/* -------------------------------------------------------------------------- */
/* 列表                                                                       */
/* -------------------------------------------------------------------------- */

type Filters = {
  operationMan: string
  responsiblePerson: string
  siteName: string
  workOrderAudit: string
  workOrderName: string
  workOrderState: string
}

const EMPTY_FILTERS: Filters = {
  operationMan: '',
  responsiblePerson: '',
  siteName: '',
  workOrderAudit: '',
  workOrderName: '',
  workOrderState: '',
}

const ALARM_TYPE: WorkOrderType = 'ALARM_LOSS_ORDER'

function AlarmWorkOrderList() {
  const router = useRouter()

  const [filters, setFilters] = useSessionState<Filters>('oam.workOrders.filters', EMPTY_FILTERS)
  const [rows, setRows] = useState<WorkOrderRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(
    OPTIONAL_COLUMNS.map((column) => column.key)
  )

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 审核备注
  const [remarkOpen, setRemarkOpen] = useState(false)
  const [remarkText, setRemarkText] = useState('')

  const requestSeq = useRef(0)

  const load = useCallback(
    async (
      nextPage: number,
      nextSize: number,
      nextFilters: Filters,
      options?: { append?: boolean }
    ) => {
      const seq = requestSeq.current + 1
      requestSeq.current = seq
      setLoading(true)
      setError(null)
      try {
        const body = await getAlarmOrderPage({
          current: nextPage,
          operationMan: nextFilters.operationMan.trim() || undefined,
          pageSize: nextSize,
          responsiblePerson: nextFilters.responsiblePerson.trim() || undefined,
          siteName: nextFilters.siteName.trim() || undefined,
          workOrderAudit: nextFilters.workOrderAudit || undefined,
          workOrderName: nextFilters.workOrderName.trim() || undefined,
          workOrderState: nextFilters.workOrderState || undefined,
          workOrderType: ALARM_TYPE,
        })
        // 快速翻页时丢弃过期响应
        if (seq !== requestSeq.current) return
        const list = Array.isArray(body.data) ? body.data : []
        // 手机「加载更多」：追加到已有列表
        if (options?.append) setRows((prev) => [...prev, ...list])
        else setRows(list)
        setTotal(typeof body.total === 'number' ? body.total : 0)
        setPage(nextPage)
        setPageSize(nextSize)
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
    void load(1, DEFAULT_PAGE_SIZE, filters)
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const updateFilter = useCallback((key: keyof Filters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }, [])

  const handleQuery = () => {
    setNotice(null)
    void load(1, pageSize, filters)
  }

  const handleReset = () => {
    setFilters(EMPTY_FILTERS)
    setNotice(null)
    void load(1, pageSize, EMPTY_FILTERS)
  }

  const refresh = () => {
    setNotice('刷新成功')
    void load(page, pageSize, filters)
  }

  const toggleDensity = () =>
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))

  const openColumnSetting = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const applyColumnSetting = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setVisibleKeys(
      OPTIONAL_COLUMNS.map((column) => column.key).filter((key) =>
        draftKeys.includes(key)
      )
    )
    setColumnOpen(false)
    setNotice('列设置已更新')
  }

  const showAuditRemark = (row: WorkOrderRow) => {
    setRemarkText(display(row.auditRemark, '暂无审核备注'))
    setRemarkOpen(true)
  }

  const allColumns: DataTableColumn<WorkOrderRow>[] = [
    {
      key: 'workOrderName',
      title: '名称',
      width: 220,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.workOrderName)}
        </Text>
      ),
    },
    {
      key: 'siteName',
      title: '电站',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'workOrderType',
      title: '工单类型',
      width: 100,
      render: () => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          告警消缺单
        </Text>
      ),
    },
    {
      key: 'actualProcessingStartTime',
      title: '开始时间',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {datePart(row.actualProcessingStartTime)}
        </Text>
      ),
    },
    {
      key: 'actualProcessingEndTime',
      title: '完成时间',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {datePart(row.actualProcessingEndTime)}
        </Text>
      ),
    },
    {
      key: 'responsiblePerson',
      title: '工作负责人',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.responsiblePerson)}
        </Text>
      ),
    },
    {
      key: 'operationMan',
      title: '接单人',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.operationMan)}
        </Text>
      ),
    },
    {
      key: 'workOrderState',
      title: '工单状态',
      width: 100,
      render: (row) => {
        const code = row.workOrderState ?? ''
        return (
          <Tag variant={STATE_TAGS[code] ?? 'default'}>
            {STATE_LABELS[code] ?? row.workOrderStateDesc ?? (code || '-')}
          </Tag>
        )
      },
    },
    {
      key: 'workOrderAudit',
      title: '审核状态',
      width: 100,
      render: (row) => {
        const code = row.workOrderAudit ?? ''
        const remark = display(row.auditRemark, '')
        return (
          <XStack gap={6} items="center">
            <Tag variant={AUDIT_TAGS[code] ?? 'default'}>
              {AUDIT_LABELS[code] ?? row.workOrderAuditDesc ?? (code || '-')}
            </Tag>
            {remark && code !== 'PENDING_AUDIT' ? (
              <XStack
                items="center"
                justify="center"
                cursor="pointer"
                aria-label="点击查看审核备注"
                onPress={() => showAuditRemark(row)}
                hoverStyle={{ opacity: 0.7 }}
                pressStyle={{ opacity: 0.5 }}
              >
                <Text fontSize={13} color="$blue10">
                  ⓘ
                </Text>
              </XStack>
            ) : null}
          </XStack>
        )
      },
    },
    {
      key: 'createdDate',
      title: '创建时间',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {datePart(row.createdDate)}
        </Text>
      ),
    },
    {
      key: 'createPerson',
      title: '创建人',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.createPerson)}
        </Text>
      ),
    },
    {
      fixed: 'right',
      key: '__operation',
      title: '操作',
      width: 270,
      render: (row) => (
        <XStack gap={12} items="center" justify="flex-end" flexWrap="wrap">
          <AppButton
            size="xs"
            variant="link"
            onPress={() =>
              router.push(
                {
                  pathname: '/oam/work-orders/alarm-detail',
                  params: { id: String(row.id), mode: 'view' },
                } as any
              )
            }
          >
            查看
          </AppButton>
          {row.workOrderAudit === 'PENDING_AUDIT' ? (
            <AppButton
              size="xs"
              variant="link"
              onPress={() =>
                router.push(
                  {
                    pathname: '/oam/work-orders/alarm-detail',
                    params: { id: String(row.id), mode: 'audit' },
                  } as any
                )
              }
            >
              审核
            </AppButton>
          ) : null}
        </XStack>
      ),
    },
  ]

  const columns = allColumns.filter(
    (column) => column.key === '__operation' || visibleKeys.includes(column.key)
  )

  return (
    <PageShell title="告警消缺工单">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleQuery}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="名称">
            <AppInput
              value={filters.workOrderName}
              onChangeText={(value) => updateFilter('workOrderName', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppInput
              value={filters.siteName}
              onChangeText={(value) => updateFilter('siteName', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="工作负责人">
            <AppInput
              value={filters.responsiblePerson}
              onChangeText={(value) => updateFilter('responsiblePerson', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="接单人">
            <AppInput
              value={filters.operationMan}
              onChangeText={(value) => updateFilter('operationMan', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="工单状态">
            <AppSelect
              options={STATE_OPTIONS}
              value={filters.workOrderState}
              placeholder="请选择"
              allowClear
              onChange={(value) => updateFilter('workOrderState', value)}
            />
          </FilterRow>
          <FilterRow label="审核状态">
            <AppSelect
              options={AUDIT_OPTIONS}
              value={filters.workOrderAudit}
              placeholder="请选择"
              allowClear
              onChange={(value) => updateFilter('workOrderAudit', value)}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onRefresh={refresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumnSetting}
          >
            <AppButton
              variant="primary"
              onPress={() =>
                router.push('/oam/work-orders/dispatch' as any)
              }
            >
              一键派单
            </AppButton>
          </TableToolbar>
        }
      >
        {notice ? (
          <Text fontSize={12} color="$green10" mb={8}>
            {notice}
          </Text>
        ) : null}
        {error ? (
          <YStack mb={12}>
            <ErrorState message={error} onRetry={() => void load(page, pageSize, filters)} />
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          emptyAction={
            <AppButton size="sm" variant="default" onPress={() => void load(page, pageSize, filters)}>
              重新加载
            </AppButton>
          }
          rowKey={(row) => String(row.id)}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, filters, { append: true })}
          onPageChange={(next) => void load(next, pageSize, filters)}
          onPageSizeChange={(size) => void load(1, size, filters)}
        />
      </TableCard>

      {/* 列设置 */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton
              variant="link"
              onPress={() =>
                setDraftKeys(OPTIONAL_COLUMNS.map((column) => column.key))
              }
            >
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnOpen(false)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={applyColumnSetting}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <YStack gap={12}>
          <Text fontSize={14} color="$gray10">
            勾选需要在表格中展示的列，操作列为固定列。
          </Text>
          {OPTIONAL_COLUMNS.map((item) => (
            <Checkbox
              key={item.key}
              label={item.label}
              checked={draftKeys.includes(item.key)}
              onChange={() => setDraftKeys((prev) => toggleKey(prev, item.key))}
            />
          ))}
        </YStack>
      </AppModal>

      {/* 审核备注 */}
      <AppModal
        open={remarkOpen}
        onClose={() => setRemarkOpen(false)}
        title="审核备注"
        width={480}
        footer={
          <AppButton variant="primary" onPress={() => setRemarkOpen(false)}>
            确定
          </AppButton>
        }
      >
        <Text fontSize={14} lineHeight={22} color="$color">
          {remarkText}
        </Text>
      </AppModal>
    </PageShell>
  )
}
