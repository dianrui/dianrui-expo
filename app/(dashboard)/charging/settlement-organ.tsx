import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { Checkbox } from '@/components/form/Checkbox'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { FilterCard, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { requestBody } from '@/lib/api/client'
import {
  getSettlementOrganPage,
  type SettlementOrganBank,
  type SettlementOrganRow,
} from '@/lib/api/system'

/**
 * 营账 · 结算组织 —— 对照 `aofeine-yz/src/views/power-station/pages/system-organ/
 * index.vue`：
 *
 * Page(结算组织) → FilterCard（组织名称 + 重置/查询）
 * → TableCard（工具栏左侧「新建结算组织」，右侧导出 / 刷新 / 切换密度 / 列设置）
 * → DataTable（编号、组织编码、组织名称、提交人、纳税人识别号、能源公司名称、
 *   创建人、创建时间 + 固定操作列：编辑 / 删除）→ TablePager
 * → 新建/编辑弹窗（编号、组织编码、组织名称、纳税人识别号、提交人 +
 *   银行信息子表 + 添加一行数据）→ 列设置弹窗 → 删除确认（提示 / 请确认是否删除！）。
 *
 * 接口说明：列表沿用 `@/lib/api/system` 的 `getSettlementOrganPage`；营账参考页的
 * 保存 / 删除走营账后端 `SettlementOrgan/insertOrgan`、`updateOrganName`、
 * `deleteByIds/{ids}`（与 OAM 的 `SettlementOrgan/save`、`delete` 不是同一套端点）。
 * 这几个端点尚未收进 `lib/api`，先按 `lib/api/client` 的 `requestBody` 在本页
 * 调用，待 lib 抽出后迁移。
 */

const ORGAN_BASE = '/api/aofei-system/SettlementOrgan'

const NUMBER_MAX = 10
const CODE_MAX = 20
const NAME_MAX = 50
const TAXPAYER_MAX = 20
const SUBMITTER_MAX = 30

/** 营账源站银行代码 ↔ 名称（`system-organ/api.ts` 的 BANK_TYPE_TO_NAME） */
const BANK_TYPE_TO_NAME: Record<string, string> = {
  BCM: '交通银行',
  CCB: '建设银行',
  CIB: '兴业银行',
  CMB: '招商银行',
  GDRCC: '广东农村信用社',
  SPABANK: '平安银行',
  SPDB: '浦发银行',
}

const NAME_TO_BANK_TYPE: Record<string, string> = Object.fromEntries(
  Object.entries(BANK_TYPE_TO_NAME).map(([code, name]) => [name, code])
)

const BANK_OPTIONS = Object.values(BANK_TYPE_TO_NAME).map((name) => ({
  label: name,
  value: name,
}))

/** 参考页固定列：编号 / 组织编码 / 组织名称；其余 5 列可通过列设置显隐 */
const OPTIONAL_COLUMNS = [
  { key: 'submitter', label: '提交人' },
  { key: 'taxpayerNum', label: '纳税人识别号' },
  { key: 'energyCompany', label: '能源公司名称' },
  { key: 'creator', label: '创建人' },
  { key: 'createTime', label: '创建时间' },
]

const OPTIONAL_KEYS = OPTIONAL_COLUMNS.map((column) => column.key)
const DEFAULT_VISIBLE_KEYS = [...OPTIONAL_KEYS]

type OrganBank = {
  bankAccount: string
  /** 银行名称；接口返回的是代码，未知代码原样保留 */
  bankType: string
  id: string
}

type OrganRow = {
  banks: OrganBank[]
  code: string
  createTime: string
  creator: string
  energyCompany: string
  id: string
  name: string
  number: string
  submitter: string
  taxpayerNum: string
}

type FormErrors = {
  code?: string
  name?: string
  number?: string
  taxpayerNum?: string
}

let bankSeed = 0

function nextBankId() {
  bankSeed += 1
  return `${Date.now()}${bankSeed}`
}

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error && error.message ? error.message : fallback
}

/** 营账源站空文本统一显示「-」 */
function dash(value: unknown, fallback = '-') {
  if (value === null || value === undefined) return fallback
  const text = String(value).trim()
  return text === '' ? fallback : text
}

