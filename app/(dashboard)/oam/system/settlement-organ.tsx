import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { FormItem } from '@/components/kit/FormItem'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { Checkbox } from '@/components/form/Checkbox'
import { AppButton } from '@/components/ui/Button'
import { requestBody } from '@/lib/api/client'
import {
  getSettlementOrganPage,
  type SettlementOrganBank,
  type SettlementOrganRow,
} from '@/lib/api/system'

/**
 * 结算组织列表 / 新建 / 编辑 / 删除。
 *
 * 结构与 `aofeine-yz/src/views/oam/system/settlement-organ/index.vue` 对齐：
 * PageShell → FilterCard（组织名称）→ TableCard（TableToolbar + DataTable +
 * TablePager）→ 新建/编辑弹窗、列设置弹窗、删除确认。
 *
 * `@/lib/api/system` 目前只暴露列表接口；保存/删除沿用参考页端点，先在本页
 * 通过 `requestBody` 调用，待 lib 抽出 `saveSettlementOrgan` /
 * `deleteSettlementOrgan` 后再迁移。
 */

const SETTLEMENT_ORGAN_BASE = '/api/aofei-system/SettlementOrgan'

/** 参考页 `BANK_NAMES`，顺序保持一致。 */
const BANK_NAMES = [
  '兴业银行',
  '建设银行',
  '交通银行',
  '平安银行',
  '浦发银行',
  '招商银行',
  '广东农村信用社',
]

const BANK_OPTIONS = BANK_NAMES.map((name) => ({ label: name, value: name }))

/** 接口返回的银行类型编码 → 界面显示名（参考页 bankType 存的是中文名）。 */
const BANK_LABELS: Record<string, string> = {
  CIB: '兴业银行',
  CMB: '招商银行',
  CCB: '建设银行',
  BOCOM: '交通银行',
  PAB: '平安银行',
  SPDB: '浦发银行',
}

const OPTIONAL_COLUMNS = [
  { key: 'number', label: '编号' },
  { key: 'code', label: '组织编码' },
  { key: 'name', label: '组织名称' },
  { key: 'submitter', label: '提交人' },
  { key: 'taxpayerNum', label: '纳税人识别号' },
  { key: 'energyCompanyName', label: '能源公司名称' },
  { key: 'createrName', label: '创建人' },
  { key: 'createdDate', label: '创建时间' },
]

type OrganRow = SettlementOrganRow & {
  banks?: Array<{
    account?: string
    bankAccount?: string
    bankType?: string
    id?: number | string
  }>
  energyCompanyName?: string
}

type OrganQuery = {
  name: string
  page: number
  pageSize: number
}

type BankFormRow = {
  bankAccount: string
  bankType: string
  id: number
}

type SavePayload = {
  banks: Array<{ bankAccount: string; bankType: string }>
  code: string
  name: string
  number: number
  originalCode?: string
  submitter: string
  taxpayerNum: string
}

let bankSeed = 0

function nextBankId() {
  bankSeed += 1
  return Date.now() + bankSeed
}

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error ? error.message : fallback
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function formatNumber(value?: null | number | string) {
  if (value === undefined || value === null || value === '') return '-'
  return String(value).padStart(2, '0')
}

function energyCompany(row: OrganRow) {
  return row.energyCompanyName || row.organParentName || row.name || '-'
}

function bankLabel(bankType?: string) {
  if (!bankType) return ''
  return BANK_LABELS[bankType] ?? bankType
}

function rowBanks(row: OrganRow): BankFormRow[] {
  if (Array.isArray(row.banks) && row.banks.length > 0) {
    return row.banks.map((bank, index) => ({
      bankAccount: String(bank.bankAccount ?? bank.account ?? ''),
      bankType: bankLabel(String(bank.bankType ?? '')),
      id: Number(bank.id) || index + 1,
    }))
  }
  const list = row.organizationAccountDOList
  if (Array.isArray(list) && list.length > 0) {
    return list.map((bank: SettlementOrganBank, index: number) => ({
      bankAccount: String(bank.account ?? ''),
      bankType: bankLabel(String(bank.bankType ?? '')) || String(bank.bankName ?? ''),
      id: index + 1,
    }))
  }
  return []
}

