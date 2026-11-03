import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { Checkbox } from '@/components/form/Checkbox'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { FilterCard, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { request, requestBody } from '@/lib/api/client'
import { getRolePage, type RoleRow } from '@/lib/api/system'

/**
 * 营账 · 角色管理 —— 对照 `aofeine-yz/src/views/power-station/pages/system-role/
 * index.vue`（`ServerListPage` + 列设置 + 新建/编辑弹窗）：
 *
 * Page(角色管理, extra=新建角色) → FilterCard（名称 + 重置/查询）
 * → TableCard（工具栏：导出 / 刷新 / 切换密度 / 列设置）
 * → DataTable（名称、描述、创建时间 + 固定操作列：编辑 / 删除）
 * → TablePager → 新建/编辑弹窗（名称、描述）→ 列设置弹窗 → 删除确认。
 *
 * 接口说明：列表沿用 `@/lib/api/system` 的 `getRolePage`；营账参考页的
 * 新建 / 更新 / 详情 / 删除走营账后端的 `role/insertRole`、`role/updateRole`、
 * `role/selectRoleInfoById/{id}`、`role/deleteRole/{ids}`（OAM 的
 * `role/save`、`role/delete` 是另一套端点，见 `lib/api/role-edit.ts` 的 404 说明）。
 * 这几个端点尚未收进 `lib/api`，先按 `lib/api/client` 的 `requestBody` 在本页
 * 调用，待 lib 抽出后迁移。
 */

const ROLE_BASE = '/api/aofei-system/role'

const DESCRIPTION_MAX = 100
const NAME_MAX = 30

type RoleDetail = {
  id?: number | string
  menuList?: unknown
  name?: string
  remake?: null | string
  remark?: null | string
  [key: string]: unknown
}

const COLUMN_OPTIONS = [
  { key: 'name', label: '名称' },
  { key: 'description', label: '描述' },
  { key: 'createTime', label: '创建时间' },
]

const DEFAULT_VISIBLE_KEYS = COLUMN_OPTIONS.map((column) => column.key)

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error && error.message ? error.message : fallback
}

/** 营账源站空文本统一显示「-」 */
function dash(value: unknown, fallback = '-') {
  if (value === null || value === undefined) return fallback
  const text = String(value).trim()
  return text === '' ? fallback : text
}

/** `2025-11-03 09:02:34` → `2025-11-03`（营账源站创建时间只到日） */
function dateText(value: unknown) {
  const text = dash(value, '')
  if (!text) return '-'
  const match = text.match(/\d{4}-\d{2}-\d{2}/)
  return match ? match[0] : text
}

function timestamp() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

/** 角色详情：营账端点 `role/selectRoleInfoById/{id}` */
function getRoleDetail(id: string) {
  return request<RoleDetail>(`${ROLE_BASE}/selectRoleInfoById/${encodeURIComponent(id)}`)
}

function insertRole(data: { name: string; remark: string }) {
  return requestBody<unknown>(`${ROLE_BASE}/insertRole`, {
    method: 'POST',
    body: { isOrderSendRole: 'true', menuList: [], name: data.name, remark: data.remark },
  })
}

function updateRole(data: Record<string, unknown>) {
  return requestBody<unknown>(`${ROLE_BASE}/updateRole`, {
    method: 'POST',
    body: data,
  })
}