/** `2025-08-27 22:27:26` → `2025-08-27`（营账源站创建时间只到日） */
function dateText(value: unknown) {
  const text = dash(value, '')
  if (!text) return '-'
  const match = text.match(/\d{4}-\d{2}-\d{2}/)
  return match ? match[0] : text
}

function toText(value: unknown) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function bankName(code: string) {
  return BANK_TYPE_TO_NAME[code] ?? code
}

/** 接口行 → 页面模型（`system-organ/api.ts` 的 mapOrganRow） */
function mapRow(raw: SettlementOrganRow): OrganRow {
  const rawBanks: SettlementOrganBank[] = Array.isArray(raw.organizationAccountDOList)
    ? raw.organizationAccountDOList
    : []
  return {
    banks: rawBanks.map((bank, index) => {
      const code = toText(bank?.bankType)
      return {
        bankAccount: toText(bank?.account),
        bankType: bankName(code),
        id: String(bank?.id ?? `${raw.id ?? 'bank'}-${index}`),
      }
    }),
    code: toText(raw.code),
    createTime: dateText(raw.createdDate),
    creator: toText(raw.createrName),
    energyCompany: toText(raw.organParentName),
    id: String(raw.id ?? ''),
    name: toText(raw.name),
    number: toText(raw.number),
    submitter: toText(raw.submitter),
    taxpayerNum: toText(raw.taxpayerNum),
  }
}

/** 页面模型 → 接口提交体（`system-organ/api.ts` 的 toOrganPayload） */
function toPayload(row: {
  banks: OrganBank[]
  code: string
  id?: string
  name: string
  number: string
  submitter: string
  taxpayerNum: string
}) {
  return {
    ...(row.id ? { id: row.id } : {}),
    code: row.code,
    name: row.name,
    number: row.number,
    organizationAccountDOList: row.banks.map((bank, index) => ({
      account: bank.bankAccount,
      accountType: '',
      bankName: '',
      bankType: NAME_TO_BANK_TYPE[bank.bankType] ?? bank.bankType,
      id: bank.id || `${Date.now() + index}`,
    })),
    submitter: row.submitter,
    taxpayerNum: row.taxpayerNum,
  }
}

function insertOrgan(data: ReturnType<typeof toPayload>) {
  return requestBody<unknown>(`${ORGAN_BASE}/insertOrgan`, { method: 'POST', body: data })
}

function updateOrgan(data: ReturnType<typeof toPayload>) {
  return requestBody<unknown>(`${ORGAN_BASE}/updateOrganName`, { method: 'POST', body: data })
}

