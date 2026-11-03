import { useCallback, useEffect, useState } from 'react'
import { Text, XStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal } from '@/components/kit/Modal'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { Checkbox } from '@/components/form/Checkbox'
import { AppButton } from '@/components/ui/Button'
import { getLoginLogPage, type LoginLogRow } from '@/lib/api/system'

/**
 * 登录日志，对齐 `aofeine-yz/src/views/oam/system/log-login/index.vue`：
 * FilterCard（登录账号 / 登录用户名 / 登陆类型）→ TableCard（工具栏 +
 * DataTable + TablePager）。参考页没有新增/编辑/删除，因此不提供操作列。
 */

const LOGIN_TYPE_OPTIONS = [
  { label: '系统', value: 'sys' },
  { label: '微信', value: 'wx' },
  { label: 'APP', value: 'app' },
]

const LOGIN_TYPE_LABELS: Record<string, string> = {
  app: 'APP',
  sys: '系统',
  wx: '微信',
}

const OPTIONAL_COLUMNS = [
  { key: 'fullName', label: '登录用户名' },
  { key: 'loginUsername', label: '登录账号' },
  { key: 'state', label: '登录状态' },
  { key: 'errorMsg', label: '提示信息' },
  { key: 'loginIp', label: '登陆IP' },
  { key: 'loginType', label: '登陆类型' },
  { key: 'loginTime', label: '登陆时间' },
  { key: 'tenantName', label: '所属租户' },
]

type LoginLogQuery = {
  fullName: string
  loginType: string
  loginUsername: string
  page: number
  pageSize: number
}

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error ? error.message : fallback
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function loginTypeText(value?: string) {
  if (!value) return '-'
  return LOGIN_TYPE_LABELS[value] ?? value
}

function stateVariant(state?: string): TagVariant {
  if (state === '0') return 'success'
  if (state === '1') return 'error'
  return 'default'
}

function stateText(state?: string) {
  if (state === '0') return '成功'
  if (state === '1') return '失败'
  return display(state)
}

export default function LoginLogPage() {
  const [rows, setRows] = useState<LoginLogRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [loginUsername, setLoginUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [loginType, setLoginType] = useState('')
  const [applied, setApplied] = useState({
    fullName: '',
    loginType: '',
    loginUsername: '',
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [visibleKeys, setVisibleKeys] = useState<string[]>(
    OPTIONAL_COLUMNS.map((column) => column.key)
  )
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  const load = useCallback(async (query: LoginLogQuery, options?: { append?: boolean }) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getLoginLogPage({
        current: query.page,
        fullName: query.fullName.trim() || undefined,
        loginType: query.loginType || undefined,
        loginUsername: query.loginUsername.trim() || undefined,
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
    void load({ fullName: '', loginType: '', loginUsername: '', page: 1, pageSize: 10 })
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    const next = { fullName, loginType, loginUsername }
    setApplied(next)
    void load({ ...next, page: 1, pageSize })
  }

  const handleReset = () => {
    setLoginUsername('')
    setFullName('')
    setLoginType('')
    setApplied({ fullName: '', loginType: '', loginUsername: '' })
    void load({
      fullName: '',
      loginType: '',
      loginUsername: '',
      page: 1,
      pageSize,
    })
  }

  const reload = (nextPage: number, nextSize = pageSize) =>
    void load({ ...applied, page: nextPage, pageSize: nextSize })

  const handleRefresh = () => {
    void load({ ...applied, page, pageSize })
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

  const allColumns: DataTableColumn<LoginLogRow>[] = [
    {
      key: 'fullName',
      title: '登录用户名',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.fullName)}
        </Text>
      ),
    },
    {
      key: 'loginUsername',
      title: '登录账号',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.loginUsername)}
        </Text>
      ),
    },
    {
      key: 'state',
      title: '登录状态',
      width: 100,
      render: (row) => (
        <Tag variant={stateVariant(row.state)} size="sm">
          {stateText(row.state)}
        </Tag>
      ),
    },
    {
      key: 'errorMsg',
      title: '提示信息',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={2}>
          {display(row.errorMsg)}
        </Text>
      ),
    },
    {
      key: 'loginIp',
      title: '登陆IP',
      width: 130,
      render: (row) => (
        <Text fontSize={14} color="$gray11">
          {display(row.loginIp)}
        </Text>
      ),
    },
    {
      key: 'loginType',
      title: '登陆类型',
      width: 110,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {loginTypeText(row.loginType)}
        </Text>
      ),
    },
    {
      key: 'loginTime',
      title: '登陆时间',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$gray11">
          {display(row.loginTime)}
        </Text>
      ),
    },
    {
      key: 'tenantName',
      title: '所属租户',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={2}>
          {display(row.tenantName)}
        </Text>
      ),
    },
  ]

  const columns = allColumns.filter((column) => visibleKeys.includes(column.key))

  return (
    <PageShell title="登录日志">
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
          <FilterRow label="登录账号">
            <AppInput
              value={loginUsername}
              onChangeText={setLoginUsername}
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="登录用户名">
            <AppInput
              value={fullName}
              onChangeText={setFullName}
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="登陆类型">
            <AppSelect
              options={LOGIN_TYPE_OPTIONS}
              value={loginType}
              onChange={setLoginType}
              placeholder="请选择"
              allowClear
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            showExport={false}
            showDensity={false}
            onRefresh={handleRefresh}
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
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row, index) =>
            `${row.loginUsername ?? ''}-${row.loginTime ?? ''}-${index}`
          }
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
          onLoadMore={() => void load({ ...applied, page: page + 1, pageSize }, { append: true })}
          onPageChange={(next) => reload(next)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            reload(1, size)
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
        <Text fontSize={14} color="$gray10">
          勾选需要在表格中展示的列。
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
    </PageShell>
  )
}
