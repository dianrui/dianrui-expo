import { useCallback, useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect } from '@/components/form/Select'
import { DateField } from '@/components/kit/DateField'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableTabs } from '@/components/kit/TableTabs'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  checkChargingLoginAvailable,
  createChargingAccount,
  deleteChargingAccountById,
  getChargingAccountDetail,
  getChargingAccountPage,
  getChargingAccountRoles,
  getChargingAccountSites,
  resetChargingAccountPassword,
  updateChargingAccount,
  type ChargingAccountDetail,
  type ChargingAccountRow,
  type ChargingAccountRole,
  type ChargingAccountSaveInput,
  type ChargingAccountSite,
} from '@/lib/api/charging'

/**
 * 营账 · 账号管理 —— 对照 `aofeine-yz/src/views/power-station/pages/
 * system-account/index.vue`（`ServerListPage` + 列设置 + 新建/编辑弹窗）：
 *
 * Page(账号管理, extra=新建账号) → FilterCard（用户名称 / 手机号码 / 状态 / 电站
 * + 重置/查询）→ TableCard（角色页签 + 工具栏：刷新 / 切换密度 / 列设置）
 * → DataTable（能源公司、用户名称、登陆账号、手机号码、所属角色、状态、
 * 账号有效期 + 固定操作列：编辑 / 重置密码 / 删除）→ TablePager
 * → 新建/编辑账号弹窗（能源公司、用户名称、登陆账号、手机号码、所属角色、
 * 状态、账号有效期、所属电站）→ 重置密码确认 → 重置密码成功（复制密码）
 * → 列设置弹窗 → 删除确认。
 *
 * 接口说明：营账账号接口（selectAccount / dataEcho / insertAccount /
 * updateAccount / deleteById / resetPassword / selectAllRole / selectAllSite /
 * duplicateQuery）见 `lib/api/charging.ts` 的「账号管理（营账）」小节。
 */

const DEFAULT_PAGE_SIZE = 10

const NAME_MAX = 40
const LOGIN_MAX = 30
const PHONE_MAX = 11

/** 参考页 Form label-col 宽 100px */
const EDITOR_LABEL_WIDTH = 100

const STATE_FILTER_OPTIONS = [
  { label: '启用', value: '启用' },
  { label: '停用', value: '停用' },
]

const STATE_RADIO_OPTIONS = [
  { label: '启用', value: '启用' },
  { label: '停用', value: '停用' },
]

const VALIDITY_RADIO_OPTIONS = [
  { label: '长期有效', value: 'longTerm' },
  { label: '自定义', value: 'custom' },
]

/** 列设置里的可选列（操作列为固定列，不在列表内） */
const COLUMN_OPTIONS = [
  { key: 'company', label: '能源公司' },
  { key: 'name', label: '用户名称' },
  { key: 'login', label: '登陆账号' },
  { key: 'phone', label: '手机号码' },
  { key: 'role', label: '所属角色' },
  { key: 'state', label: '状态' },
  { key: 'validity', label: '账号有效期' },
]

const DEFAULT_VISIBLE_KEYS = COLUMN_OPTIONS.map((column) => column.key)

const PAGE_SIZE_OPTIONS = [10, 20, 50]

type AccountForm = {
  company: string
  login: string
  longTerm: boolean
  name: string
  phone: string
  roleName: string
  state: '停用' | '启用'
  stationUuid: string
  validityEnd: string
  validityStart: string
}

type FormErrors = {
  login?: string
  name?: string
  phone?: string
  roleName?: string
  validity?: string
}

type LoadArgs = {
  name: string
  page: number
  pageSize: number
  phone: string
  roleId: string
  siteUuid: string
  status: string
}

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error && error.message ? error.message : fallback
}

/** 源站空值统一显示为「-」 */
function dash(value: unknown, fallback = '-') {
  if (value === null || value === undefined) return fallback
  const text = String(value).trim()
  return text === '' ? fallback : text
}

/** 接口里的有效期是单个日期，页面用区间控件承载，编辑时两端取同一天 */
function validityParts(row: ChargingAccountRow) {
  if (row.longTerm) return { validityEnd: '', validityStart: '' }
  const match = row.validity.match(/\d{4}-\d{2}-\d{2}/)
  const date = match ? match[0] : ''
  return { validityEnd: date, validityStart: date }
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <XStack width="100%" gap={16} items="center">
      <Text fontSize={14} color="$gray10">
        {label}
      </Text>
      <XStack flex={1} minW={0} justify="flex-end">
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {value}
        </Text>
      </XStack>
    </XStack>
  )
}