function deleteOrgan(id: string) {
  return requestBody<unknown>(`${ORGAN_BASE}/deleteByIds/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: {},
  })
}

function timestamp() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

function SettlementOrganView() {
  const [rows, setRows] = useState<OrganRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')
  const [name, setName] = useState('')
  const [appliedName, setAppliedName] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | { message: string; title: string }>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const [visibleKeys, setVisibleKeys] = useState<string[]>([...DEFAULT_VISIBLE_KEYS])
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 新建 / 编辑弹窗
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [formNumber, setFormNumber] = useState('')
  const [formCode, setFormCode] = useState('')
  const [formName, setFormName] = useState('')
  const [formTaxpayerNum, setFormTaxpayerNum] = useState('')
  const [formSubmitter, setFormSubmitter] = useState('')
  const [formBanks, setFormBanks] = useState<OrganBank[]>([])
  const [formErrors, setFormErrors] = useState<FormErrors>({})
  const [formError, setFormError] = useState<null | string>(null)
  const [saving, setSaving] = useState(false)

  // 删除确认（组织 / 银行子行）
  const [deleteTarget, setDeleteTarget] = useState<null | OrganRow>(null)
  const [deleteError, setDeleteError] = useState<null | string>(null)
  const [bankDeleteTarget, setBankDeleteTarget] = useState<null | OrganBank>(null)

  const load = useCallback(async (nextPage: number, nextSize: number, keyword: string, options?: { append?: boolean }) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getSettlementOrganPage({
        current: nextPage,
        name: keyword.trim() || undefined,
        pageSize: nextSize,
      })
      const pagedList = (body.data ?? []).map(mapRow)
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(body.total ?? 0)
      setPage(nextPage)
    } catch (err) {
      setError({ title: '加载失败', message: errorMessage(err) })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, 10, '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setAppliedName(name)
    setNotice(null)
    void load(1, pageSize, name)
  }

  const handleReset = () => {
    setName('')
    setAppliedName('')
    setNotice(null)
    void load(1, pageSize, '')
  }

  const handleRefresh = () => {
    void load(page, pageSize, appliedName)
    setNotice('刷新成功')
  }

  /** 参考页 nextNumber：当前页最大编号 + 1，两位补零 */
  const nextNumber = () => {
    const max = rows.reduce((value, row) => Math.max(value, Number.parseInt(row.number, 10) || 0), 0)
    return String(max + 1).padStart(2, '0')
  }

  const openCreate = () => {
    setEditingId('')
    setFormNumber(nextNumber())
    setFormCode('')
    setFormName('')
    setFormTaxpayerNum('')
    setFormSubmitter('')
    setFormBanks([])
    setFormErrors({})
    setFormError(null)
    setFormOpen(true)
  }

  const openEdit = (row: OrganRow) => {
    setEditingId(row.id)
    setFormNumber(row.number)
    setFormCode(row.code)
    setFormName(row.name)
    setFormTaxpayerNum(row.taxpayerNum)
    setFormSubmitter(row.submitter)
    setFormBanks(row.banks.map((bank) => ({ ...bank })))
    setFormErrors({})
    setFormError(null)
    setFormOpen(true)
  }

  const updateBank = (id: string, patch: Partial<OrganBank>) => {
    setFormBanks((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const addBank = () => {
    setFormBanks((prev) => [...prev, { bankAccount: '', bankType: '', id: nextBankId() }])
  }

  const removeBank = (id: string) => {
    setFormBanks((prev) => prev.filter((item) => item.id !== id))
  }

  const validateForm = () => {
    const next: FormErrors = {}
    const number = formNumber.trim()
    const code = formCode.trim()
    const organName = formName.trim()
    const taxpayerNum = formTaxpayerNum.trim().toUpperCase()

    if (!number) next.number = '请输入编号'
    if (!code) next.code = '请输入组织编码'
    else if (code.length > CODE_MAX) next.code = `最多 ${CODE_MAX} 个字符`
    else if (rows.some((row) => row.code === code && row.id !== editingId)) {
      next.code = '组织编码已存在'
    }
    if (!organName) next.name = '请输入组织名称'
    else if (organName.length > NAME_MAX) next.name = `最多 ${NAME_MAX} 个字符`
    if (taxpayerNum && !/^[0-9A-Z]{15,20}$/.test(taxpayerNum)) {
      next.taxpayerNum = '请输入 15-20 位大写字母或数字'
    }

    setFormErrors(next)
    return {
      ok: Object.keys(next).length === 0,
      taxpayerNum,
      values: { code, name: organName, number, submitter: formSubmitter.trim() },
    }
  }

  const handleSave = async () => {
    const result = validateForm()
    if (!result.ok) return

    setSaving(true)
    setFormErrors({})
    setFormError(null)
    try {
      const payload = toPayload({
        ...(editingId ? { id: editingId } : {}),
        banks: formBanks,
        code: result.values.code,
        name: result.values.name,
        number: result.values.number,
        submitter: result.values.submitter,
        taxpayerNum: result.taxpayerNum,
      })
      if (editingId) {
        await updateOrgan(payload)
        setNotice('结算组织已更新')
      } else {
        await insertOrgan(payload)
        setNotice('结算组织已创建')
      }
      setFormOpen(false)
      await load(editingId ? page : 1, pageSize, appliedName)
    } catch (err) {
      setFormError(errorMessage(err, editingId ? '更新失败' : '创建失败'))
    } finally {
      setSaving(false)
    }
  }

  const requestDelete = (row: OrganRow) => {
    setDeleteError(null)
    setDeleteTarget(row)
  }

  const handleDelete = async () => {
    const target = deleteTarget
    setDeleteTarget(null)
    if (!target) return
    setDeleteError(null)
    try {
      await deleteOrgan(target.id)
      setNotice('删除成功')
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load(nextPage, pageSize, appliedName)
    } catch (err) {
      setDeleteError(errorMessage(err, '删除失败'))
    }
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
    setDraftKeys([...DEFAULT_VISIBLE_KEYS])
  }

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setVisibleKeys(DEFAULT_VISIBLE_KEYS.filter((key) => draftKeys.includes(key)))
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
    const header = [
      '编号',
      '组织编码',
      '组织名称',
      '提交人',
      '纳税人识别号',
      '能源公司名称',
      '创建人',
      '创建时间',
    ]
    const body = rows.map((row) => [
      dash(row.number),
      dash(row.code),
      dash(row.name),
      dash(row.submitter),
      dash(row.taxpayerNum),
      dash(row.energyCompany),
      dash(row.creator),
      dash(row.createTime),
    ])
    const csv = [header, ...body]
      .map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `结算组织-${timestamp()}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${rows.length} 条结算组织`)
  }

  const columns = useMemo<DataTableColumn<OrganRow>[]>(() => {
    const all: DataTableColumn<OrganRow>[] = [
      {
        key: 'number',
        title: '编号',
        width: 55,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {dash(row.number)}
          </Text>
        ),
      },
      {
        key: 'code',
        title: '组织编码',
        width: 90,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {dash(row.code)}
          </Text>
        ),
      },
      {
        key: 'name',
        title: '组织名称',
        width: 212,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {dash(row.name)}
          </Text>
        ),
      },
      {
        key: 'submitter',
        title: '提交人',
        width: 72,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {dash(row.submitter)}
          </Text>
        ),
      },
      {
        key: 'taxpayerNum',
        title: '纳税人识别号',
        width: 215,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {dash(row.taxpayerNum)}
          </Text>
        ),
      },
      {
        key: 'energyCompany',
        title: '能源公司名称',
        width: 212,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {dash(row.energyCompany)}
          </Text>
        ),
      },
      {
        key: 'creator',
        title: '创建人',
        width: 212,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {dash(row.creator)}
          </Text>
        ),
      },
      {
        key: 'createTime',
        title: '创建时间',
        width: 117,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {dash(row.createTime)}
          </Text>
        ),
      },
      {
        key: '__operation',
        title: '操作',
        width: 110,
        render: (row) => (
          <XStack gap={8} items="center">
            <AppButton size="sm" variant="link" onPress={() => openEdit(row)}>
              编辑
            </AppButton>
            <AppButton size="sm" variant="link" danger onPress={() => requestDelete(row)}>
              删除
            </AppButton>
          </XStack>
        ),
      },
    ]
    return all.filter(
      (column) =>
        column.key === '__operation' ||
        !OPTIONAL_KEYS.includes(column.key) ||
        visibleKeys.includes(column.key)
    )
  }, [visibleKeys])

  const bankColumns: DataTableColumn<OrganBank>[] = [
    {
      key: 'bankType',
      title: '银行名称',
      width: 260,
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
      key: 'bankOperation',
      title: '操作',
      width: 64,
      render: (row) => (
        <AppButton size="xs" variant="link" danger onPress={() => setBankDeleteTarget(row)}>
          删除
        </AppButton>
      ),
    },
  ]

  return (
    <PageShell title="结算组织">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" disabled={loading} onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterRow label="组织名称">
          <AppInput
            value={name}
            onChangeText={setName}
            placeholder="请输入"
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
            <AppButton variant="primary" onPress={openCreate}>
              新建结算组织
            </AppButton>
          </TableToolbar>
        }
      >
        {notice ? (
          <Text fontSize={12} color="$gray10" mb={8}>
            {notice}
          </Text>
        ) : null}
        {deleteError ? (
          <Text fontSize={12} color="$red10" mb={8}>
            {deleteError}
          </Text>
        ) : null}
        {error ? (
          <XStack width="100%" mb={12}>
            <Alert variant="error" title={error.title} message={error.message} />
          </XStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => String(row.id)}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, appliedName, { append: true })}
          onPageChange={(next) => void load(next, pageSize, appliedName)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, appliedName)
          }}
        />
      </TableCard>

      {/* 新建 / 编辑结算组织（参考页 Modal width=720，ok=保存 / cancel=取消） */}
      <AppModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? '编辑结算组织' : '新建结算组织'}
        width={720}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setFormOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" loading={saving} onPress={() => void handleSave()}>
              保存
            </AppButton>
          </XStack>
        }
      >
        {formError ? (
          <Text fontSize={12} lineHeight={18} color="$red10">
            {formError}
          </Text>
        ) : null}

        <FormItem label="编号" required error={formErrors.number}>
          <AppInput
            value={formNumber}
            onChangeText={(value) => {
              setFormNumber(value.slice(0, NUMBER_MAX))
              setFormErrors((prev) => ({ ...prev, number: undefined }))
            }}
            placeholder="请输入编号"
            maxLength={NUMBER_MAX}
            allowClear
          />
        </FormItem>

        <FormItem label="组织编码" required error={formErrors.code}>
          <AppInput
            value={formCode}
            onChangeText={(value) => {
              setFormCode(value.slice(0, CODE_MAX))
              setFormErrors((prev) => ({ ...prev, code: undefined }))
            }}
            placeholder="请输入组织编码"
            maxLength={CODE_MAX}
            allowClear
          />
        </FormItem>

        <FormItem label="组织名称" required error={formErrors.name}>
          <AppInput
            value={formName}
            onChangeText={(value) => {
              setFormName(value.slice(0, NAME_MAX))
              setFormErrors((prev) => ({ ...prev, name: undefined }))
            }}
            placeholder="请输入组织名称"
            maxLength={NAME_MAX}
            allowClear
          />
        </FormItem>

        <FormItem label="纳税人识别号" error={formErrors.taxpayerNum}>
          <AppInput
            value={formTaxpayerNum}
            onChangeText={(value) => {
              setFormTaxpayerNum(value.slice(0, TAXPAYER_MAX))
              setFormErrors((prev) => ({ ...prev, taxpayerNum: undefined }))
            }}
            placeholder="请输入纳税人识别号"
            maxLength={TAXPAYER_MAX}
            allowClear
          />
        </FormItem>

        <FormItem label="提交人">
          <AppInput
            value={formSubmitter}
            onChangeText={(value) => setFormSubmitter(value.slice(0, SUBMITTER_MAX))}
            placeholder="请输入提交人"
            maxLength={SUBMITTER_MAX}
            allowClear
          />
        </FormItem>

        <YStack gap={8} width="100%">
          <Text fontSize={14} fontWeight="600" color="$color">
            银行信息
          </Text>
          <DataTable
            columns={bankColumns}
            rows={formBanks}
            emptyText="暂无数据"
            rowKey={(row) => row.id}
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
      </AppModal>

      {/* 列设置（参考页工具栏 Settings 图标） */}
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
        <Text fontSize={14} color="$gray10">
          勾选需要在表格中展示的列，编号 / 组织编码 / 组织名称 与操作为固定列。
        </Text>
        {OPTIONAL_COLUMNS.map((item) => (
          <Checkbox
            key={item.key}
            label={item.label}
            checked={draftKeys.includes(item.key)}
            onChange={() => toggleColumn(item.key)}
          />
        ))}
      </AppModal>

      {/* 删除确认（参考页 Popconfirm：提示 / 请确认是否删除！） */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="提示"
        message="请确认是否删除！"
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* 银行子行删除确认（参考页子表 Popconfirm，文案同上） */}
      <ConfirmModal
        open={bankDeleteTarget !== null}
        title="提示"
        message="请确认是否删除！"
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => {
          const target = bankDeleteTarget
          setBankDeleteTarget(null)
          if (target) removeBank(target.id)
        }}
        onCancel={() => setBankDeleteTarget(null)}
      />
    </PageShell>
  )
}

export default function ChargingSettlementOrganPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 结算组织">
      <SettlementOrganView />
    </PlatformGate>
  )
}
