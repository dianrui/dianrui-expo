import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform } from 'react-native'
import { Text, XStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { Checkbox } from '@/components/form/Checkbox'
import { AppModal } from '@/components/kit/Modal'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Tag } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { getLoginLogPage, type LoginLogRow } from '@/lib/api/system'

/**
 * 营账 · 登录日志 —— 对照 `aofeine-yz/src/views/power-station/table-page.vue`
 * 中 route.name = `SystemLogLogin` 的服务端分页分支 + `config/table-pages.ts`
 * 的 `SystemLogLogin` 配置：
 *
 * Page(登录日志) → FilterCard（登录账号 / 登陆IP + 重置/查询）
 * → TableCard（工具栏：导出 / 刷新 / 切换密度 / 列设置，无批量操作）
 * → DataTable（登录用户名、登录账号、登录状态、提示信息、登陆IP、登陆类型、
 *   登陆时间、所属租户）→ TablePager（第 x-y 条/总共 n 条，10/20/50）。
 *
 * 参考页该页没有新建 / 行操作 / 批量操作，本页同样不提供。
 *
 * 接口差距：`@/lib/api/system` 的 `getLoginLogPage` 只开放
 * fullName / loginUsername / loginType，营账参考页的「登陆IP」查询参数
 * （loginIp）没有暴露；这里保留该筛选项（与参考页一致），条件生效时在页面
 * 内提示该条件被忽略，不伪造数据。
 */

const LOGIN_TYPE_LABELS: Record<string, string> = {
  app: 'APP',
  sys: '系统',
  wx: '微信',
}

/** 参考页 `loginLogColumns` 的列顺序 / 标题 / 宽度 */
const BASE_COLUMNS: Array<{ key: string; label: string; width: number }> = [
  { key: 'fullName', label: '登录用户名', width: 110 },
  { key: 'loginUsername', label: '登录账号', width: 130 },
  { key: 'state', label: '登录状态', width: 100 },
  { key: 'errorMsg', label: '提示信息', width: 180 },
  { key: 'loginIp', label: '登陆IP', width: 130 },
  { key: 'loginType', label: '登陆类型', width: 120 },
  { key: 'loginTime', label: '登陆时间', width: 170 },
  { key: 'tenantName', label: '所属租户', width: 220 },
]

const DEFAULT_VISIBLE_KEYS = BASE_COLUMNS.map((column) => column.key)

type Query = {
  loginUsername: string
  page: number
  pageSize: number
}

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error && error.message ? error.message : fallback
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined) return fallback
  const text = String(value).trim()
  return text === '' ? fallback : text
}

function loginTypeText(value?: null | string) {
  const text = display(value, '')
  if (!text) return '-'
  return LOGIN_TYPE_LABELS[text] ?? text
}

/**
 * 营账源站用 `errorMsg` 判定登录状态（为空或 `ok` 视为成功），OAM 版本用
 * `state`（0 成功 / 1 失败）。两者都兼容，`errorMsg` 优先。
 */
function isSuccess(row: LoginLogRow) {
  const message = display(row.errorMsg, '')
  if (message) return message.toLowerCase() === 'ok' || message === '登录成功'
  return String(row.state ?? '0') !== '1'
}

function stateText(row: LoginLogRow) {
  return isSuccess(row) ? '成功' : '失败'
}

function messageText(row: LoginLogRow) {
  return isSuccess(row) ? '登录成功' : display(row.errorMsg)
}

function timestamp() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

