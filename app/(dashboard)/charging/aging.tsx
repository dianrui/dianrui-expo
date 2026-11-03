import { useCallback, useEffect, useMemo, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect } from '@/components/form/Select'
import { DateField } from '@/components/kit/DateField'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal } from '@/components/kit/Modal'
import {
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
  TableCard,
} from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppButton } from '@/components/ui/Button'
import {
  batchUpdateAging,
  queryAgingPage,
  querySettlementOrganizations,
  querySiteOptions,
  toInvoiceState,
  updateAging,
  type AgingOption,
  type AgingQuery,
  type AgingRow,
} from '@/lib/api/charging-aging'

/**
 * 营账 · 账龄统计
 *
 * 结构对齐 aofeine-yz `power-station/pages/charge-aging/index.vue`（+ 同目录
 * `server-list-page.vue`）：
 *
 * PageShell(账龄统计)
 * ├─ FilterCard：结算组织 / 电站 / 月份（月份范围）/ 状态
 * └─ TableCard：工具栏（批量更新 + 导出/刷新/密度/列设置）→ DataTable（可多选，
 *    行操作「更新」）→ TablePager
 * 弹窗：更新账龄（单条 / 批量共用）、列设置
 *
 * 数据逻辑沿用 `@/lib/api/charging-aging`，参数拼装、金额/日期格式与参考页一致。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50]

/** 缴费状态：值为原站枚举，直接作为 status 查询条件（与参考页一致） */
const STATUS_OPTIONS: AgingOption[] = [
  { label: '全部', value: '' },
  { label: '已缴清', value: 'PaidUp' },
  { label: '未缴费', value: 'UnpaidFee' },
  { label: '未缴清', value: 'PartialPayment' },
]

const INVOICE_STATUS_OPTIONS: AgingOption[] = [
  { label: '未开票', value: '未开票' },
  { label: '已开票', value: '已开票' },
]

const OPTIONAL_COLUMNS = [
  { key: 'paymentStatus', label: '缴费状态' },
  { key: 'invoiceStatus', label: '开票状态' },
  { key: 'receivable', label: '应收账款（元）' },
  { key: 'paid', label: '已缴账款（元）' },
  { key: 'pending', label: '待缴金额（元）' },
  { key: 'aging', label: '账龄' },
  { key: 'lastUpdate', label: '最后一次更新时间' },
  { key: 'invoiceTime', label: '开票时间' },
] as const

const DEFAULT_VISIBLE_KEYS = OPTIONAL_COLUMNS.map((column) => column.key)

type AgingFilters = {
  monthEnd: string
  monthStart: string
  organization: string
  station: string
  status: string
}

type Notice = {
  text: string
  tone: 'error' | 'success' | 'warning'
}

