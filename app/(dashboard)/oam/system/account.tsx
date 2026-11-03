import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableTabs } from '@/components/kit/TableTabs'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppButton } from '@/components/ui/Button'
import {
  deleteAccount,
  getAccountPage,
  getAccountRoles,
  resetAccountPassword,
  type AccountRole,
  type AccountRow,
} from '@/lib/api/account'
import { getAccountStationOptions } from '@/lib/api/account-edit'

/**
 * 账号管理列表页 —— 结构对齐 aofeine-yz `oam/system/account/index.vue`：
 * Page → FilterCard（用户名称 / 手机号码 / 状态 / 电站）→ TableCard
 * （角色页签 + 工具栏 + 表格 + 分页）+ 列设置弹窗 + 重置密码 / 删除确认弹窗。
 */

const DEFAULT_PAGE_SIZE = 10

/** 参考页的角色页签顺序；接口不可用时按此顺序展示已有角色 */
const ROLE_TAB_ORDER = ['系统管理员', '基本角色', '小程序用户', '全部权限角色', '仅发电量角色']

const STATE_OPTIONS = [
  { label: '正常', value: '0' },
  { label: '停用', value: '1' },
]

const OPTIONAL_COLUMNS = [
  { key: 'tenantName', label: '能源公司' },
  { key: 'fullName', label: '用户名称' },
  { key: 'username', label: '登陆账号' },
  { key: 'phone', label: '手机号码' },
  { key: 'roleName', label: '所属角色' },
  { key: 'state', label: '状态' },
  { key: 'validityPeriod', label: '账号有效期' },
]