function deleteRoleById(id: string) {
  return requestBody<unknown>(`${ROLE_BASE}/deleteRole/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: {},
  })
}

function RoleListView() {
  const [rows, setRows] = useState<RoleRow[]>([])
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
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [formName, setFormName] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [formError, setFormError] = useState<null | string>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [roleDetail, setRoleDetail] = useState<null | RoleDetail>(null)
  const [saving, setSaving] = useState(false)

  // 删除确认
  const [deleteTarget, setDeleteTarget] = useState<null | RoleRow>(null)
  const [deleteError, setDeleteError] = useState<null | string>(null)

  const load = useCallback(async (nextPage: number, nextSize: number, keyword: string, options?: { append?: boolean }) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getRolePage({
        current: nextPage,
        name: keyword.trim() || undefined,
        pageSize: nextSize,
      })
      const list = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...list])
        else setRows(list)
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

  const openCreate = () => {
    setEditingId('')
    setFormName('')
    setFormDescription('')
    setFormError(null)
    setRoleDetail(null)
    setDetailLoading(false)
    setEditorOpen(true)
  }

  const openEdit = async (row: RoleRow) => {
    setEditingId(row.id)
    setFormName(row.name ?? '')
    setFormDescription(String(row.remark ?? row.remake ?? ''))
    setFormError(null)
    setRoleDetail(null)
    setEditorOpen(true)
    setDetailLoading(true)
    try {
      const detail = await getRoleDetail(row.id)
      setRoleDetail(detail ?? null)
      setFormName(detail?.name ?? row.name ?? '')
      setFormDescription(String(detail?.remark ?? detail?.remake ?? row.remark ?? row.remake ?? ''))
    } catch (err) {
      // 详情接口不可用时按列表行回填，保存只提交名称与描述，不伪造菜单权限
      setFormError(
        `角色详情接口不可用：${errorMessage(err)}。保存时仅提交名称与描述，菜单权限等配置不会被改写。`
      )
    } finally {
      setDetailLoading(false)
    }
  }

  const handleSave = async () => {
    const nextName = formName.trim()
    const nextDescription = formDescription.trim()

    if (!nextName) {
      setFormError('请输入角色名称')
      return
    }
    if (nextName.length > NAME_MAX) {
      setFormError(`角色名称长度为 1-${NAME_MAX} 个字符`)
      return
    }
    const duplicated = rows.some(
      (row) => row.id !== editingId && String(row.name ?? '').trim() === nextName
    )
    if (duplicated) {
      setFormError(`角色「${nextName}」已存在`)
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      if (editingId) {
        const payload: Record<string, unknown> = {
          ...(roleDetail ?? {}),
          id: editingId,
          name: nextName,
          remark: nextDescription,
        }
        if (roleDetail) {
          payload.menuList = Array.isArray(roleDetail.menuList) ? roleDetail.menuList : []
        }
        await updateRole(payload)
        setNotice(`角色「${nextName}」已保存`)
      } else {
        await insertRole({ name: nextName, remark: nextDescription })
        setNotice(`角色「${nextName}」已创建`)
      }
      setEditorOpen(false)
      await load(editingId ? page : 1, pageSize, appliedName)
    } catch (err) {
      setFormError(errorMessage(err, editingId ? '保存失败' : '创建失败'))
    } finally {
      setSaving(false)
    }
  }

  const requestDelete = (row: RoleRow) => {
    setDeleteError(null)
    setDeleteTarget(row)
  }

  const handleDelete = async () => {
    const target = deleteTarget
    setDeleteTarget(null)
    if (!target) return
    setDeleteError(null)
    try {
      await deleteRoleById(target.id)
      setNotice(`角色「${target.name}」已删除`)
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load(nextPage, pageSize, appliedName)
    } catch (err) {
      setDeleteError(errorMessage(err, '删除失败'))
    }
  }

  const handleRefresh = () => {
    void load(page, pageSize, appliedName)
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
    const visibleColumns = COLUMN_OPTIONS.filter((column) => visibleKeys.includes(column.key))
    const body = rows.map((row) =>
      visibleColumns.map((column) => {
        if (column.key === 'description') return dash(row.remark ?? row.remake)
        if (column.key === 'createTime') return dateText(row.createTime)
        return dash(row.name)
      })
    )
    const csv = [visibleColumns.map((column) => column.label), ...body]
      .map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `角色管理-${timestamp()}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${rows.length} 条角色`)
  }

  const columns = useMemo<DataTableColumn<RoleRow>[]>(() => {
    const all: DataTableColumn<RoleRow>[] = [
      {
        key: 'name',
        title: '名称',
        width: 420,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {dash(row.name)}
          </Text>
        ),
      },
      {
        key: 'description',
        title: '描述',
        width: 260,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {dash(row.remark ?? row.remake)}
          </Text>
        ),
      },
      {
        key: 'createTime',
        title: '创建时间',
        width: 320,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {dateText(row.createTime)}
          </Text>
        ),
      },
      {
        key: '__operation',
        title: '操作',
        width: 128,
        render: (row) => (
          <XStack gap={8} items="center">
            <AppButton size="sm" variant="link" onPress={() => void openEdit(row)}>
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
      (column) => column.key === '__operation' || visibleKeys.includes(column.key)
    )
  }, [visibleKeys])

  return (
    <PageShell
      title="角色管理"
      extra={
        <AppButton variant="primary" onPress={openCreate}>
          新建角色
        </AppButton>
      }
    >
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
        <FilterRow label="名称">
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
          />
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

      {/* 新建 / 编辑角色（参考页 Modal width=min(520px, 94vw)，ok=确定 / cancel=取消） */}
      <AppModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? '编辑角色' : '新建角色'}
        width={520}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setEditorOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" loading={saving} onPress={() => void handleSave()}>
              确定
            </AppButton>
          </XStack>
        }
      >
        <YStack gap={16}>
          {formError ? (
            <Text fontSize={12} lineHeight={18} color="$red10">
              {formError}
            </Text>
          ) : null}

          <FormItem label="名称" required>
            <AppInput
              value={formName}
              onChangeText={setFormName}
              placeholder="请输入"
              maxLength={NAME_MAX}
              allowClear
              disabled={detailLoading}
            />
          </FormItem>

          <FormItem label="描述" hint={`${formDescription.length}/${DESCRIPTION_MAX}`}>
            <AppTextArea
              value={formDescription}
              onChangeText={(text) => setFormDescription(text.slice(0, DESCRIPTION_MAX))}
              placeholder="请输入"
              numberOfLines={3}
              disabled={detailLoading}
            />
          </FormItem>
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
          勾选需要在表格中展示的列，「操作」列为固定列。
        </Text>
        {COLUMN_OPTIONS.map((item) => (
          <Checkbox
            key={item.key}
            label={item.label}
            checked={draftKeys.includes(item.key)}
            onChange={() => toggleColumn(item.key)}
          />
        ))}
      </AppModal>

      {/* 删除确认（参考页 Modal.confirm：删除确认 / 确定 / 取消 / danger） */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除确认"
        message={`确定删除角色「${deleteTarget?.name ?? ''}」吗？删除后不可恢复。`}
        confirmText="确定"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </PageShell>
  )
}

export default function ChargingRolePage() {
  return (
    <PlatformGate platform="charging" title="营账 · 角色管理">
      <RoleListView />
    </PlatformGate>
  )
}
