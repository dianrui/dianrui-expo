import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { FormItem } from '@/components/kit/FormItem'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { Checkbox } from '@/components/form/Checkbox'
import { RadioGroupField } from '@/components/form/Radio'
import { AppButton } from '@/components/ui/Button'
import { deleteRole, getRolePage, type RoleRow } from '@/lib/api/system'
import {
  errorMessage,
  findRoleRowById,
  getRoleDetail,
  isNotFoundError,
  saveRole,
  type RolePayload,
} from '@/lib/api/role-edit'

/** 与 aofeine-yz `oam/system/role/index.vue` 的菜单权限树保持一致 */
const MENU_PERMISSION_TREE = [
  {
    key: 'monitor',
    title: '在线监测',
    children: [
      { key: 'monitor-station', title: '电站监测' },
      { key: 'monitor-device', title: '设备监测' },
    ],
  },
  {
    key: 'analysis',
    title: '诊断分析',
    children: [
      { key: 'analysis-station', title: '电站分析' },
      { key: 'analysis-dispatch', title: '异常组串派单' },
      { key: 'analysis-string', title: '电站组串分析' },
      { key: 'analysis-pollution', title: '电站污染分析' },
    ],
  },
  {
    key: 'report',
    title: '统计报表',
    children: [{ key: 'report-generation', title: '发电量统计' }],
  },
  {
    key: 'ops',
    title: '运维管理',
    children: [
      { key: 'ops-edit-order', title: '编辑工单' },
      { key: 'ops-view-order', title: '查看工单' },
      { key: 'ops-alarm', title: '告警处理' },
      { key: 'ops-alarm-order', title: '告警工单' },
      { key: 'ops-inspection', title: '巡检单' },
      { key: 'ops-string', title: '组串维护单' },
      { key: 'ops-billing', title: '计费管理' },
    ],
  },
  { key: 'big-screen', title: '光伏大屏', children: [] as { key: string; title: string }[] },
  {
    key: 'station',
    title: '电站管理',
    children: [
      { key: 'station-list', title: '电站列表' },
      { key: 'station-device-list', title: '设备列表' },
      { key: 'station-fetch', title: '获取电站' },
      { key: 'station-device-fetch', title: '获取设备' },
      { key: 'station-info', title: '电站信息' },
      { key: 'station-device-info', title: '设备信息' },
      { key: 'station-string', title: '组串信息' },
      { key: 'station-realtime', title: '实时监测' },
    ],
  },
  {
    key: 'system',
    title: '系统管理',
    children: [
      { key: 'system-settlement', title: '结算组织' },
      { key: 'system-account', title: '账号管理' },
      { key: 'system-role', title: '角色管理' },
      { key: 'system-role-edit', title: '编辑角色' },
      { key: 'system-account-edit', title: '编辑账号' },
      { key: 'system-ops-query', title: '运维查询权限' },
      { key: 'system-ops-edit', title: '运维编辑权限' },
      { key: 'system-full-hours', title: '满发小时分析' },
    ],
  },
]

const OPTIONAL_COLUMNS = [
  { key: 'name', label: '名称' },
  { key: 'remark', label: '描述' },
  { key: 'createTime', label: '创建时间' },
]

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function toggleKey(list: string[], key: string) {
  return list.includes(key) ? list.filter((item) => item !== key) : [...list, key]
}

