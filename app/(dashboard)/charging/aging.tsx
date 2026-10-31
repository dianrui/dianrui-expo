import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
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

const PAGE_SIZE_OPTIONS = [10, 20, 50]

const STATUS_OPTIONS: AgingOption[] = [
  { label: '全部', value: '' },
  { label: '已缴清', value: 'PaidUp' },
  { label: '未缴费', value: 'UnpaidFee' },
  { label: '未缴清', value: 'PartialPayment' },
]

const INVOICE_STATUS_OPTIONS = ['未开票', '已开票'] as const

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

function FilterField({
  children,
  grow = 1,
  label,
  narrow,
}: {
  children: ReactNode
  grow?: number
  label: string
  narrow: boolean
}) {
  return (
    <XStack
      items="center"
      gap={8}
      width={narrow ? '100%' : undefined}
      flex={narrow ? undefined : grow}
      minW={narrow ? undefined : 220}
    >
      <Text
        width={narrow ? 84 : 92}
        fontSize={13}
        color="$color"
        text={narrow ? 'left' : 'right'}
        numberOfLines={1}
      >
        {label}
      </Text>
      <YStack flex={1} minW={0}>
        {children}
      </YStack>
    </XStack>
  )
}

function FormRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <XStack gap={10} items="flex-start">
      <Text width={130} pt={11} fontSize={13} color="$color">
        {label}
      </Text>
      <YStack flex={1} minW={0}>
        {children}
      </YStack>
    </XStack>
  )
}

function NoticeBanner({ notice }: { notice: Notice }) {
  const success = notice.tone === 'success'
  const warning = notice.tone === 'warning'
  return (
    <YStack
      rounded={10}
      borderWidth={1}
      borderColor="$borderColor"
      bg={(success ? '$green2' : warning ? '$orange2' : '$red2') as any}
      px={14}
      py={10}
    >
      <Text
        fontSize={13}
        color={(success ? '$green10' : warning ? '$orange10' : '$red10') as any}
      >
        {notice.text}
      </Text>
    </YStack>
  )
}

function Dialog({
  children,
  footer,
  onClose,
  open,
  title,
  width = 560,
}: {
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  open: boolean
  title: string
  width?: number
}) {
  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={open}
    >
      <YStack
        flex={1}
        bg={'rgba(0, 0, 0, 0.45)' as any}
        items="center"
        justify="center"
        p={16}
      >
        <Pressable
          accessibilityLabel="关闭弹窗"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <YStack
          width="100%"
          maxW={width}
          maxH={'90%' as any}
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <XStack
            px={18}
            py={14}
            justify="space-between"
            items="center"
            borderBottomWidth={1}
            borderColor="$borderColor"
          >
            <Text fontSize={16} fontWeight="700" color="$color">
              {title}
            </Text>
            <Pressable hitSlop={8} onPress={onClose}>
              <Text fontSize={20} color="$gray10">
                ×
              </Text>
            </Pressable>
          </XStack>
          <ScrollView style={{ flexShrink: 1, maxHeight: 520 }}>
            <YStack p={18} gap={12}>
              {children}
            </YStack>
          </ScrollView>
          {footer ? (
            <XStack
              px={18}
              py={12}
              justify="space-between"
              items="center"
              gap={8}
              borderTopWidth={1}
              borderColor="$borderColor"
              flexWrap="wrap"
            >
              {footer}
            </XStack>
          ) : null}
        </YStack>
      </YStack>
    </Modal>
  )
}

function FilterPicker({
  onChange,
  options,
  placeholder,
  title,
  value,
}: {
  onChange: (value: string) => void
  options: AgingOption[]
  placeholder: string
  title: string
  value: string
}) {
  const [open, setOpen] = useState(false)
  const selected = value
    ? options.find((option) => option.value === value)
    : undefined

  return (
    <>
      <Pressable onPress={() => setOpen(true)}>
        <XStack
          height={44}
          width="100%"
          items="center"
          justify="space-between"
          px={16}
          rounded={8}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$background"
        >
          <Text
            flex={1}
            minW={0}
            fontSize={14}
            numberOfLines={1}
            color={selected ? '$color' : '$placeholderColor'}
          >
            {selected?.label ?? placeholder}
          </Text>
          <Text color="$gray10">▾</Text>
        </XStack>
      </Pressable>

      <Dialog
        open={open}
        title={title}
        width={420}
        onClose={() => setOpen(false)}
        footer={
          <XStack width="100%" justify="flex-end">
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => setOpen(false)}
            >
              取消
            </AppButton>
          </XStack>
        }
      >
        <YStack gap={4}>
          {options.map((option) => {
            const active = option.value === value
            return (
              <Pressable
                key={option.value || 'all'}
                onPress={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
              >
                <XStack
                  px={12}
                  py={10}
                  rounded={8}
                  justify="space-between"
                  items="center"
                  bg={(active ? '$blue2' : 'transparent') as any}
                >
                  <Text
                    fontSize={14}
                    fontWeight={active ? '600' : '400'}
                    color={(active ? '$blue10' : '$color') as any}
                  >
                    {option.label}
                  </Text>
                  {active ? (
                    <Text fontSize={13} color="$blue10">
                      ✓
                    </Text>
                  ) : null}
                </XStack>
              </Pressable>
            )
          })}
        </YStack>
      </Dialog>
    </>
  )
}

