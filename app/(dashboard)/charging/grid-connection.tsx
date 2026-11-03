import { useCallback, useEffect, useState } from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppButton } from '@/components/ui/Button'
import { request } from '@/lib/api/client'
import { getGridConnectionPage, type GridConnectionRow } from '@/lib/api/charging'
import { getStationPage } from '@/lib/api/station'

/**
 * 营账 · 购电方信息 —— 对照 `aofeine-yz/src/views/power-station/pages/
 * config-grid/index.vue`：
 *
 * Page(购电方信息, extra=新建购电方信息)
 * → FilterCard（电站 select + 重置/查询）
 * → TableCard（导出 / 刷新 / 密度 / 列设置 + DataTable + Pagination）
 * → 新建/编辑弹窗（电站、售电方名称、购电方名称、购电方公司编码、
 *   购电方公司名称、电厂编号、用电户编号、税率）
 * → 删除确认弹窗。
 *
 * 数据读取保持 `@/lib/api/charging` 的 `getGridConnectionPage`；新增/更新/
 * 删除接口 `lib/api/charging.ts` 尚未提供适配，这里按参考页 `config-grid/
 * api.ts` 的同一组后端路径直接调用（未改动 lib）。
 */

const GRID_API = '/api/aofei-energy-benefits/gridConnection'

/** 参考页：售电方名称取不到时退回的登录机构 */
const ORG_MAIN = '山西广粤新能源有限公司'

const PAGE_SIZE_OPTIONS = [10, 20, 50]

const COLUMN_OPTIONS = [
  { key: 'sitename', label: '电站名称' },
  { key: 'electricitysales', label: '售电方名称' },
  { key: 'electricitybuyer', label: '购电方名称' },
  { key: 'electricitybuyercompanycode', label: '购电方公司编码' },
  { key: 'electricitybuyercompany', label: '购电方公司名称' },
  { key: 'powerplantsn', label: '电厂编号' },
  { key: 'powerusersn', label: '用电户编号' },
  { key: 'taxrate', label: '税率' },
]

const DEFAULT_VISIBLE_KEYS = COLUMN_OPTIONS.map((column) => column.key)

type GridForm = {
  buyerCompanyCode: string
  buyerCompanyName: string
  buyerName: string
  meterNo: string
  plantCode: string
  sellerName: string
  station: string
  taxRate: string
}

type GridPayload = {
  electricitybuyer: string
  electricitybuyercompany: string
  electricitybuyercompanycode: string
  electricitysales: string
  powerplantsn: string
  powerusersn: string
  siteuuid: string
  taxrate: null | number
}

type FormErrors = Partial<Record<'station' | 'taxRate', string>>

function emptyForm(): GridForm {
  return {
    buyerCompanyCode: '',
    buyerCompanyName: '',
    buyerName: '',
    meterNo: '',
    plantCode: '',
    sellerName: '',
    station: '',
    taxRate: '13',
  }
}

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error ? error.message : fallback
}

/** 空文本统一显示为「-」，与参考页 `dash()` 一致 */
function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined) return fallback
  const text = String(value).trim()
  return text === '' ? fallback : text
}

/** 税率 13.0 -> "13"，空值「-」，与参考页 `normalizeTaxRate` 一致 */
function taxRateText(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  const num = Number(value)
  return Number.isFinite(num) ? String(num) : String(value)
}

function toText(value: unknown) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function buildPayload(form: GridForm): GridPayload {
  const taxRate = form.taxRate.trim()
  return {
    electricitybuyer: form.buyerName.trim(),
    electricitybuyercompany: form.buyerCompanyName.trim(),
    electricitybuyercompanycode: form.buyerCompanyCode.trim(),
    electricitysales: form.sellerName.trim(),
    powerplantsn: form.plantCode.trim(),
    powerusersn: form.meterNo.trim(),
    siteuuid: form.station,
    taxrate: taxRate === '' ? null : Number(taxRate),
  }
}

/** 参考页 `createGridConnection`（lib/api/charging.ts 尚未提供写接口） */
function createGridConnection(payload: GridPayload) {
  return request<unknown>(`${GRID_API}/insertGridConnection`, {
    method: 'POST',
    body: payload,
  })
}

/** 参考页 `updateGridConnection` */
function updateGridConnection(id: string, payload: GridPayload) {
  return request<unknown>(`${GRID_API}/updateGridConnection`, {
    method: 'POST',
    body: { ...payload, id },
  })
}