export default function RoleListPage() {
  const [rows, setRows] = useState<RoleRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [name, setName] = useState('')
  const [appliedName, setAppliedName] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(OPTIONAL_COLUMNS.map((c) => c.key))

  // 新建 / 编辑弹窗
  const [editOpen, setEditOpen] = useState(false)
  const [editSaving, setEditSaving] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [formName, setFormName] = useState('')
  const [formRemark, setFormRemark] = useState('')
  const [handleWorkOrder, setHandleWorkOrder] = useState(true)
  const [menuPermissions, setMenuPermissions] = useState<string[]>([])
  const [formError, setFormError] = useState<null | string>(null)

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 删除确认
  const [deleteTarget, setDeleteTarget] = useState<null | RoleRow>(null)
  const [deleteError, setDeleteError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, nextSize: number, keyword: string, options?: { append?: boolean }) => {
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
        setError(errorMessage(err, '加载失败'))
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, pageSize, '')
    // 首次加载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setAppliedName(name)
    void load(1, pageSize, name)
  }

  const handleReset = () => {
    setName('')
    setAppliedName('')
    void load(1, pageSize, '')
  }

  const openCreate = () => {
    setEditingId('')
    setFormName('')
    setFormRemark('')
    setHandleWorkOrder(true)
    setMenuPermissions([])
    setFormError(null)
    setEditOpen(true)
  }

  const openEdit = async (row: RoleRow) => {
    setEditingId(row.id)
    setFormName(row.name ?? '')
    setFormRemark(String(row.remark ?? row.remake ?? ''))
    setHandleWorkOrder(true)
    setMenuPermissions([])
    setFormError(null)
    setEditOpen(true)
    try {
      const detail = await getRoleDetail(row.id)
      setFormName(detail.name ?? row.name ?? '')
      setFormRemark(String(detail.remark ?? detail.remake ?? ''))
      setHandleWorkOrder(
        detail.handleWorkOrder === undefined || detail.handleWorkOrder === null
          ? true
          : Boolean(detail.handleWorkOrder)
      )
      setMenuPermissions(Array.isArray(detail.menuPermissions) ? detail.menuPermissions : [])
    } catch (err) {
      if (isNotFoundError(err)) {
        // 演示环境角色详情接口 404：用列表行回填，权限留空，不伪造数据
        const fallback = await findRoleRowById(row.id).catch(() => null)
        if (fallback) setFormName(fallback.name ?? row.name ?? '')
        setFormError('角色详情接口不可用（404），已按列表行回填，菜单权限需重新选择')
      } else {
        setFormError(errorMessage(err, '角色详情加载失败'))
      }
    }
  }

  const handleSave = async () => {
    if (!formName.trim()) {
      setFormError('请输入名称')
      return
    }
    setEditSaving(true)
    setFormError(null)
    try {
      const payload: RolePayload = {
        handleWorkOrder,
        menuPermissions,
        name: formName.trim(),
        remark: formRemark,
      }
      if (editingId) payload.id = editingId
      await saveRole(payload)
      setEditOpen(false)
      setNotice(editingId ? '保存成功' : '新建成功')
      await load(page, pageSize, appliedName)
    } catch (err) {
      setFormError(errorMessage(err, '保存失败'))
    } finally {
      setEditSaving(false)
    }
  }

  const requestDelete = (row: RoleRow) => {
    setDeleteError(null)
    setDeleteTarget(row)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteRole(String(deleteTarget.id))
      setNotice(`已删除角色：${deleteTarget.name}`)
      setDeleteTarget(null)
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load(nextPage, pageSize, appliedName)
    } catch (err) {
      setDeleteError(errorMessage(err, '删除失败'))
    }
  }

  const handleRefresh = () => {
    setNotice('刷新成功')
    void load(page, pageSize, appliedName)
  }

  const toggleDensity = () => {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  const toggleColumn = (key: string) => {
    setDraftKeys((prev) => toggleKey(prev, key))
  }

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setVisibleKeys(OPTIONAL_COLUMNS.map((c) => c.key).filter((key) => draftKeys.includes(key)))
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
    const header = ['名称', '描述', '创建时间']
    const body = rows.map((row) => [
      row.name,
      row.remark ?? row.remake ?? '',
      row.createTime ?? '',
    ])
    const csv = [header, ...body]
      .map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `角色管理-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${rows.length} 条数据`)
  }

  const columns = useMemo<DataTableColumn<RoleRow>[]>(() => {
    const all: Array<{ key: string; title: string; width?: number; render: (row: RoleRow) => any }> = [
      {
        key: 'name',
        title: '名称',
        width: 280,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.name)}
          </Text>
        ),
      },
      {
        key: 'remark',
        title: '描述',
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {display(row.remark ?? row.remake)}
          </Text>
        ),
      },
      {
        key: 'createTime',
        title: '创建时间',
        width: 190,
        render: (row) => (
          <Text fontSize={14} color="$gray11">
            {display(row.createTime)}
          </Text>
        ),
      },
      {
        key: '__operation',
        title: '操作',
        width: 160,
        render: (row) => (
          <XStack gap={12} items="center">
            <AppButton size="sm" variant="link" onPress={() => void openEdit(row)}>
              编辑
            </AppButton>
            <AppButton size="sm" variant="danger" onPress={() => requestDelete(row)}>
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
    <PageShell title="角色管理">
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
        <FilterRow label="名称">
          <AppInput
            value={name}
            onChangeText={setName}
            placeholder="请输入名称"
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
            onColumnSetting={() => {
              setDraftKeys([...visibleKeys])
              setColumnOpen(true)
            }}
          >
            <AppButton variant="primary" onPress={openCreate}>
              新建角色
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
          rowKey={(row) => String(row.id)}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          onPrev={() => void load(Math.max(1, page - 1), pageSize, appliedName)}
          onNext={() => void load(Math.min(pages, page + 1), pageSize, appliedName)}
          onLoadMore={() => void load(page + 1, pageSize, appliedName, { append: true })}
          loadedCount={rows.length}
          onPageChange={(next) => void load(next, pageSize, appliedName)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, appliedName)
          }}
        />
      </TableCard>

      {/* 新建 / 编辑角色 */}
      <AppModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={editingId ? '编辑角色' : '新建角色'}
        width={1040}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setEditOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" onPress={() => void handleSave()} disabled={editSaving}>
              {editSaving ? '提交中…' : '提交'}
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

          <YStack
            gap={16}
            flex={1}
            p={18}
            borderWidth={1}
            borderColor="$borderColor"
            rounded={8}
          >
            <Text fontSize={16} fontWeight="600" color="$color">
              基本信息
            </Text>
            <FormItem label="名称" required>
              <AppInput
                value={formName}
                onChangeText={setFormName}
                placeholder="请输入角色名称"
              />
            </FormItem>
            <FormItem label="是否处理工单">
              <RadioGroupField
                value={handleWorkOrder ? 'yes' : 'no'}
                onChange={(value) => setHandleWorkOrder(value === 'yes')}
                orientation="horizontal"
                options={[
                  { label: '是', value: 'yes' },
                  { label: '否', value: 'no' },
                ]}
              />
            </FormItem>
            <FormItem label="描述">
              <AppTextArea
                value={formRemark}
                onChangeText={setFormRemark}
                placeholder="请输入角色描述"
              />
            </FormItem>
          </YStack>

          <YStack gap={12} p={18} borderWidth={1} borderColor="$borderColor" rounded={8}>
            <Text fontSize={16} fontWeight="600" color="$color">
              菜单权限分配
            </Text>
            <YStack gap={12} maxH={430} overflow="scroll">
              {MENU_PERMISSION_TREE.map((group) => {
                const childKeys = group.children.map((child) => child.key)
                const allChecked =
                  childKeys.length > 0 && childKeys.every((key) => menuPermissions.includes(key))
                return (
                  <YStack key={group.key} gap={8}>
                    <Checkbox
                      label={group.title}
                      checked={allChecked}
                      onChange={(next) => {
                        setMenuPermissions((prev) =>
                          next
                            ? Array.from(new Set([...prev, ...childKeys]))
                            : prev.filter((key) => !childKeys.includes(key))
                        )
                      }}
                    />
                    {group.children.length > 0 ? (
                      <XStack flexWrap="wrap" gap={12} pl={24}>
                        {group.children.map((child) => (
                          <Checkbox
                            key={child.key}
                            label={child.title}
                            checked={menuPermissions.includes(child.key)}
                            onChange={() =>
                              setMenuPermissions((prev) => toggleKey(prev, child.key))
                            }
                          />
                        ))}
                      </XStack>
                    ) : null}
                  </YStack>
                )
              })}
            </YStack>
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
              onPress={() => setDraftKeys(OPTIONAL_COLUMNS.map((c) => c.key))}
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

      {/* 删除确认 */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除角色"
        message={`确定要删除角色「${deleteTarget?.name ?? ''}」吗？`}
        confirmText="删除"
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