function saveSettlementOrgan(data: SavePayload) {
  return requestBody<unknown>(`${SETTLEMENT_ORGAN_BASE}/save`, {
    method: 'POST',
    body: data,
  })
}

function deleteSettlementOrgan(code: string) {
  return requestBody<unknown>(`${SETTLEMENT_ORGAN_BASE}/delete`, {
    method: 'POST',
    body: { code },
  })
}

export default function SettlementOrganPage() {
  const { width } = useWindowDimensions()
  const narrow = width < 768

  const [rows, setRows] = useState<OrganRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [name, setName] = useState('')
  const [appliedName, setAppliedName] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(
    OPTIONAL_COLUMNS.map((column) => column.key)
  )

  // 新建 / 编辑弹窗
  const [editOpen, setEditOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editingCode, setEditingCode] = useState('')
  const [formNumber, setFormNumber] = useState('')
  const [formCode, setFormCode] = useState('')
  const [formName, setFormName] = useState('')
  const [formTaxpayerNum, setFormTaxpayerNum] = useState('')
  const [formSubmitter, setFormSubmitter] = useState('')
  const [formBanks, setFormBanks] = useState<BankFormRow[]>([])
  const [formError, setFormError] = useState<null | string>(null)

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 删除确认
  const [deleteTarget, setDeleteTarget] = useState<null | OrganRow>(null)
  const [deleteError, setDeleteError] = useState<null | string>(null)

  const load = useCallback(async (query: OrganQuery, options?: { append?: boolean }) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getSettlementOrganPage({
        current: query.page,
        name: query.name.trim() || undefined,
        pageSize: query.pageSize,
      })
      const pagedList = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(body.total ?? 0)
      setPage(query.page)
    } catch (err) {
      setError(errorMessage(err, '加载失败'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load({ name: '', page: 1, pageSize: 10 })
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setAppliedName(name)
    void load({ name, page: 1, pageSize })
  }

  const handleReset = () => {
    setName('')
    setAppliedName('')
    void load({ name: '', page: 1, pageSize })
  }

  const reload = (nextPage: number, nextSize = pageSize, keyword = appliedName) =>
    void load({ name: keyword, page: nextPage, pageSize: nextSize })

  const resetForm = () => {
    setEditingCode('')
    setFormNumber('')
    setFormCode('')
    setFormName('')
    setFormTaxpayerNum('')
    setFormSubmitter('')
    setFormBanks([])
    setFormError(null)
  }

  const openCreate = async () => {
    resetForm()
    let nextNumber = total + 1
    try {
      const body = await getSettlementOrganPage({ current: 1, pageSize: 1 })
      nextNumber = (body.total ?? 0) + 1
    } catch {
      nextNumber = total + 1
    }
    setFormNumber(String(nextNumber))
    setEditOpen(true)
  }

  const openEdit = (row: OrganRow) => {
    setEditingCode(row.code)
    setFormNumber(String(row.number ?? ''))
    setFormCode(row.code ?? '')
    setFormName(row.name ?? '')
    setFormTaxpayerNum(row.taxpayerNum === '-' ? '' : (row.taxpayerNum ?? ''))
    setFormSubmitter(row.submitter === '-' ? '' : (row.submitter ?? ''))
    setFormBanks(rowBanks(row))
    setFormError(null)
    setEditOpen(true)
  }

  const updateBank = (id: number, patch: Partial<BankFormRow>) => {
    setFormBanks((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    )
  }

  const addBank = () => {
    setFormBanks((prev) => [
      ...prev,
      { bankAccount: '', bankType: '', id: nextBankId() },
    ])
  }

  const removeBank = (id: number) => {
    setFormBanks((prev) => prev.filter((item) => item.id !== id))
  }

  const handleSave = async () => {
    if (!formCode.trim()) {
      setFormError('请输入组织编码')
      return
    }
    if (!formName.trim()) {
      setFormError('请输入组织名称')
      return
    }
    const numberText = formNumber.trim()
    if (!numberText || !/^\d+$/.test(numberText) || Number(numberText) < 1) {
      setFormError('请输入编号')
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      const payload: SavePayload = {
        banks: formBanks.map((bank) => ({
          bankAccount: bank.bankAccount,
          bankType: bank.bankType,
        })),
        code: formCode,
        name: formName,
        number: Number(numberText),
        submitter: formSubmitter,
        taxpayerNum: formTaxpayerNum,
      }
      if (editingCode) payload.originalCode = editingCode
      await saveSettlementOrgan(payload)
      setEditOpen(false)
      setNotice('保存成功')
      const nextPage = editingCode ? page : 1
      await load({ name: appliedName, page: nextPage, pageSize })
    } catch (err) {
      setFormError(errorMessage(err, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  const requestDelete = (row: OrganRow) => {
    setDeleteError(null)
    setDeleteTarget(row)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteSettlementOrgan(deleteTarget.code)
      setNotice('删除成功')
      setDeleteTarget(null)
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load({ name: appliedName, page: nextPage, pageSize })
    } catch (err) {
      setDeleteError(errorMessage(err, '删除失败'))
    }
  }

  const handleRefresh = () => {
    void load({ name: appliedName, page, pageSize })
    setNotice('刷新成功')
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

  const resetColumns = () => {
    setDraftKeys(OPTIONAL_COLUMNS.map((column) => column.key))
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
      formatNumber(row.number),
      row.code ?? '',
      row.name ?? '',
      row.submitter ?? '',
      row.taxpayerNum ?? '',
      energyCompany(row),
      row.createrName ?? '',
      row.createdDate ?? '',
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
    link.download = `结算组织-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${rows.length} 条数据`)
  }

  const columns = useMemo<DataTableColumn<OrganRow>[]>(() => {
    const all: Array<{
      key: string
      title: string
      width?: number
      render: (row: OrganRow) => ReactNode
    }> = [
      {
        key: 'number',
        title: '编号',
        width: 80,
        render: (row) => (
          <Text fontSize={14} color="$gray11">
            {formatNumber(row.number)}
          </Text>
        ),
      },
      {
        key: 'code',
        title: '组织编码',
        width: 120,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.code)}
          </Text>
        ),
      },
      {
        key: 'name',
        title: '组织名称',
        width: 250,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.name)}
          </Text>
        ),
      },
      {
        key: 'submitter',
        title: '提交人',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.submitter)}
          </Text>
        ),
      },
      {
        key: 'taxpayerNum',
        title: '纳税人识别号',
        width: 210,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {display(row.taxpayerNum)}
          </Text>
        ),
      },
      {
        key: 'energyCompanyName',
        title: '能源公司名称',
        width: 240,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {energyCompany(row)}
          </Text>
        ),
      },
      {
        key: 'createrName',
        title: '创建人',
        width: 180,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.createrName)}
          </Text>
        ),
      },
      {
        key: 'createdDate',
        title: '创建时间',
        width: 150,
        render: (row) => (
          <Text fontSize={14} color="$gray11">
            {display(row.createdDate)}
          </Text>
        ),
      },
      {
        key: 'operation',
        title: '操作',
        width: 140,
        render: (row) => (
          <XStack gap={12} items="center" flexWrap="wrap">
            <AppButton size="sm" variant="link" onPress={() => openEdit(row)}>
              编辑
            </AppButton>
            <AppButton
              size="sm"
              variant="link"
              danger
              onPress={() => requestDelete(row)}
            >
              删除
            </AppButton>
          </XStack>
        ),
      },
    ]
    return all.filter(
      (column) => column.key === 'operation' || visibleKeys.includes(column.key)
    )
  }, [visibleKeys])

  const bankColumns: DataTableColumn<BankFormRow>[] = [
    {
      key: 'bankType',
      title: '银行名称',
      width: 300,
      render: (row) => (
        <AppSelect
          options={BANK_OPTIONS}
          value={row.bankType}
          onChange={(value) => updateBank(row.id, { bankType: value })}
          placeholder="请选择"
          size="sm"
        />
      ),
    },
    {
      key: 'bankAccount',
      title: '银行账户',
      width: 300,
      render: (row) => (
        <AppInput
          value={row.bankAccount}
          onChangeText={(value) => updateBank(row.id, { bankAccount: value })}
          placeholder="请输入"
          size="sm"
        />
      ),
    },
    {
      key: '__operation',
      title: '操作',
      width: 64,
      render: (row) => (
        <AppButton size="xs" variant="link" danger onPress={() => removeBank(row.id)}>
          删除
        </AppButton>
      ),
    },
  ]

  const fieldWidth = narrow ? '100%' : undefined

  return (
    <PageShell title="结算组织">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterRow label="组织名称">
          <AppInput
            value={name}
            onChangeText={setName}
            placeholder="请输入组织名称"
            allowClear
            onSubmitEditing={handleSearch}
          />
        </FilterRow>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={exportCsv}
            onRefresh={handleRefresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumnSetting}
          >
            <AppButton variant="primary" onPress={() => void openCreate()}>
              新建结算组织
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
          <Text fontSize={12} color="$red10" mb={8}>
            {error}
          </Text>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row, index) => String(row.code ?? index)}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          onPrev={() => reload(Math.max(1, page - 1))}
          onNext={() => reload(Math.min(pages, page + 1))}
          loadedCount={rows.length}
          onLoadMore={() => void load({ name: appliedName, page: page + 1, pageSize }, { append: true })}
          onPageChange={(next) => reload(next)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            reload(1, size)
          }}
        />
      </TableCard>

      {/* 新建 / 编辑结算组织 */}
      <AppModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={editingCode ? '编辑结算组织' : '新建结算组织'}
        width={720}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setEditOpen(false)}>
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={saving}
              onPress={() => void handleSave()}
            >
              确定
            </AppButton>
          </XStack>
        }
      >
        <YStack gap={16}>
          {formError ? (
            <Text fontSize={12} color="$red10">
              {formError}
            </Text>
          ) : null}

          <FormItem label="编号" required>
            <AppInput
              value={formNumber}
              onChangeText={setFormNumber}
              placeholder="请输入编号"
              keyboardType="number-pad"
            />
          </FormItem>

          <XStack gap={20} flexWrap="wrap" width="100%">
            <YStack flex={1} minW={narrow ? 0 : 220} width={fieldWidth} gap={16}>
              <FormItem label="组织编码" required>
                <AppInput
                  value={formCode}
                  onChangeText={setFormCode}
                  placeholder="请输入组织编码"
                />
              </FormItem>
              <FormItem label="纳税人识别号">
                <AppInput
                  value={formTaxpayerNum}
                  onChangeText={setFormTaxpayerNum}
                  placeholder="请输入纳税人识别号"
                />
              </FormItem>
            </YStack>
            <YStack flex={1} minW={narrow ? 0 : 220} width={fieldWidth} gap={16}>
              <FormItem label="组织名称" required>
                <AppInput
                  value={formName}
                  onChangeText={setFormName}
                  placeholder="请输入组织名称"
                />
              </FormItem>
              <FormItem label="提交人">
                <AppInput
                  value={formSubmitter}
                  onChangeText={setFormSubmitter}
                  placeholder="请输入提交人"
                />
              </FormItem>
            </YStack>
          </XStack>

          <YStack gap={8} width="100%">
            <Text fontSize={14} fontWeight="600" color="$color">
              银行信息
            </Text>
            <DataTable
              columns={bankColumns}
              rows={formBanks}
              emptyText="暂无数据"
              rowKey={(row) => String(row.id)}
            />
            <AppButton
              block
              variant="default"
              startIcon={
                <Text fontSize={14} lineHeight={18} color="$gray11">
                  ＋
                </Text>
              }
              onPress={addBank}
            >
              添加一行数据
            </AppButton>
          </YStack>
        </YStack>
      </AppModal>

      {/* 列设置 */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={resetColumns}>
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

      {/* 删除确认 */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除结算组织"
        message={`确定要删除「${deleteTarget?.name ?? ''}」吗？`}
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
      {deleteError ? (
        <Text fontSize={12} color="$red10">
          {deleteError}
        </Text>
      ) : null}
    </PageShell>
  )
}