/** 参考页 `deleteGridConnection/{id}` */
function deleteGridConnection(id: string) {
  return request<unknown>(`${GRID_API}/deleteGridConnection/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: {},
  })
}

/** 参考页 `getOrganizaionName/{siteuuid}`：选择电站后预填售电方名称 */
async function fetchSellerName(siteUuid: string) {
  if (!siteUuid) return ''
  const data = await request<unknown>(
    `${GRID_API}/getOrganizaionName/${encodeURIComponent(siteUuid)}`
  )
  if (typeof data === 'string') return data
  return toText((data as { name?: unknown } | null)?.name)
}

function GridConnectionContent() {
  const { width } = useWindowDimensions()
  const narrow = width < 640
  const formItemProps = { horizontal: !narrow, labelWidth: 120 }

  const [rows, setRows] = useState<GridConnectionRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [siteUuid, setSiteUuid] = useState('')
  const [appliedSiteUuid, setAppliedSiteUuid] = useState('')
  const [stationOptions, setStationOptions] = useState<{ label: string; value: string }[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(DEFAULT_VISIBLE_KEYS)
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 新建 / 编辑弹窗
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState<GridForm>(emptyForm)
  const [formErrors, setFormErrors] = useState<FormErrors>({})
  const [formError, setFormError] = useState<null | string>(null)
  const [saving, setSaving] = useState(false)

  // 删除确认
  const [deleteTarget, setDeleteTarget] = useState<GridConnectionRow | null>(null)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextSiteUuid: string, options?: { append?: boolean }) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getGridConnectionPage({
          current: nextPage,
          pageSize: nextSize,
          siteUuid: nextSiteUuid || undefined,
        })
        const pagedList = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
        setTotal(body.total ?? 0)
        setPage(nextPage)
        setPageSize(nextSize)
        return true
      } catch (err) {
        setError(errorMessage(err, '加载失败'))
        return false
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, 10, '')
  }, [load])

  // 电站下拉：参考页取电站分页接口的全量数据
  useEffect(() => {
    let alive = true
    void getStationPage({ current: 1, pageSize: 1000 })
      .then((body) => {
        if (!alive) return
        const options = (body.data ?? [])
          .map((row) => ({ label: toText(row.name), value: toText(row.uuid) }))
          .filter((option) => option.label !== '' && option.value !== '')
        setStationOptions(options)
      })
      .catch(() => {
        if (alive) setStationOptions([])
      })
    return () => {
      alive = false
    }
  }, [])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setAppliedSiteUuid(siteUuid)
    void load(1, pageSize, siteUuid)
  }

  const handleReset = () => {
    setSiteUuid('')
    setAppliedSiteUuid('')
    void load(1, pageSize, '')
  }

  const reload = (nextPage: number, nextSize = pageSize) =>
    void load(nextPage, nextSize, appliedSiteUuid)

  const handleRefresh = async () => {
    const ok = await load(page, pageSize, appliedSiteUuid)
    if (ok) setNotice('刷新成功')
  }

  const toggleDensity = () => {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  const openColumnSetting = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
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

  /* ------------------------------ 新建 / 编辑 ------------------------------ */

  const openCreate = () => {
    setEditingId('')
    setForm(emptyForm())
    setFormErrors({})
    setFormError(null)
    setEditorOpen(true)
  }

  const openEdit = (row: GridConnectionRow) => {
    const rowTaxRate = taxRateText(row.taxrate)
    const next: GridForm = {
      buyerCompanyCode: toText(row.electricitybuyercompanycode),
      buyerCompanyName: toText(row.electricitybuyercompany),
      buyerName: toText(row.electricitybuyer),
      meterNo: toText(row.powerusersn),
      plantCode: toText(row.powerplantsn),
      sellerName: toText(row.electricitysales),
      station: toText(row.siteuuid),
      taxRate: rowTaxRate === '-' ? '' : rowTaxRate,
    }
    setEditingId(String(row.id))
    setForm(next)
    setFormErrors({})
    setFormError(null)
    setEditorOpen(true)

    // 源站编辑时「售电方名称」会带出登录机构（列表里仍显示未配置的「-」）
    if (!next.sellerName) {
      if (!next.station) {
        setForm((prev) => ({ ...prev, sellerName: ORG_MAIN }))
        return
      }
      void fetchSellerName(next.station)
        .then((name) => {
          setForm((prev) =>
            prev.station === next.station ? { ...prev, sellerName: name || ORG_MAIN } : prev
          )
        })
        .catch(() => {
          setForm((prev) =>
            prev.station === next.station ? { ...prev, sellerName: ORG_MAIN } : prev
          )
        })
    }
  }

  const updateForm = <K extends keyof GridForm>(key: K, value: GridForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const handleStationChange = (value: string) => {
    updateForm('station', value)
    if (!value) return
    void fetchSellerName(value)
      .then((name) => {
        if (name) {
          setForm((prev) => (prev.station === value ? { ...prev, sellerName: name } : prev))
        }
      })
      .catch(() => {
        // 预填失败不影响用户手动填写
      })
  }

  const handleSubmit = async () => {
    const nextErrors: FormErrors = {}
    if (!form.station) nextErrors.station = '请选择电站'
    const taxRate = form.taxRate.trim()
    if (taxRate !== '' && !/^\d+(\.\d{1,2})?$/.test(taxRate)) {
      nextErrors.taxRate = '请输入税率数字，如 13'
    }
    setFormErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSaving(true)
    setFormError(null)
    try {
      const payload = buildPayload(form)
      if (editingId) {
        await updateGridConnection(editingId, payload)
        setNotice('购电方信息已保存')
      } else {
        await createGridConnection(payload)
        setNotice('购电方信息已创建')
      }
      setEditorOpen(false)
      await load(page, pageSize, appliedSiteUuid)
    } catch (err) {
      setFormError(errorMessage(err, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  /* -------------------------------- 删除 / 导出 -------------------------------- */

  const handleDelete = async () => {
    if (!deleteTarget) return
    const label = display(deleteTarget.sitename, '')
    try {
      await deleteGridConnection(String(deleteTarget.id))
      setDeleteTarget(null)
      setNotice(`已删除「${label}」的购电方信息`)
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load(nextPage, pageSize, appliedSiteUuid)
    } catch (err) {
      setDeleteTarget(null)
      setError(errorMessage(err, '删除失败'))
    }
  }

  const exportCsv = async () => {
    if (Platform.OS !== 'web') {
      setNotice('当前平台不支持导出，请在 Web 端使用')
      return
    }
    setError(null)
    try {
      const body = await getGridConnectionPage({
        current: 1,
        pageSize: 1000,
        siteUuid: appliedSiteUuid || undefined,
      })
      const exported = body.data ?? []
      const columns = COLUMN_OPTIONS.filter((column) => visibleKeys.includes(column.key))
      const cellOf = (row: GridConnectionRow, key: string) => {
        if (key === 'taxrate') return taxRateText(row.taxrate)
        return display((row as Record<string, unknown>)[key], '')
      }
      const csv = [
        columns.map((column) => column.label),
        ...exported.map((row) => columns.map((column) => cellOf(row, column.key))),
      ]
        .map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
        .join('\r\n')
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      const now = new Date()
      const pad = (value: number) => String(value).padStart(2, '0')
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
        now.getDate()
      )}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
      link.href = url
      link.download = `购电方信息-${stamp}.csv`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(`已导出 ${exported.length} 条购电方信息`)
    } catch (err) {
      setError(errorMessage(err, '导出失败'))
    }
  }

  /* -------------------------------- 表格列 -------------------------------- */

  const allColumns: DataTableColumn<GridConnectionRow>[] = [
    {
      key: 'sitename',
      title: '电站名称',
      width: 130,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.sitename)}
        </Text>
      ),
    },
    {
      key: 'electricitysales',
      title: '售电方名称',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={2}>
          {display(row.electricitysales)}
        </Text>
      ),
    },
    {
      key: 'electricitybuyer',
      title: '购电方名称',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.electricitybuyer)}
        </Text>
      ),
    },
    {
      key: 'electricitybuyercompanycode',
      title: '购电方公司编码',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={2}>
          {display(row.electricitybuyercompanycode)}
        </Text>
      ),
    },
    {
      key: 'electricitybuyercompany',
      title: '购电方公司名称',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.electricitybuyercompany)}
        </Text>
      ),
    },
    {
      key: 'powerplantsn',
      title: '电厂编号',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$gray11">
          {display(row.powerplantsn)}
        </Text>
      ),
    },
    {
      key: 'powerusersn',
      title: '用电户编号',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$gray11">
          {display(row.powerusersn)}
        </Text>
      ),
    },
    {
      key: 'taxrate',
      title: '税率',
      width: 90,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {taxRateText(row.taxrate)}
        </Text>
      ),
    },
    {
      key: '__operation',
      title: '操作',
      width: 128,
      fixed: 'right',
      render: (row) => (
        <XStack gap={12} items="center">
          <AppButton size="sm" variant="link" onPress={() => openEdit(row)}>
            编辑
          </AppButton>
          <AppButton size="sm" variant="link" danger onPress={() => setDeleteTarget(row)}>
            删除
          </AppButton>
        </XStack>
      ),
    },
  ]

  const columns = allColumns.filter(
    (column) => column.key === '__operation' || visibleKeys.includes(column.key)
  )

  return (
    <PageShell
      title="购电方信息"
      extra={
        <AppButton variant="primary" onPress={openCreate}>
          新建购电方信息
        </AppButton>
      }
    >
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
        <FilterGrid>
          <FilterRow label="电站">
            <AppSelect
              options={stationOptions}
              value={siteUuid}
              onChange={setSiteUuid}
              placeholder="请选择电站"
              allowClear
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={() => void exportCsv()}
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
          rowKey={(row, index) => `${row.id ?? ''}-${index}`}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPrev={() => reload(Math.max(1, page - 1))}
          onNext={() => reload(Math.min(pages, page + 1))}
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, appliedSiteUuid, { append: true })}
          onPageChange={(next) => reload(next)}
          onPageSizeChange={(size) => reload(1, size)}
        />
      </TableCard>

      {/* 新建 / 编辑购电方信息 */}
      <AppModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? '编辑购电方信息' : '新建购电方信息'}
        width={640}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setEditorOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" loading={saving} onPress={() => void handleSubmit()}>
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

          <YStack gap={16} p={18} borderWidth={1} borderColor="$borderColor" rounded={8}>
            <Text fontSize={16} fontWeight="600" color="$color">
              基本信息
            </Text>

            <FormItem
              label="电站"
              required
              {...formItemProps}
              error={formErrors.station}
            >
              <AppSelect
                options={stationOptions}
                value={form.station}
                onChange={handleStationChange}
                placeholder="请选择电站"
              />
            </FormItem>

            <FormItem label="售电方名称" {...formItemProps}>
              <AppInput
                value={form.sellerName}
                onChangeText={(value) => updateForm('sellerName', value)}
                placeholder="请输入"
                maxLength={60}
              />
            </FormItem>

            <FormItem label="购电方名称" {...formItemProps}>
              <AppInput
                value={form.buyerName}
                onChangeText={(value) => updateForm('buyerName', value)}
                placeholder="请输入"
                maxLength={60}
              />
            </FormItem>

            <FormItem label="购电方公司编码" {...formItemProps}>
              <AppInput
                value={form.buyerCompanyCode}
                onChangeText={(value) => updateForm('buyerCompanyCode', value)}
                placeholder="请输入"
                maxLength={40}
              />
            </FormItem>

            <FormItem label="购电方公司名称" {...formItemProps}>
              <AppInput
                value={form.buyerCompanyName}
                onChangeText={(value) => updateForm('buyerCompanyName', value)}
                placeholder="请输入"
                maxLength={60}
              />
            </FormItem>

            <FormItem label="电厂编号" {...formItemProps}>
              <AppInput
                value={form.plantCode}
                onChangeText={(value) => updateForm('plantCode', value)}
                placeholder="请输入"
                maxLength={40}
              />
            </FormItem>

            <FormItem label="用电户编号" {...formItemProps}>
              <AppInput
                value={form.meterNo}
                onChangeText={(value) => updateForm('meterNo', value)}
                placeholder="请输入"
                maxLength={40}
              />
            </FormItem>

            <FormItem label="税率" {...formItemProps} error={formErrors.taxRate}>
              <AppInput
                value={form.taxRate}
                onChangeText={(value) => updateForm('taxRate', value)}
                placeholder="请输入"
                keyboardType="decimal-pad"
                maxLength={6}
              />
            </FormItem>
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
            <AppButton
              variant="link"
              onPress={() => setDraftKeys([...DEFAULT_VISIBLE_KEYS])}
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
            勾选需要在表格中展示的列，「操作」列为固定列。
          </Text>
          {COLUMN_OPTIONS.map((item) => (
            <Checkbox
              key={item.key}
              label={item.label}
              checked={draftKeys.includes(item.key)}
              onChange={() =>
                setDraftKeys((prev) =>
                  prev.includes(item.key)
                    ? prev.filter((key) => key !== item.key)
                    : [...prev, item.key]
                )
              }
            />
          ))}
        </YStack>
      </AppModal>

      {/* 删除确认 */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除确认"
        message={`确定删除「${display(deleteTarget?.sitename, '')}」的购电方信息吗？删除后不可恢复。`}
        confirmText="确定"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </PageShell>
  )
}

export default function GridConnectionPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 购电方信息">
      <GridConnectionContent />
    </PlatformGate>
  )
}