const EMPTY_FILTERS: AgingFilters = {
  monthEnd: '',
  monthStart: '',
  organization: '',
  station: '',
  status: '',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 「2026-11-02 09:39:50」拆成两行，列被压窄时不会把日期从中间截断。 */
function DateTimeCell({ value }: { value: unknown }) {
  const text = display(value)
  const [date, time, ...rest] = text.split(/\s+/)
  if (!time) {
    return (
      <Text fontSize={14} color="$gray11" numberOfLines={1}>
        {text}
      </Text>
    )
  }
  return (
    <YStack minW={0} gap={0}>
      <Text fontSize={14} lineHeight={20} color="$gray11" numberOfLines={1}>
        {date}
      </Text>
      <Text fontSize={12} lineHeight={18} color="$gray10" numberOfLines={1}>
        {[time, ...rest].join(' ')}
      </Text>
    </YStack>
  )
}

/** 月份输入（YYYY-MM）-> 开始月的 1 号；已带日期的输入原样返回 */
function monthStartIso(value: string): string | undefined {
  const text = value.trim()
  if (!text) return undefined
  if (/^\d{4}-\d{2}$/.test(text)) return `${text}-01`
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  return undefined
}

/** 月份输入（YYYY-MM）-> 结束月的月末；已带日期的输入原样返回 */
function monthEndIso(value: string): string | undefined {
  const text = value.trim()
  if (!text) return undefined
  const matched = /^(\d{4})-(\d{2})$/.exec(text)
  if (matched) {
    const year = Number(matched[1])
    const month = Number(matched[2])
    if (month < 1 || month > 12) return undefined
    const lastDay = new Date(year, month, 0).getDate()
    return `${text}-${String(lastDay).padStart(2, '0')}`
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  return undefined
}

/** 筛选条件 -> 接口查询参数（月份范围转 beginTime/endTime） */
function toQuery(filters: AgingFilters): AgingQuery {
  return {
    beginTime: monthStartIso(filters.monthStart),
    endTime: monthEndIso(filters.monthEnd),
    powerStationUuid: filters.station || undefined,
    settlementOrganizationUuid: filters.organization || undefined,
    status: filters.status || undefined,
  }
}

/** AntD `RangePicker picker="month"` 等价物：两个 DateField + 至 */
function MonthRangeField({
  end,
  onChange,
  start,
}: {
  end: string
  onChange: (next: { end: string; start: string }) => void
  start: string
}) {
  return (
    <XStack width="100%" items="center" gap={6}>
      <YStack flex={1} minW={0}>
        <DateField
          mode="month"
          value={start}
          placeholder="开始月份"
          onChange={(value) => onChange({ end, start: value })}
        />
      </YStack>
      <Text fontSize={12} color="$gray10">
        至
      </Text>
      <YStack flex={1} minW={0}>
        <DateField
          mode="month"
          value={end}
          placeholder="结束月份"
          onChange={(value) => onChange({ end: value, start })}
        />
      </YStack>
    </XStack>
  )
}

function noticeColor(tone: Notice['tone']) {
  if (tone === 'success') return '$green10'
  if (tone === 'warning') return '$yellow10'
  return '$red10'
}

function ChargeAgingContent() {
  const [rows, setRows] = useState<AgingRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [filters, setFilters] = useState<AgingFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<AgingFilters>(EMPTY_FILTERS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')

  const [organizationOptions, setOrganizationOptions] = useState<AgingOption[]>([])
  const [siteOptions, setSiteOptions] = useState<AgingOption[]>([])

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [visibleKeys, setVisibleKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])

  // 列设置
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([...DEFAULT_VISIBLE_KEYS])

  // 更新账龄（单条 + 批量共用）
  const [updateOpen, setUpdateOpen] = useState(false)
  const [updateRows, setUpdateRows] = useState<AgingRow[]>([])
  const [updateInvoiceStatus, setUpdateInvoiceStatus] = useState<
    '已开票' | '未开票'
  >('未开票')
  const [updateInvoiceTime, setUpdateInvoiceTime] = useState('')
  const [updatePaid, setUpdatePaid] = useState('0')
  const [updateReceivable, setUpdateReceivable] = useState('-')
  const [updateStation, setUpdateStation] = useState('')
  const [paidError, setPaidError] = useState<null | string>(null)
  const [updateError, setUpdateError] = useState<null | string>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextFilters: AgingFilters, options?: { append?: boolean }) => {
      setLoading(true)
      setError(null)
      try {
        const result = await queryAgingPage({
          current: nextPage,
          pageSize: nextSize,
          ...toQuery(nextFilters),
        })
        const pagedList = result.items
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
        setTotal(result.total)
        setPage(nextPage)
        setPageSize(nextSize)
        return true
      } catch (err) {
        // 不保留旧页数据，避免错误状态被误读成当前筛选结果
        setRows([])
        setTotal(0)
        setError(err instanceof Error ? err.message : '加载失败')
        return false
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, 10, EMPTY_FILTERS)
  }, [load])

  useEffect(() => {
    let cancelled = false
    void querySettlementOrganizations()
      .then((options) => {
        if (!cancelled) setOrganizationOptions(options)
      })
      .catch(() => {})
    void querySiteOptions()
      .then((options) => {
        if (!cancelled) setSiteOptions(options)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // 与参考页一致：翻页 / 总数变化后清空已选行
  useEffect(() => {
    setSelectedIds([])
  }, [page, total])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  const pages = Math.max(1, Math.ceil(total / pageSize))
  const selectedRows = rows.filter((row) => selectedIds.includes(row.id))

  function handleSearch() {
    setApplied(filters)
    setPage(1)
    void load(1, pageSize, filters)
  }

  function handleReset() {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setPage(1)
    void load(1, pageSize, EMPTY_FILTERS)
  }

  function handlePageChange(nextPage: number, append = false) {
    const target = Math.min(Math.max(1, nextPage), pages)
    if (target === page) return
    void load(target, pageSize, applied, { append })
  }

  function handlePageSizeChange(size: number) {
    if (size === pageSize) return
    void load(1, size, applied)
  }

  async function handleRefresh() {
    const ok = await load(page, pageSize, applied)
    if (ok) setNotice({ text: '刷新成功', tone: 'success' })
  }

  function handleExport() {
    // 参考页调用 exportAgingExcel；Expo 端 lib 未提供 Blob 导出接口，保留入口与提示。
    setNotice({
      text: '导出功能暂未在 Expo 端开放，请在源站导出账龄 Excel。',
      tone: 'warning',
    })
  }

  function toggleDensity() {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  function openColumns() {
    setDraftKeys([...visibleKeys])
    setColumnsOpen(true)
  }

  function toggleDraft(key: string) {
    setDraftKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
  }

  function applyColumns() {
    if (draftKeys.length === 0) {
      setNotice({ text: '请至少保留一列账龄数据', tone: 'warning' })
      return
    }
    setVisibleKeys([...draftKeys])
    setColumnsOpen(false)
    setNotice({ text: '列设置已更新', tone: 'success' })
  }

  function resetDraft() {
    setDraftKeys([...DEFAULT_VISIBLE_KEYS])
  }

  function openUpdateModal(targetRows: AgingRow[], batch: boolean) {
    const first = targetRows[0]
    setUpdateRows(targetRows)
    setUpdateInvoiceStatus(
      batch
        ? '已开票'
        : first?.invoiceStatus === '已开票'
          ? '已开票'
          : '未开票'
    )
    setUpdateInvoiceTime(
      batch || !first?.invoiceTime || first.invoiceTime === '-'
        ? ''
        : first.invoiceTime
    )
    setUpdatePaid(batch ? '0' : (first?.paid ?? '0'))
    setUpdateReceivable(batch ? '-' : (first?.receivable ?? '-'))
    setUpdateStation(
      batch
        ? targetRows.map((row) => row.station).join(',')
        : (first?.station ?? '')
    )
    setPaidError(null)
    setUpdateError(null)
    setUpdateOpen(true)
  }

  function handleBatchUpdate() {
    if (selectedRows.length === 0) {
      setNotice({ text: '请先选择需要更新的账龄记录', tone: 'warning' })
      return
    }
    openUpdateModal(selectedRows, true)
  }

  function closeUpdate() {
    if (saving) return
    setUpdateOpen(false)
  }

  async function submitUpdate() {
    const row = updateRows[0]
    if (!row) return

    const paidText = updatePaid.trim()
    if (!paidText) {
      setPaidError('请输入已缴账款')
      return
    }
    const accountsPaid = Number(paidText)
    if (!Number.isFinite(accountsPaid) || accountsPaid < 0) {
      setPaidError('请输入正确的已缴账款')
      return
    }

    const invoiceText = updateInvoiceTime.trim()
    if (invoiceText && !/^\d{4}-\d{2}-\d{2}$/.test(invoiceText)) {
      setUpdateError('开票时间格式应为 YYYY-MM-DD')
      return
    }

    const batch = updateRows.length > 1
    const patch = {
      accountsPaid,
      invoiceState: toInvoiceState(updateInvoiceStatus),
      // 后端时间为 “yyyy-MM-dd HH:mm:ss”，只选到日时补 00:00:00
      invoiceTime: invoiceText ? `${invoiceText} 00:00:00` : null,
    }

    setSaving(true)
    setPaidError(null)
    setUpdateError(null)
    try {
      if (batch) {
        await batchUpdateAging(
          updateRows.map((item) => item.id),
          patch
        )
      } else {
        await updateAging(row, patch)
      }
      setUpdateOpen(false)
      setSelectedIds([])
      setNotice({
        text: batch
          ? `已更新 ${updateRows.length} 条账龄记录`
          : '账龄记录更新成功',
        tone: 'success',
      })
      // 更新成功后重新拉取，保持与后端一致
      await load(page, pageSize, applied)
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : '更新失败')
    } finally {
      setSaving(false)
    }
  }

  const columns = useMemo<DataTableColumn<AgingRow>[]>(() => {
    const all: DataTableColumn<AgingRow>[] = [
      {
        key: 'organization',
        title: '结算组织',
        width: 112,
        minWidth: 104,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.organization)}
          </Text>
        ),
      },
      {
        key: 'station',
        title: '电站名称',
        width: 146,
        minWidth: 132,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.station)}
          </Text>
        ),
      },
      {
        key: 'month',
        title: '统计月份',
        width: 94,
        minWidth: 78,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.month)}
          </Text>
        ),
      },
      {
        key: 'paymentStatus',
        title: '缴费状态',
        width: 94,
        minWidth: 78,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.paymentStatus)}
          </Text>
        ),
      },
      {
        key: 'invoiceStatus',
        title: '开票状态',
        width: 94,
        minWidth: 78,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.invoiceStatus)}
          </Text>
        ),
      },
      {
        key: 'receivable',
        title: '应收账款（元）',
        width: 96,
        minWidth: 78,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.receivable)}
          </Text>
        ),
      },
      {
        key: 'paid',
        title: '已缴账款（元）',
        width: 96,
        minWidth: 78,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.paid)}
          </Text>
        ),
      },
      {
        key: 'pending',
        title: '待缴金额（元）',
        width: 96,
        minWidth: 78,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.pending)}
          </Text>
        ),
      },
      {
        key: 'aging',
        title: '账龄',
        width: 82,
        minWidth: 62,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {row.agingDays}天
          </Text>
        ),
      },
      {
        key: 'lastUpdate',
        title: '最后一次更新时间',
        width: 108,
        minWidth: 94,
        render: (row) => <DateTimeCell value={row.lastUpdate} />,
      },
      {
        key: 'invoiceTime',
        title: '开票时间',
        width: 106,
        minWidth: 82,
        render: (row) => <DateTimeCell value={row.invoiceTime} />,
      },
      {
        key: '__operation',
        title: '操作',
        width: 120,
        minWidth: 86,
        fixed: 'right',
        render: (row) => (
          <AppButton
            size="sm"
            variant="link"
            onPress={() => openUpdateModal([row], false)}
          >
            更新
          </AppButton>
        ),
      },
    ]

    // 结算组织 / 电站名称 / 统计月份 / 操作 为固定列，其余由列设置控制
    const optionalKeys = new Set<string>(DEFAULT_VISIBLE_KEYS)
    return all.filter(
      (column) =>
        !optionalKeys.has(column.key) || visibleKeys.includes(column.key)
    )
  }, [visibleKeys])

  return (
    <PageShell title="账龄统计">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" loading={loading} onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="结算组织">
            <AppSelect
              options={organizationOptions}
              value={filters.organization}
              placeholder="请选择结算组织"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, organization: value }))
              }
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppSelect
              options={siteOptions}
              value={filters.station}
              placeholder="请选择电站"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, station: value }))
              }
            />
          </FilterRow>
          <FilterRow label="月份">
            <MonthRangeField
              start={filters.monthStart}
              end={filters.monthEnd}
              onChange={({ end, start }) =>
                setFilters((prev) => ({ ...prev, monthEnd: end, monthStart: start }))
              }
            />
          </FilterRow>
          <FilterRow label="状态">
            <AppSelect
              options={STATUS_OPTIONS}
              value={filters.status}
              placeholder="全部"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, status: value }))
              }
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            selectedCount={selectedIds.length}
            onExport={handleExport}
            onRefresh={() => void handleRefresh()}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumns}
          >
            <AppButton
              variant="default"
              disabled={selectedIds.length === 0}
              onPress={handleBatchUpdate}
            >
              批量更新
            </AppButton>
          </TableToolbar>
        }
      >
        {notice ? (
          <Text fontSize={12} color={noticeColor(notice.tone) as any} mb={8}>
            {notice.text}
          </Text>
        ) : null}
        {error ? (
          <XStack gap={12} items="center" flexWrap="wrap" mb={8}>
            <Text fontSize={12} color="$red10">
              {error}
            </Text>
            <AppButton
              size="xs"
              variant="link"
              onPress={() => void handleRefresh()}
            >
              重试
            </AppButton>
          </XStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          size={tableSize}
          fill
          selectable
          selectedKeys={selectedIds}
          onSelectionChange={setSelectedIds}
          loading={loading}
          emptyText="暂无数据"
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          loadedCount={rows.length}
          onLoadMore={() => handlePageChange(page + 1, true)}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
        />
      </TableCard>

      {/* 更新账龄：单条「更新」与工具栏「批量更新」共用 */}
      <AppModal
        open={updateOpen}
        onClose={closeUpdate}
        title="更新账龄"
        width={560}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" disabled={saving} onPress={closeUpdate}>
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={saving}
              onPress={() => void submitUpdate()}
            >
              确认更新
            </AppButton>
          </XStack>
        }
      >
        {updateError ? (
          <Text fontSize={12} color="$red10">
            {updateError}
          </Text>
        ) : null}

        <YStack gap={16}>
          <FormItem label="电站" horizontal labelWidth={130}>
            <AppInput value={updateStation} disabled />
          </FormItem>
          <FormItem label="应收账款（元）" horizontal labelWidth={130}>
            <AppInput value={updateReceivable} disabled />
          </FormItem>
          <FormItem
            label="已缴账款（元）"
            horizontal
            required
            labelWidth={130}
            error={paidError ?? undefined}
          >
            <AppInput
              value={updatePaid}
              onChangeText={(text) => {
                setUpdatePaid(text)
                setPaidError(null)
              }}
              placeholder="请输入"
              suffix={
                <Text fontSize={13} color="$gray10">
                  元
                </Text>
              }
            />
          </FormItem>
          <FormItem label="开票状态" horizontal labelWidth={130}>
            <RadioGroupField
              value={updateInvoiceStatus}
              options={INVOICE_STATUS_OPTIONS}
              orientation="horizontal"
              onChange={(value) =>
                setUpdateInvoiceStatus(value === '已开票' ? '已开票' : '未开票')
              }
            />
          </FormItem>
          <FormItem label="开票时间" horizontal labelWidth={130}>
            <DateField value={updateInvoiceTime} onChange={setUpdateInvoiceTime} />
          </FormItem>
        </YStack>
      </AppModal>

      {/* 列设置 */}
      <AppModal
        open={columnsOpen}
        onClose={() => setColumnsOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={resetDraft}>
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnsOpen(false)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={applyColumns}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <Text fontSize={14} color="$gray10">
          勾选需要在表格中展示的列，结算组织、电站名称、统计月份与操作为固定列。
        </Text>
        <YStack gap={12}>
          {OPTIONAL_COLUMNS.map((column) => (
            <Checkbox
              key={column.key}
              label={column.label}
              checked={draftKeys.includes(column.key)}
              onChange={() => toggleDraft(column.key)}
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}

export default function ChargingAgingPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 账龄统计">
      <ChargeAgingContent />
    </PlatformGate>
  )
}