type AccountQuery = {
  fullName: string
  page: number
  pageSize: number
  phone: string
  roleId: string
  siteUuid: string
  state: string
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function stateKind(state?: string) {
  if (state === 'enable' || state === '0') return 'enable'
  if (state === 'disable' || state === '1') return 'disable'
  return 'unknown'
}

function stateLabel(state?: string) {
  const kind = stateKind(state)
  if (kind === 'enable') return '正常'
  if (kind === 'disable') return '停用'
  return '-'
}

function toggleKey(list: string[], key: string) {
  return list.includes(key) ? list.filter((item) => item !== key) : [...list, key]
}

function succeeded(code: number) {
  return code === 0 || code === 200
}

export default function AccountListPage() {
  const router = useRouter()

  // 角色页签（selectAccount 必须带 roleId）
  const [roles, setRoles] = useState<AccountRole[]>([])
  const [roleId, setRoleId] = useState('')

  // 列表数据
  const [rows, setRows] = useState<AccountRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)

  // 筛选条件（与参考页一致：用户名称 / 手机号码 / 状态 / 电站）
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [state, setState] = useState('')
  const [siteUuid, setSiteUuid] = useState('')
  const [stationOptions, setStationOptions] = useState<{ label: string; value: string }[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  // 工具栏：密度 / 列设置
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(OPTIONAL_COLUMNS.map((c) => c.key))
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 危险操作确认
  const [resetTarget, setResetTarget] = useState<null | AccountRow>(null)
  const [deleteTarget, setDeleteTarget] = useState<null | AccountRow>(null)

  const load = useCallback(async (query: AccountQuery, options?: { append?: boolean }) => {
    if (!query.roleId) {
      setRows([])
      setTotal(0)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const body = await getAccountPage({
        current: query.page,
        name: query.fullName.trim() || undefined,
        pageSize: query.pageSize,
        phone: query.phone.trim() || undefined,
        roleId: query.roleId,
        siteUuid: query.siteUuid || undefined,
        state: query.state || undefined,
      })
      const pagedList = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(body.total ?? 0)
      setPage(query.page)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  const bootstrap = useCallback(async () => {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const [roleResult, stationResult] = await Promise.allSettled([
        getAccountRoles(),
        getAccountStationOptions(),
      ])
      if (roleResult.status !== 'fulfilled') throw roleResult.reason

      const nextRoles = roleResult.value ?? []
      setRoles(nextRoles)

      if (stationResult.status === 'fulfilled') {
        setStationOptions(
          (stationResult.value ?? []).map((station) => ({
            label: station.name,
            value: station.name,
          }))
        )
      } else {
        setStationOptions([])
      }

      const firstRoleId = nextRoles[0]?.id ?? ''
      setRoleId(firstRoleId)
      if (!firstRoleId) {
        setRows([])
        setTotal(0)
        setLoading(false)
        return
      }
      await load({
        fullName: '',
        page: 1,
        pageSize,
        phone: '',
        roleId: firstRoleId,
        siteUuid: '',
        state: '',
      })
    } catch (err) {
      setError(errorMessage(err))
      setLoading(false)
    }
    // 仅首次进入 / 重试时执行
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])

  useEffect(() => {
    void bootstrap()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const search = () => {
    setNotice(null)
    void load({ fullName, page: 1, pageSize, phone, roleId, siteUuid, state })
  }

  const reset = () => {
    setFullName('')
    setPhone('')
    setState('')
    setSiteUuid('')
    setNotice(null)
    void load({ fullName: '', page: 1, pageSize, phone: '', roleId, siteUuid: '', state: '' })
  }

  const selectRole = (nextRoleId: string) => {
    if (nextRoleId === roleId) return
    setRoleId(nextRoleId)
    setNotice(null)
    void load({ fullName, page: 1, pageSize, phone, roleId: nextRoleId, siteUuid, state })
  }

  const handleRefresh = () => {
    setNotice('刷新成功')
    void load({ fullName, page, pageSize, phone, roleId, siteUuid, state })
  }

  const toggleDensity = () => {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  const openColumnSetting = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const applyColumnSetting = () => {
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
    const header = OPTIONAL_COLUMNS.map((column) => column.label)
    const body = rows.map((row) => [
      row.tenantName ?? '',
      row.fullName ?? '',
      row.username ?? '',
      row.phone ?? '',
      row.roleName ?? '',
      stateLabel(row.state),
      row.validityPeriod ?? '',
    ])
    const csv = [header, ...body]
      .map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `账号管理-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${rows.length} 条数据`)
  }

  const applyResetPassword = async () => {
    if (!resetTarget) return
    const label = resetTarget.fullName || resetTarget.username || '该账号'
    setError(null)
    setNotice(null)
    try {
      const result = await resetAccountPassword(resetTarget.id)
      if (!succeeded(result.code)) {
        setError(result.msg || '密码重置失败')
      } else {
        setNotice(`已重置「${label}」的登录密码`)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setResetTarget(null)
    }
  }

  const applyDelete = async () => {
    if (!deleteTarget) return
    const label = deleteTarget.fullName || deleteTarget.username || '该账号'
    setError(null)
    setNotice(null)
    try {
      const result = await deleteAccount(deleteTarget.id)
      if (!succeeded(result.code)) {
        setError(result.msg || '删除失败')
        return
      }
      setNotice(`已删除账号：${label}`)
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load({ fullName, page: nextPage, pageSize, phone, roleId, siteUuid, state })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setDeleteTarget(null)
    }
  }

  const openEdit = (row: AccountRow) => {
    router.push({
      pathname: '/oam/system/account-edit',
      params: { id: row.id },
    } as any)
  }

  const openCreate = () => {
    router.push({
      pathname: '/oam/system/account-edit',
      params: { id: '0' },
    } as any)
  }

  const tabs = useMemo(() => {
    const ordered = [...roles].sort((a, b) => {
      const left = ROLE_TAB_ORDER.indexOf(a.name)
      const right = ROLE_TAB_ORDER.indexOf(b.name)
      return (left < 0 ? ROLE_TAB_ORDER.length : left) - (right < 0 ? ROLE_TAB_ORDER.length : right)
    })
    return ordered.map((role) => ({ label: role.name, value: role.id }))
  }, [roles])

  const columns = useMemo<DataTableColumn<AccountRow>[]>(() => {
    const all: Array<{
      key: string
      title: string
      width?: number
      align?: 'left' | 'center' | 'right'
      fixed?: 'right'
      render: (row: AccountRow) => any
    }> = [
      {
        key: 'tenantName',
        title: '能源公司',
        width: 260,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.tenantName)}
          </Text>
        ),
      },
      {
        key: 'fullName',
        title: '用户名称',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.fullName)}
          </Text>
        ),
      },
      {
        key: 'username',
        title: '登陆账号',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {display(row.username)}
          </Text>
        ),
      },
      {
        key: 'phone',
        title: '手机号码',
        width: 160,
        render: (row) => (
          <Text fontSize={14} color="$gray11">
            {display(row.phone)}
          </Text>
        ),
      },
      {
        key: 'roleName',
        title: '所属角色',
        width: 150,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.roleName)}
          </Text>
        ),
      },
      {
        key: 'state',
        title: '状态',
        width: 90,
        render: (row) => {
          const kind = stateKind(row.state)
          return (
            <Text
              fontSize={14}
              color={
                (kind === 'enable' ? '$green10' : kind === 'disable' ? '$red10' : '$gray10') as any
              }
            >
              {stateLabel(row.state)}
            </Text>
          )
        },
      },
      {
        key: 'validityPeriod',
        title: '账号有效期',
        width: 140,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {display(row.validityPeriod)}
          </Text>
        ),
      },
      {
        key: '__operation',
        title: '操作',
        width: 210,
        fixed: 'right',
        render: (row) => (
          <XStack gap={12} items="center" flexWrap="wrap" justify="flex-end">
            <AppButton size="xs" variant="link" onPress={() => openEdit(row)}>
              编辑
            </AppButton>
            <AppButton
              size="xs"
              variant="link"
              onPress={() => {
                setError(null)
                setResetTarget(row)
              }}
            >
              重置密码
            </AppButton>
            <AppButton
              size="xs"
              variant="link"
              danger
              onPress={() => {
                setError(null)
                setDeleteTarget(row)
              }}
            >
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
    <PageShell title="账号管理">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={reset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={search}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="用户名称">
            <AppInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="请输入用户名称"
              allowClear
              onSubmitEditing={search}
            />
          </FilterRow>
          <FilterRow label="手机号码">
            <AppInput
              value={phone}
              onChangeText={setPhone}
              placeholder="请输入手机号码"
              allowClear
              keyboardType="phone-pad"
              onSubmitEditing={search}
            />
          </FilterRow>
          <FilterRow label="状态">
            <AppSelect
              options={STATE_OPTIONS}
              value={state}
              placeholder="请选择"
              allowClear
              onChange={setState}
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppSelect
              options={stationOptions}
              value={siteUuid}
              placeholder="请选择"
              allowClear
              onChange={setSiteUuid}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        tabs={
          tabs.length > 0 ? (
            <TableTabs tabs={tabs} value={roleId} onChange={selectRole} />
          ) : undefined
        }
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={exportCsv}
            onRefresh={handleRefresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumnSetting}
          >
            <AppButton variant="primary" onPress={openCreate}>
              新建账号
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
          <XStack gap={12} items="center" flexWrap="wrap" mb={8}>
            <Text fontSize={12} color="$red10">
              {error}
            </Text>
            {roles.length === 0 ? (
              <AppButton size="xs" variant="link" onPress={() => void bootstrap()}>
                重试
              </AppButton>
            ) : null}
          </XStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => row.id}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          onPageChange={(next) =>
            void load({ fullName, page: next, pageSize, phone, roleId, siteUuid, state })
          }
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load({ fullName, page: 1, pageSize: size, phone, roleId, siteUuid, state })
          }}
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
              onPress={() => setDraftKeys(OPTIONAL_COLUMNS.map((c) => c.key))}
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
        <Text fontSize={14} color="$gray10" mb={12}>
          勾选需要在表格中展示的列，操作列为固定列。
        </Text>
        <YStack gap={12}>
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

      {/* 重置密码确认 */}
      <ConfirmModal
        open={resetTarget !== null}
        title="重置密码"
        message={`确定要重置「${
          resetTarget?.fullName || resetTarget?.username || '该账号'
        }」的登录密码吗？`}
        confirmText="重置"
        onConfirm={() => void applyResetPassword()}
        onCancel={() => setResetTarget(null)}
      />

      {/* 删除确认 */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除账号"
        message={`确定要删除账号「${
          deleteTarget?.fullName || deleteTarget?.username || '该账号'
        }」吗？`}
        confirmText="删除"
        danger
        onConfirm={() => void applyDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </PageShell>
  )
}