function AccountListView() {
  const auth = useAuth()
  const { brandColor } = useTemplateConfig()

  // 角色页签（selectAccount 必须带 roleId）；页签值为角色 id，展示角色名
  const [roles, setRoles] = useState<ChargingAccountRole[]>([])
  const [roleId, setRoleId] = useState('')

  // 列表数据
  const [rows, setRows] = useState<ChargingAccountRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)

  // 筛选条件（与参考页一致：用户名称 / 手机号码 / 状态 / 电站）
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [siteUuid, setSiteUuid] = useState('')

  // 角色与电站选项
  const [sites, setSites] = useState<ChargingAccountSite[]>([])
  /** 能源公司：取列表接口返回的 tenantName，兜底当前登录用户所属机构 */
  const [tenantName, setTenantName] = useState(auth.user?.tenantName ?? '')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  // 工具栏：密度 / 列设置
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')
  const [visibleKeys, setVisibleKeys] = useState<string[]>([...DEFAULT_VISIBLE_KEYS])
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 新建 / 编辑弹窗
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingRow, setEditingRow] = useState<ChargingAccountRow | null>(null)
  /** 编辑时 dataEcho 返回的完整数据，保存时用于保留页面未展示字段 */
  const [editingDetail, setEditingDetail] = useState<ChargingAccountDetail>({})
  const [form, setForm] = useState<AccountForm>({
    company: '',
    login: '',
    longTerm: true,
    name: '',
    phone: '',
    roleName: '',
    state: '启用',
    stationUuid: '',
    validityEnd: '',
    validityStart: '',
  })
  const [formErrors, setFormErrors] = useState<FormErrors>({})
  const [formError, setFormError] = useState<null | string>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // 重置密码
  const [resetOpen, setResetOpen] = useState(false)
  const [resetTarget, setResetTarget] = useState<ChargingAccountRow | null>(null)
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState<null | string>(null)
  const [resetResultOpen, setResetResultOpen] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [resetNotice, setResetNotice] = useState<null | string>(null)

  // 删除确认
  const [deleteTarget, setDeleteTarget] = useState<ChargingAccountRow | null>(null)

  const siteOptions = sites.map((site) => ({
    label: site.siteName,
    value: site.siteUuid,
  }))

  const roleOptions = roles.map((role) => ({ label: role.name, value: role.name }))

  const load = useCallback(async (args: LoadArgs, options?: { append?: boolean }) => {
    if (!args.roleId) {
      setRows([])
      setTotal(0)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const result = await getChargingAccountPage(args.roleId, {
        current: args.page,
        name: args.name.trim() || undefined,
        pageSize: args.pageSize,
        phone: args.phone.trim() || undefined,
        state:
          args.status === '启用' ? 'enable' : args.status === '停用' ? 'disable' : undefined,
        siteUuid: args.siteUuid || undefined,
      })
      const pagedList = result.items
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(result.total)
      setPage(args.page)
      const company = result.items.find((row) => row.company !== '')?.company
      if (company) setTenantName(company)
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
      const [roleResult, siteResult] = await Promise.allSettled([
        getChargingAccountRoles(),
        getChargingAccountSites(),
      ])
      if (roleResult.status !== 'fulfilled') throw roleResult.reason

      const nextRoles = roleResult.value ?? []
      setRoles(nextRoles)
      setSites(siteResult.status === 'fulfilled' ? siteResult.value ?? [] : [])

      const firstRoleId = nextRoles[0]?.id ?? ''
      setRoleId(firstRoleId)
      if (!firstRoleId) {
        setRows([])
        setTotal(0)
        setLoading(false)
        return
      }
      await load({
        name: '',
        page: 1,
        pageSize: DEFAULT_PAGE_SIZE,
        phone: '',
        roleId: firstRoleId,
        siteUuid: '',
        status: '',
      })
    } catch (err) {
      setError(errorMessage(err))
      setLoading(false)
    }
  }, [load])

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setNotice(null)
    void load({
      name,
      page: 1,
      pageSize,
      phone,
      roleId,
      siteUuid,
      status: stateFilter,
    })
  }

  const handleReset = () => {
    setName('')
    setPhone('')
    setStateFilter('')
    setSiteUuid('')
    setNotice(null)
    void load({
      name: '',
      page: 1,
      pageSize,
      phone: '',
      roleId,
      siteUuid: '',
      status: '',
    })
  }

  const handlePageChange = (nextPage: number, nextSize: number, append = false) => {
    const sizeChanged = nextSize !== pageSize
    if (sizeChanged) setPageSize(nextSize)
    void load({
      name,
      page: sizeChanged ? 1 : nextPage,
      pageSize: nextSize,
      phone,
      roleId,
      siteUuid,
      status: stateFilter,
    })
  }

  const handleRefresh = async () => {
    await load({ name, page, pageSize, phone, roleId, siteUuid, status: stateFilter })
    setNotice('刷新成功')
  }

  const selectRole = (nextRoleId: string) => {
    if (nextRoleId === roleId) return
    setRoleId(nextRoleId)
    setNotice(null)
    setPage(1)
    void load({
      name,
      page: 1,
      pageSize,
      phone,
      roleId: nextRoleId,
      siteUuid,
      status: stateFilter,
    })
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
    setVisibleKeys(DEFAULT_VISIBLE_KEYS.filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
    setNotice('列设置已更新')
  }

  /* ------------------------------ 新建 / 编辑弹窗 ----------------------------- */

  const resetFormValue = (): AccountForm => ({
    company: tenantName || auth.user?.tenantName || '-',
    login: '',
    longTerm: true,
    name: '',
    phone: '',
    // 默认角色与当前页签一致，新建后可在当前页签直接看到结果
    roleName: roles.find((role) => role.id === roleId)?.name ?? roles[0]?.name ?? '',
    state: '启用',
    stationUuid: '',
    validityEnd: '',
    validityStart: '',
  })

  const openCreate = () => {
    setEditingRow(null)
    setEditingDetail({})
    setDetailLoading(false)
    setFormErrors({})
    setFormError(null)
    setForm(resetFormValue())
    setEditorOpen(true)
  }

  const openEdit = (row: ChargingAccountRow) => {
    setEditingRow(row)
    setEditingDetail((row.echo ?? {}) as ChargingAccountDetail)
    setFormErrors({})
    setFormError(null)
    setForm({
      company: row.company || '-',
      login: row.login,
      longTerm: row.longTerm,
      name: row.name,
      phone: row.phone,
      roleName: row.role,
      state: row.stateValue,
      stationUuid: '',
      ...validityParts(row),
    })
    setEditorOpen(true)
    setDetailLoading(true)
    void (async () => {
      try {
        const detail = await getChargingAccountDetail(row.id)
        if (!detail || typeof detail !== 'object') return
        setEditingDetail(detail)
        const roleIds = Array.isArray(detail.roleIds) ? detail.roleIds.map(String) : []
        const siteUuids = Array.isArray(detail.siteUuids) ? detail.siteUuids.map(String) : []
        setForm((prev) => ({
          ...prev,
          roleName:
            row.role ||
            roles.find((role) => roleIds.includes(role.id))?.name ||
            prev.roleName,
          stationUuid: siteUuids[0] ?? prev.stationUuid,
        }))
      } catch {
        // 详情失败时退回列表行，不阻断编辑（是否可保存最终由后端判定）
      } finally {
        setDetailLoading(false)
      }
    })()
  }

  const submitEditor = async () => {
    const nameText = form.name.trim()
    const loginText = form.login.trim()
    const phoneText = form.phone.trim()

    const nextErrors: FormErrors = {}
    if (!nameText) nextErrors.name = '请输入用户名称'
    if (!loginText) nextErrors.login = '请输入登陆账号'
    if (!/^1[3-9]\d{9}$/.test(phoneText)) nextErrors.phone = '请输入正确的手机号码'
    if (!form.roleName) nextErrors.roleName = '请选择所属角色'
    if (!form.longTerm && !(form.validityStart && form.validityEnd)) {
      nextErrors.validity = '请选择账号有效期'
    }
    setFormErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const editing = editingRow
    const detail = editingDetail ?? {}
    setFormError(null)

    if (!editing) {
      try {
        const available = await checkChargingLoginAvailable(loginText)
        if (!available) {
          setFormError(`登陆账号「${loginText}」已存在，请更换`)
          return
        }
      } catch {
        // 重复校验失败不阻断提交，是否重复最终由后端判定
      }
    }

    // 页面只支持单角色/单主电站：仅在用户改动时收敛，避免覆盖账号已有的其他角色/电站
    const nextRoleId = roles.find((role) => role.name === form.roleName)?.id ?? ''
    const currentRoleIds = Array.isArray(detail.roleIds) ? detail.roleIds.map(String) : []
    const roleIds = currentRoleIds.includes(nextRoleId)
      ? currentRoleIds
      : nextRoleId
        ? [nextRoleId]
        : []

    const station = form.stationUuid
    const currentSiteUuids = Array.isArray(detail.siteUuids)
      ? detail.siteUuids.map(String)
      : []
    const siteUuids = currentSiteUuids.includes(station)
      ? currentSiteUuids
      : station
        ? [station]
        : []

    const validityDate =
      !form.longTerm && form.validityEnd ? form.validityEnd : ''

    const input: ChargingAccountSaveInput = {
      areaList: Array.isArray(detail.areaList) ? (detail.areaList as string[]) : [],
      echo: detail,
      id: editing?.id,
      login: loginText,
      longTerm: form.longTerm,
      name: nameText,
      phone: phoneText,
      roleIds,
      siteUuidBlocklist: Array.isArray(detail.siteUuidBlocklist)
        ? detail.siteUuidBlocklist.map(String)
        : [],
      siteUuids,
      state: form.state,
      validityDate,
    }

    setSaving(true)
    try {
      if (editing) {
        await updateChargingAccount(input)
        setNotice('账号已保存')
      } else {
        await createChargingAccount(input)
        setNotice(`账号「${input.name}」已创建，所属角色：${form.roleName}`)
      }
      setEditorOpen(false)

      const createdRoleId = roles.find((role) => role.name === form.roleName)?.id
      if (!editing && createdRoleId && createdRoleId !== roleId) {
        // 切到新账号所属角色页签
        setRoleId(createdRoleId)
        setPage(1)
        await load({
          name,
          page: 1,
          pageSize,
          phone,
          roleId: createdRoleId,
          siteUuid,
          status: stateFilter,
        })
        return
      }
      await load({
        name,
        page: editing ? page : 1,
        pageSize,
        phone,
        roleId,
        siteUuid,
        status: stateFilter,
      })
    } catch (err) {
      setFormError(errorMessage(err, editing ? '保存失败' : '创建失败'))
    } finally {
      setSaving(false)
    }
  }

  /* -------------------------------- 重置密码 -------------------------------- */

  const openResetPassword = (row: ChargingAccountRow) => {
    setResetTarget(row)
    setResetError(null)
    setResetNotice(null)
    setResetOpen(true)
  }

  const confirmResetPassword = async () => {
    const target = resetTarget
    if (!target) return

    setResetting(true)
    setResetError(null)
    try {
      const password = await resetChargingAccountPassword(target.id)
      setNewPassword(password || '-')
      setResetNotice(
        password ? null : '密码已重置，但接口未返回新密码，请向用户提供初始密码'
      )
      setResetOpen(false)
      setResetResultOpen(true)
    } catch (err) {
      setResetError(errorMessage(err, '重置失败'))
    } finally {
      setResetting(false)
    }
  }

  const copyPassword = async () => {
    if (Platform.OS !== 'web') {
      setResetNotice('当前环境不支持自动复制，请手动选择密码复制')
      return
    }
    try {
      await navigator.clipboard.writeText(newPassword)
      setResetNotice('新密码已复制')
    } catch {
      setResetNotice('当前环境不支持自动复制，请手动选择密码复制')
    }
  }

  /* -------------------------------- 行操作/删除 ------------------------------- */

  const handleDelete = async () => {
    const target = deleteTarget
    setDeleteTarget(null)
    if (!target) return

    try {
      await deleteChargingAccountById(target.id)
      setNotice(`已删除账号「${target.name || target.login}」`)
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load({
        name,
        page: nextPage,
        pageSize,
        phone,
        roleId,
        siteUuid,
        status: stateFilter,
      })
    } catch (err) {
      setError(errorMessage(err, '删除失败'))
    }
  }

  const tabs = roles.map((role) => ({ label: role.name, value: role.id }))

  const allColumns: DataTableColumn<ChargingAccountRow>[] = [
    {
      key: 'company',
      title: '能源公司',
      width: 220,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {dash(row.company)}
        </Text>
      ),
    },
    {
      key: 'name',
      title: '用户名称',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {dash(row.name)}
        </Text>
      ),
    },
    {
      key: 'login',
      title: '登陆账号',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {dash(row.login)}
        </Text>
      ),
    },
    {
      key: 'phone',
      title: '手机号码',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {dash(row.phone)}
        </Text>
      ),
    },
    {
      key: 'role',
      title: '所属角色',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {dash(row.role)}
        </Text>
      ),
    },
    {
      key: 'state',
      title: '状态',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {dash(row.state)}
        </Text>
      ),
    },
    {
      key: 'validity',
      title: '账号有效期',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {dash(row.validity)}
        </Text>
      ),
    },
    {
      key: '__operation',
      title: '操作',
      width: 192,
      fixed: 'right',
      render: (row) => (
        <XStack gap={12} items="center" flexWrap="wrap" justify="flex-end">
          <AppButton size="xs" variant="link" onPress={() => openEdit(row)}>
            编辑
          </AppButton>
          <AppButton size="xs" variant="link" onPress={() => openResetPassword(row)}>
            重置密码
          </AppButton>
          <AppButton size="xs" variant="link" danger onPress={() => setDeleteTarget(row)}>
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
      title="账号管理"
      extra={
        <AppButton variant="primary" onPress={openCreate}>
          新建账号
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
        <FilterGrid>
          <FilterRow label="用户名称">
            <AppInput
              value={name}
              onChangeText={setName}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="手机号码">
            <AppInput
              value={phone}
              onChangeText={setPhone}
              placeholder="请输入"
              allowClear
              keyboardType="phone-pad"
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="状态">
            <AppSelect
              options={STATE_FILTER_OPTIONS}
              value={stateFilter}
              onChange={setStateFilter}
              placeholder="请选择"
              allowClear
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppSelect
              options={siteOptions}
              value={siteUuid}
              onChange={setSiteUuid}
              placeholder="请选择"
              allowClear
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
            showExport={false}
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
          <XStack width="100%" mb={12}>
            <Alert variant="error" title="操作失败" message={error} />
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
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={(next) => handlePageChange(next, pageSize)}
          onPageSizeChange={(size) => handlePageChange(1, size)}
        />
      </TableCard>

      {/* 新建 / 编辑账号（参考页 Modal：确定 / 取消，宽度 min(600px, 94vw)） */}
      <AppModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingRow ? '编辑账号' : '新建账号'}
        width={600}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setEditorOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" loading={saving} onPress={() => void submitEditor()}>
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

          <FormItem label="能源公司" horizontal labelWidth={EDITOR_LABEL_WIDTH}>
            <AppInput value={form.company} disabled />
          </FormItem>

          <FormItem
            label="用户名称"
            required
            error={formErrors.name}
            horizontal
            labelWidth={EDITOR_LABEL_WIDTH}
          >
            <AppInput
              value={form.name}
              onChangeText={(value) => setForm((prev) => ({ ...prev, name: value }))}
              placeholder="请输入用户名称"
              maxLength={NAME_MAX}
              allowClear
            />
          </FormItem>

          <FormItem
            label="登陆账号"
            required
            error={formErrors.login}
            horizontal
            labelWidth={EDITOR_LABEL_WIDTH}
          >
            <AppInput
              value={form.login}
              onChangeText={(value) => setForm((prev) => ({ ...prev, login: value }))}
              placeholder="请输入登陆账号"
              maxLength={LOGIN_MAX}
              allowClear
            />
          </FormItem>

          <FormItem
            label="手机号码"
            required
            error={formErrors.phone}
            horizontal
            labelWidth={EDITOR_LABEL_WIDTH}
          >
            <AppInput
              value={form.phone}
              onChangeText={(value) =>
                setForm((prev) => ({
                  ...prev,
                  phone: value.replace(/\D/g, '').slice(0, PHONE_MAX),
                }))
              }
              placeholder="请输入手机号码"
              keyboardType="phone-pad"
              maxLength={PHONE_MAX}
            />
          </FormItem>

          <FormItem
            label="所属角色"
            required
            error={formErrors.roleName}
            horizontal
            labelWidth={EDITOR_LABEL_WIDTH}
          >
            <AppSelect
              options={roleOptions}
              value={form.roleName}
              onChange={(value) => setForm((prev) => ({ ...prev, roleName: value }))}
              placeholder="请选择所属角色"
              disabled={detailLoading}
            />
          </FormItem>

          <FormItem label="状态" horizontal labelWidth={EDITOR_LABEL_WIDTH}>
            <RadioGroupField
              value={form.state}
              onChange={(value) =>
                setForm((prev) => ({ ...prev, state: value === '停用' ? '停用' : '启用' }))
              }
              orientation="horizontal"
              options={STATE_RADIO_OPTIONS}
            />
          </FormItem>

          <FormItem
            label="账号有效期"
            required
            error={formErrors.validity}
            horizontal
            labelWidth={EDITOR_LABEL_WIDTH}
          >
            <YStack gap={10} width="100%">
              <RadioGroupField
                value={form.longTerm ? 'longTerm' : 'custom'}
                onChange={(value) =>
                  setForm((prev) => ({ ...prev, longTerm: value === 'longTerm' }))
                }
                orientation="horizontal"
                options={VALIDITY_RADIO_OPTIONS}
              />
              {!form.longTerm ? (
                <XStack gap={8} width="100%">
                  <YStack flex={1} minW={0}>
                    <DateField
                      value={form.validityStart}
                      onChange={(value) =>
                        setForm((prev) => ({ ...prev, validityStart: value }))
                      }
                      mode="date"
                      placeholder="开始日期"
                    />
                  </YStack>
                  <YStack flex={1} minW={0}>
                    <DateField
                      value={form.validityEnd}
                      onChange={(value) =>
                        setForm((prev) => ({ ...prev, validityEnd: value }))
                      }
                      mode="date"
                      placeholder="结束日期"
                    />
                  </YStack>
                </XStack>
              ) : null}
            </YStack>
          </FormItem>

          <FormItem label="所属电站" horizontal labelWidth={EDITOR_LABEL_WIDTH}>
            <AppSelect
              options={siteOptions}
              value={form.stationUuid}
              onChange={(value) => setForm((prev) => ({ ...prev, stationUuid: value }))}
              placeholder="请选择所属电站"
              allowClear
              disabled={detailLoading}
            />
          </FormItem>
        </YStack>
      </AppModal>

      {/* 重置密码确认 */}
      <AppModal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="重置密码"
        width={480}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setResetOpen(false)}>
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={resetting}
              onPress={() => void confirmResetPassword()}
            >
              确认重置
            </AppButton>
          </XStack>
        }
      >
        <Text fontSize={14} color="$gray10">
          重置后系统会生成新的初始密码，原密码立即失效。
        </Text>
        <YStack gap={8} width="100%" p={12} rounded={8} bg="$gray2">
          <SummaryRow label="用户名称" value={dash(resetTarget?.name)} />
          <SummaryRow label="登陆账号" value={dash(resetTarget?.login)} />
          <SummaryRow label="手机号码" value={dash(resetTarget?.phone)} />
        </YStack>
        {resetError ? (
          <Text fontSize={12} lineHeight={18} color="$red10">
            {resetError}
          </Text>
        ) : null}
      </AppModal>

      {/* 重置密码成功（参考页 Result：新密码 + 复制密码 / 知道了） */}
      <AppModal
        open={resetResultOpen}
        onClose={() => setResetResultOpen(false)}
        title="重置密码成功"
        width={480}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => void copyPassword()}>
              复制密码
            </AppButton>
            <AppButton variant="primary" onPress={() => setResetResultOpen(false)}>
              知道了
            </AppButton>
          </XStack>
        }
      >
        <Text fontSize={13} lineHeight={20} color="$gray10">
          请将新密码通过电话或短信告知用户，并提醒其登录后立即修改。
        </Text>
        <YStack items="center" gap={4} width="100%" p={12} rounded={8} bg="$gray2">
          <Text fontSize={12} color="$gray10">
            新密码
          </Text>
          <Text
            fontSize={20}
            fontWeight="600"
            letterSpacing={2}
            color={brandColor as never}
            numberOfLines={1}
          >
            {newPassword}
          </Text>
        </YStack>
        <Text fontSize={13} color="$gray10">
          账号：{dash(resetTarget?.login)}（{dash(resetTarget?.name)}）
        </Text>
        {resetNotice ? (
          <Text fontSize={12} lineHeight={18} color="$red10">
            {resetNotice}
          </Text>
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
              onPress={() => setDraftKeys([...DEFAULT_VISIBLE_KEYS])}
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
        <Text fontSize={14} color="$gray10">
          勾选需要在表格中展示的列，「操作」列为固定列。
        </Text>
        <YStack gap={12} width="100%">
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

      {/* 删除确认（参考页 Modal.confirm：删除确认 / 删除 / 取消 / danger） */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除确认"
        message={`确定删除账号「${
          deleteTarget?.name || deleteTarget?.login || ''
        }」吗？删除后该账号将无法登录。`}
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </PageShell>
  )
}

export default function ChargingAccountPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 账号管理">
      <AccountListView />
    </PlatformGate>
  )
}
