import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { Checkbox } from '@/components/form/Checkbox'
import { AppModal } from '@/components/kit/Modal'
import { Descriptions } from '@/components/kit/Descriptions'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { ApiError } from '@/lib/api/client'
import { getMaintenancePage, type MaintenanceRow } from '@/lib/api/maintenance'

const PAGE_SIZE = 10

/** 巡检记录固定展示的工单类型（源站同样硬编码“巡检单”） */
const WORK_ORDER_TYPE_LABEL = '巡检单'

/** 状态展示元信息（文案与源站 stateLabel 一致） */
const STATE_LABELS: Record<string, string> = {
  Complete: '已完成',
  Notpass: '未通过',
  Pass: '通过',
  Processing: '进行中',
  Unstarted: '未开始',
}

/** 状态筛选值沿用源站枚举（后端只识别这 5 个值） */
const STATE_OPTIONS = Object.entries(STATE_LABELS).map(([value, label]) => ({
  label,
  value,
}))

const OPTIONAL_COLUMNS = [
  { key: 'number', label: '编号' },
  { key: 'name', label: '名称' },
  { key: 'workOrderTypeUuid', label: '工单类型' },
  { key: 'siteNames', label: '电站' },
  { key: 'startTime', label: '开始时间' },
  { key: 'completeTime', label: '完成时间' },
  { key: 'chargePerson', label: '工作负责人' },
  { key: 'workOrderState', label: '工单状态' },
  { key: 'createdDate', label: '创建时间' },
  { key: 'createPerson', label: '创建人' },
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

function stateText(code?: null | string) {
  if (!code) return '-'
  return STATE_LABELS[code] ?? code
}

/** 状态 Tag 变体：对应源站 stateColor（成功/失败/进行中/未开始） */
function stateVariant(code?: null | string): TagVariant {
  switch (code) {
    case 'Complete':
    case 'Pass': {
      return 'success'
    }
    case 'Notpass': {
      return 'error'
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

function StateTag({ row }: { row: MaintenanceRow }) {
  return (
    <Tag variant={stateVariant(row.workOrderState)} size="sm">
      {stateText(row.workOrderState)}
    </Tag>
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
  const [notice, setNotice] = useState<null | string>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')
  const requestSeq = useRef(0)

  // 列设置
  const [visibleKeys, setVisibleKeys] = useState<string[]>(
    OPTIONAL_COLUMNS.map((column) => column.key)
  )
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 查看详情
  const [viewRow, setViewRow] = useState<MaintenanceRow | null>(null)

  const load = useCallback(async (nextPage: number, nextFilters: Filters, options?: { append?: boolean }) => {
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
      const pagedList = Array.isArray(body.data) ? body.data : []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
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
    (nextPage: number, append = false) => {
      void load(nextPage, appliedFilters, { append })
    },
    [appliedFilters, load]
  )

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const handleView = useCallback((row: MaintenanceRow) => {
    setViewRow(row)
  }, [])

  const handleRefresh = () => {
    setNotice('刷新成功')
    void load(page, appliedFilters)
  }

  const toggleDensity = () => {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  const openColumnSetting = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const toggleColumn = (key: string) => {
    setDraftKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
  }

  const applyColumns = () => {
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

  const exportCsv = () => {
    if (Platform.OS !== 'web') {
      setNotice('当前平台不支持导出，请在 Web 端使用')
      return
    }
    if (rows.length === 0) {
      setNotice('暂无可导出的数据')
      return
    }
    const header = OPTIONAL_COLUMNS.map((column) => column.label)
    const body = rows.map((row) => [
      row.number ?? '',
      row.name ?? '',
      WORK_ORDER_TYPE_LABEL,
      row.siteNames ?? '',
      row.startTime ?? '',
      row.completeTime ?? '',
      row.chargePerson ?? '',
      stateText(row.workOrderState),
      row.createdDate ?? '',
      row.createPerson ?? '',
    ])
    const csv = [header, ...body]
      .map((cells) =>
        cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')
      )
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `巡检记录-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${rows.length} 条数据`)
  }

  const allColumns: DataTableColumn<MaintenanceRow>[] = [
    {
      key: 'number',
      title: '编号',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.number)}
        </Text>
      ),
    },
    {
      key: 'name',
      title: '名称',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'workOrderTypeUuid',
      title: '工单类型',
      width: 120,
      render: () => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {WORK_ORDER_TYPE_LABEL}
        </Text>
      ),
    },
    {
      key: 'siteNames',
      title: '电站',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.siteNames)}
        </Text>
      ),
    },
    {
      key: 'startTime',
      title: '开始时间',
      width: 170,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {display(row.startTime)}
        </Text>
      ),
    },
    {
      key: 'completeTime',
      title: '完成时间',
      width: 170,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {display(row.completeTime)}
        </Text>
      ),
    },
    {
      key: 'chargePerson',
      title: '工作负责人',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.chargePerson)}
        </Text>
      ),
    },
    {
      key: 'workOrderState',
      title: '工单状态',
      width: 110,
      render: (row) => <StateTag row={row} />,
    },
    {
      key: 'createdDate',
      title: '创建时间',
      width: 170,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {display(row.createdDate)}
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
      key: '__operation',
      title: '操作',
      width: 90,
      render: (row) => (
        <AppButton size="sm" variant="link" onPress={() => handleView(row)}>
          查看
        </AppButton>
      ),
    },
  ]

  const columns = allColumns.filter(
    (column) => column.key === '__operation' || visibleKeys.includes(column.key)
  )

  return (
    <PageShell title="巡检记录">
      <FilterCard
        actions={
          <>
            <AppButton
              variant="default"
              disabled={loading}
              onPress={handleReset}
            >
              重置
            </AppButton>
            <AppButton
              variant="primary"
              disabled={loading}
              onPress={handleQuery}
            >
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="编号">
            <AppInput
              value={filters.number}
              onChangeText={(text) => updateFilter('number', text)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="名称">
            <AppInput
              value={filters.name}
              onChangeText={(text) => updateFilter('name', text)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="工单状态">
            <AppSelect
              options={STATE_OPTIONS}
              value={filters.workOrderState}
              onChange={(value) => updateFilter('workOrderState', value)}
              placeholder="请选择"
              allowClear
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={exportCsv}
            onRefresh={handleRefresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumnSetting}
          />
        }
      >
        {notice ? (
          <Text fontSize={12} color="$green10" mb={8}>
            {notice}
          </Text>
        ) : null}

        {error ? (
          <YStack mb={12} gap={8}>
            <Alert variant="error" title="加载失败" message={error} />
            <XStack>
              <AppButton
                size="sm"
                variant="default"
                onPress={() => void load(page, appliedFilters)}
              >
                重试
              </AppButton>
            </XStack>
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row, index) => `${String(row.number ?? 'row')}-${index}`}
        />

        <TablePager
          page={page}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={total}
          loading={loading}
          showSizeChanger={false}
          loadedCount={rows.length}
          onLoadMore={() => goPage(page + 1, true)}
          onPageChange={goPage}
        />
      </TableCard>

      {/* 查看巡检记录 */}
      <AppModal
        open={viewRow !== null}
        onClose={() => setViewRow(null)}
        title="查看巡检记录"
        width={680}
      >
        {viewRow ? (
          <Descriptions
            bordered
            columns={2}
            size="sm"
            items={[
              { label: '编号', value: display(viewRow.number) },
              { label: '名称', value: display(viewRow.name) },
              { label: '工单类型', value: WORK_ORDER_TYPE_LABEL },
              { label: '电站', value: display(viewRow.siteNames) },
              { label: '开始时间', value: display(viewRow.startTime) },
              { label: '完成时间', value: display(viewRow.completeTime) },
              { label: '工作负责人', value: display(viewRow.chargePerson) },
              { label: '工单状态', value: stateText(viewRow.workOrderState) },
              { label: '创建时间', value: display(viewRow.createdDate) },
              { label: '创建人', value: display(viewRow.createPerson) },
            ]}
          />
        ) : null}
      </AppModal>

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
              <AppButton variant="primary" onPress={applyColumns}>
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
              onChange={() => toggleColumn(item.key)}
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}