function LoginLogView() {
  const [rows, setRows] = useState<LoginLogRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')
  const [loginUsername, setLoginUsername] = useState('')
  const [loginIp, setLoginIp] = useState('')
  const [applied, setApplied] = useState({ loginIp: '', loginUsername: '' })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | { message: string; title: string }>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const [visibleKeys, setVisibleKeys] = useState<string[]>([...DEFAULT_VISIBLE_KEYS])
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  const load = useCallback(async (query: Query, options?: { append?: boolean }) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getLoginLogPage({
        current: query.page,
        loginUsername: query.loginUsername.trim() || undefined,
        pageSize: query.pageSize,
      })
      const pagedList = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(body.total ?? 0)
      setPage(query.page)
    } catch (err) {
      setError({ title: '加载失败', message: errorMessage(err) })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load({ loginUsername: '', page: 1, pageSize: 10 })
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  /** 参考页 ip 筛选走 loginIp，当前 lib 未开放该参数：如实提示被忽略 */
  const ipHintFor = (ip: string) =>
    ip.trim()
      ? '登录日志接口暂不支持按「登陆IP」筛选，该条件已忽略，其余条件正常生效'
      : null

  const handleSearch = () => {
    const next = { loginIp: loginIp.trim(), loginUsername }
    setApplied(next)
    setNotice(ipHintFor(next.loginIp))
    void load({ loginUsername: next.loginUsername, page: 1, pageSize })
  }

  const handleReset = () => {
    setLoginUsername('')
    setLoginIp('')
    setApplied({ loginIp: '', loginUsername: '' })
    setNotice(null)
    void load({ loginUsername: '', page: 1, pageSize })
  }

  const reload = (nextPage: number, nextSize = pageSize) =>
    void load({ loginUsername: applied.loginUsername, page: nextPage, pageSize: nextSize })

  const handleRefresh = () => {
    void load({ loginUsername: applied.loginUsername, page, pageSize })
    setNotice(ipHintFor(applied.loginIp) ?? '刷新成功')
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
    const visibleColumns = BASE_COLUMNS.filter((column) =>
      visibleKeys.includes(column.key)
    )
    const body = rows.map((row) =>
      visibleColumns.map((column) => {
        if (column.key === 'state') return stateText(row)
        if (column.key === 'errorMsg') return messageText(row)
        if (column.key === 'loginType') return loginTypeText(row.loginType)
        return display(row[column.key as keyof LoginLogRow])
      })
    )
    const csv = [visibleColumns.map((column) => column.label), ...body]
      .map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `登录日志-${timestamp()}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${rows.length} 条登录日志`)
  }

  const columns = useMemo<DataTableColumn<LoginLogRow>[]>(() => {
    const all: DataTableColumn<LoginLogRow>[] = [
      {
        key: 'fullName',
        title: '登录用户名',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.fullName)}
          </Text>
        ),
      },
      {
        key: 'loginUsername',
        title: '登录账号',
        width: 130,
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
          <Tag variant={isSuccess(row) ? 'success' : 'error'} size="sm">
            {stateText(row)}
          </Tag>
        ),
      },
      {
        key: 'errorMsg',
        title: '提示信息',
        width: 180,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {messageText(row)}
          </Text>
        ),
      },
      {
        key: 'loginIp',
        title: '登陆IP',
        width: 130,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {display(row.loginIp)}
          </Text>
        ),
      },
      {
        key: 'loginType',
        title: '登陆类型',
        width: 120,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {loginTypeText(row.loginType)}
          </Text>
        ),
      },
      {
        key: 'loginTime',
        title: '登陆时间',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {display(row.loginTime)}
          </Text>
        ),
      },
      {
        key: 'tenantName',
        title: '所属租户',
        width: 220,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {display(row.tenantName)}
          </Text>
        ),
      },
    ]
    return all.filter((column) => visibleKeys.includes(column.key))
  }, [visibleKeys])

  return (
    <PageShell title="登录日志">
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
          <FilterRow label="登录账号">
            <AppInput
              value={loginUsername}
              onChangeText={setLoginUsername}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="登陆IP">
            <AppInput
              value={loginIp}
              onChangeText={setLoginIp}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
        </FilterGrid>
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
          rowKey={(row, index) =>
            `${row.loginUsername ?? ''}-${row.loginTime ?? ''}-${row.loginIp ?? ''}-${index}`
          }
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          loadedCount={rows.length}
          onLoadMore={() => void load({ ...applied, page: page + 1, pageSize }, { append: true })}
          onPageChange={(next) => reload(next)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            reload(1, size)
          }}
        />
      </TableCard>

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
        <Text fontSize={14} color="$gray10" mb={4}>
          勾选需要在表格中展示的列。
        </Text>
        {BASE_COLUMNS.map((item) => (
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

export default function ChargingLoginLogPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 登录日志">
      <LoginLogView />
    </PlatformGate>
  )
}