function ChargeAgingContent() {
  const { width } = useWindowDimensions()
  const narrow = width < 640

  const [rows, setRows] = useState<AgingRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [filters, setFilters] = useState<AgingFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<AgingFilters>(EMPTY_FILTERS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)

  const [organizationOptions, setOrganizationOptions] = useState<AgingOption[]>([
    { label: '全部', value: '' },
  ])
  const [siteOptions, setSiteOptions] = useState<AgingOption[]>([
    { label: '全部', value: '' },
  ])

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [visibleKeys, setVisibleKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])

  const [columnsOpen, setColumnsOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])

  const [updateOpen, setUpdateOpen] = useState(false)
  const [updateRows, setUpdateRows] = useState<AgingRow[]>([])
  const [updateInvoiceStatus, setUpdateInvoiceStatus] = useState<
    '已开票' | '未开票'
  >('未开票')
  const [updateInvoiceTime, setUpdateInvoiceTime] = useState('')
  const [updatePaid, setUpdatePaid] = useState('0')
  const [updateReceivable, setUpdateReceivable] = useState('-')
  const [updateStation, setUpdateStation] = useState('')
  const [updateError, setUpdateError] = useState<null | string>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextFilters: AgingFilters) => {
      setLoading(true)
      setError(null)
      try {
        const result = await queryAgingPage({
          current: nextPage,
          pageSize: nextSize,
          ...toQuery(nextFilters),
        })
        setRows(result.items)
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
        if (!cancelled) {
          setOrganizationOptions([{ label: '全部', value: '' }, ...options])
        }
      })
      .catch(() => {})
    void querySiteOptions()
      .then((options) => {
        if (!cancelled) {
          setSiteOptions([{ label: '全部', value: '' }, ...options])
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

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
  const allSelected =
    rows.length > 0 && rows.every((row) => selectedIds.includes(row.id))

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

  function goToPage(nextPage: number) {
    const target = Math.min(Math.max(1, nextPage), pages)
    if (target === page) return
    void load(target, pageSize, applied)
  }

  function changePageSize(size: number) {
    if (size === pageSize) return
    setPage(1)
    void load(1, size, applied)
  }

  async function handleRefresh() {
    const ok = await load(page, pageSize, applied)
    if (ok) setNotice({ text: '刷新成功', tone: 'success' })
  }

  function handleExport() {
    setNotice({
      text: '导出功能暂未在 Expo 端开放，请在源站导出账龄 Excel。',
      tone: 'warning',
    })
  }

  function handleDensity() {
    setNotice({
      text: '当前列表已使用自适应密度，暂不支持手动切换。',
      tone: 'warning',
    })
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  function toggleAll() {
    setSelectedIds(allSelected ? [] : rows.map((row) => row.id))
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
      setUpdateError('请输入已缴账款')
      return
    }
    const accountsPaid = Number(paidText)
    if (!Number.isFinite(accountsPaid) || accountsPaid < 0) {
      setUpdateError('请输入正确的已缴账款')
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
      invoiceTime: invoiceText ? `${invoiceText} 00:00:00` : null,
    }

    setSaving(true)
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

  const columns: DataTableColumn<AgingRow>[] = [
    {
      key: 'select',
      title: '选择',
      width: 56,
      render: (row) => (
        <Checkbox
          checked={selectedIds.includes(row.id)}
          onChange={() => toggleRow(row.id)}
        />
      ),
    },
    {
      key: 'organization',
      title: '结算组织',
      width: 112,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.organization)}
        </Text>
      ),
    },
    {
      key: 'station',
      title: '电站名称',
      width: 146,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.station)}
        </Text>
      ),
    },
    {
      key: 'month',
      title: '统计月份',
      width: 94,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.month)}
        </Text>
      ),
    },
  ]

  const optionalColumns: Record<string, DataTableColumn<AgingRow>> = {
    paymentStatus: {
      key: 'paymentStatus',
      title: '缴费状态',
      width: 94,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.paymentStatus)}
        </Text>
      ),
    },
    invoiceStatus: {
      key: 'invoiceStatus',
      title: '开票状态',
      width: 94,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.invoiceStatus)}
        </Text>
      ),
    },
    receivable: {
      key: 'receivable',
      title: '应收账款（元）',
      width: 96,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.receivable)}
        </Text>
      ),
    },
    paid: {
      key: 'paid',
      title: '已缴账款（元）',
      width: 96,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.paid)}
        </Text>
      ),
    },
    pending: {
      key: 'pending',
      title: '待缴金额（元）',
      width: 96,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.pending)}
        </Text>
      ),
    },
    aging: {
      key: 'aging',
      title: '账龄',
      width: 82,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {row.agingDays}天
        </Text>
      ),
    },
    lastUpdate: {
      key: 'lastUpdate',
      title: '最后一次更新时间',
      width: 108,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.lastUpdate)}
        </Text>
      ),
    },
    invoiceTime: {
      key: 'invoiceTime',
      title: '开票时间',
      width: 106,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.invoiceTime)}
        </Text>
      ),
    },
  }

  for (const column of OPTIONAL_COLUMNS) {
    if (visibleKeys.includes(column.key)) {
      const config = optionalColumns[column.key]
      if (config) columns.push(config)
    }
  }

  columns.push({
    key: 'operation',
    title: '操作',
    width: 100,
    render: (row) => (
      <AppButton
        size="sm"
        variant="outline"
        onPress={() => openUpdateModal([row], false)}
      >
        更新
      </AppButton>
    ),
  })

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="营账 · 账龄统计" hideTitle />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          账龄统计
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 条
        </Text>
      </YStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={12}
        z={10}
      >
        <XStack gap={12} flexWrap="wrap" items="center">
          <FilterField label="结算组织" narrow={narrow}>
            <FilterPicker
              options={organizationOptions}
              value={filters.organization}
              title="选择结算组织"
              placeholder="请选择结算组织"
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, organization: value }))
              }
            />
          </FilterField>

          <FilterField label="电站" narrow={narrow}>
            <FilterPicker
              options={siteOptions}
              value={filters.station}
              title="选择电站"
              placeholder="请选择电站"
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, station: value }))
              }
            />
          </FilterField>

          <FilterField label="月份" grow={2} narrow={narrow}>
            <XStack gap={6} items="center">
              <YStack flex={1} minW={0}>
                <AppInput
                  value={filters.monthStart}
                  onChangeText={(text) =>
                    setFilters((prev) => ({ ...prev, monthStart: text }))
                  }
                  placeholder="开始月份"
                />
              </YStack>
              <Text fontSize={12} color="$gray10">
                至
              </Text>
              <YStack flex={1} minW={0}>
                <AppInput
                  value={filters.monthEnd}
                  onChangeText={(text) =>
                    setFilters((prev) => ({ ...prev, monthEnd: text }))
                  }
                  placeholder="结束月份"
                />
              </YStack>
            </XStack>
          </FilterField>

          <FilterField label="状态" narrow={narrow}>
            <AppSelect
              options={STATUS_OPTIONS}
              value={filters.status}
              placeholder="全部"
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, status: value }))
              }
            />
          </FilterField>

          <XStack
            gap={8}
            flexWrap="wrap"
            justify="flex-end"
            width={narrow ? '100%' : undefined}
          >
            <AppButton size="sm" variant="outline" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton size="sm" disabled={loading} onPress={handleSearch}>
              查询
            </AppButton>
          </XStack>
        </XStack>
      </YStack>

      {notice ? <NoticeBanner notice={notice} /> : null}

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
          <XStack>
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => void handleRefresh()}
            >
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        overflow="hidden"
      >
        <XStack
          px={16}
          py={10}
          gap={12}
          items="center"
          justify="space-between"
          flexWrap="wrap"
          borderBottomWidth={1}
          borderColor="$borderColor"
        >
          <XStack gap={8} items="center" flexWrap="wrap" flex={1} minW={0}>
            <AppButton
              size="sm"
              disabled={selectedIds.length === 0}
              onPress={handleBatchUpdate}
            >
              批量更新
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={toggleAll}>
              {allSelected ? '取消全选' : '全选本页'}
            </AppButton>
            {selectedIds.length > 0 ? (
              <Text fontSize={12} color="$gray10">
                已选择 {selectedIds.length} 项
              </Text>
            ) : null}
          </XStack>

          <XStack gap={6} items="center" flexWrap="wrap">
            <AppButton size="sm" variant="outline" onPress={handleExport}>
              导出
            </AppButton>
            <AppButton
              size="sm"
              variant="outline"
              disabled={loading}
              onPress={() => void handleRefresh()}
            >
              刷新
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={handleDensity}>
              切换密度
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={openColumns}>
              列设置
            </AppButton>
          </XStack>
        </XStack>

        {loading ? (
          <YStack px={16} py={32} items="center">
            <Text fontSize={13} color="$gray10">
              加载中…
            </Text>
          </YStack>
        ) : rows.length === 0 ? (
          <YStack px={16} py={32} items="center">
            <Text fontSize={14} color="$gray10">
              暂无数据
            </Text>
          </YStack>
        ) : (
          <YStack px={16} py={8}>
            <DataTable columns={columns} rows={rows} />
          </YStack>
        )}
      </YStack>

      <XStack
        justify="space-between"
        items="center"
        gap={12}
        flexWrap="wrap"
      >
        <YStack flex={1} minW={280}>
          <TablePager
            loading={loading}
            onNext={() => goToPage(page + 1)}
            onPrev={() => goToPage(page - 1)}
            page={page}
            pageSize={pageSize}
            pages={pages}
            total={total}
          />
        </YStack>
        <XStack items="center" gap={6}>
          <Text fontSize={12} color="$gray10">
            每页
          </Text>
          {PAGE_SIZE_OPTIONS.map((size) => (
            <AppButton
              key={size}
              size="sm"
              variant={size === pageSize ? 'primary' : 'outline'}
              disabled={loading}
              onPress={() => changePageSize(size)}
            >
              {size}
            </AppButton>
          ))}
        </XStack>
      </XStack>

      <Dialog
        open={updateOpen}
        title="更新账龄"
        width={560}
        onClose={closeUpdate}
        footer={
          <XStack width="100%" justify="flex-end" gap={8} flexWrap="wrap">
            <AppButton
              size="sm"
              variant="outline"
              disabled={saving}
              onPress={closeUpdate}
            >
              取消
            </AppButton>
            <AppButton
              size="sm"
              disabled={saving}
              onPress={() => void submitUpdate()}
            >
              {saving ? '提交中…' : '确认更新'}
            </AppButton>
          </XStack>
        }
      >
        <FormRow label="电站">
          <AppInput value={updateStation} disabled />
        </FormRow>
        <FormRow label="应收账款（元）">
          <AppInput value={updateReceivable} disabled />
        </FormRow>
        <FormRow label="已缴账款（元）">
          <XStack items="center" gap={8}>
            <YStack flex={1} minW={0}>
              <AppInput
                value={updatePaid}
                onChangeText={setUpdatePaid}
                placeholder="请输入"
              />
            </YStack>
            <Text fontSize={13} color="$gray10">
              元
            </Text>
          </XStack>
        </FormRow>
        <FormRow label="开票状态">
          <XStack gap={8} flexWrap="wrap">
            {INVOICE_STATUS_OPTIONS.map((value) => (
              <AppButton
                key={value}
                size="sm"
                variant={updateInvoiceStatus === value ? 'primary' : 'outline'}
                onPress={() => setUpdateInvoiceStatus(value)}
              >
                {value}
              </AppButton>
            ))}
          </XStack>
        </FormRow>
        <FormRow label="开票时间">
          <AppInput
            value={updateInvoiceTime}
            onChangeText={setUpdateInvoiceTime}
            placeholder="YYYY-MM-DD"
          />
        </FormRow>
        {updateError ? (
          <Text fontSize={12} color="$red10">
            {updateError}
          </Text>
        ) : null}
      </Dialog>

      <Dialog
        open={columnsOpen}
        title="列设置"
        width={420}
        onClose={() => setColumnsOpen(false)}
        footer={
          <XStack
            width="100%"
            justify="space-between"
            items="center"
            gap={8}
            flexWrap="wrap"
          >
            <AppButton size="sm" variant="outline" onPress={resetDraft}>
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton
                size="sm"
                variant="outline"
                onPress={() => setColumnsOpen(false)}
              >
                取消
              </AppButton>
              <AppButton size="sm" onPress={applyColumns}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <Text fontSize={13} color="$gray10">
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
      </Dialog>
    </YStack>
  )
}

export default function ChargingAgingPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 账龄统计">
      <ChargeAgingContent />
    </PlatformGate>
  )
}
