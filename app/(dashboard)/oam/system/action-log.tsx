import { useCallback, useEffect, useState } from 'react'
import { Text, XStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppModal } from '@/components/kit/Modal'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { AppButton } from '@/components/ui/Button'
import { getActionLogPage, type ActionLogRow } from '@/lib/api/system'

/**
 * 操作日志，对齐 `aofeine-yz/src/views/oam/system/log-action/index.vue`：
 *
 * Page(操作日志) → FilterCard（操作模块 / 操作人 / 状态 + 重置/查询）
 * → TableCard（工具栏：刷新 / 列设置 + DataTable + TablePager）。
 *
 * 列顺序、列宽取自参考页 vxe-grid 的 columns：操作模块 / 状态 / 提示信息 /
 * 请求方法 / 请求参数 / 请求时间 / 操作人 / IP地址；状态列用 Tag（0 成功绿、
 * 1 失败红），与参考页 statusColor 一致。参考页没有行操作与详情弹窗，
 * 因此不提供操作列。
 */

const STATUS_OPTIONS = [
  { label: '成功', value: '0' },
  { label: '失败', value: '1' },
]

const STATUS_LABELS: Record<string, string> = {
  '0': '成功',
  '1': '失败',
}

const OPTIONAL_COLUMNS = [
  { key: 'title', label: '操作模块' },
  { key: 'status', label: '状态' },
  { key: 'errorMsg', label: '提示信息' },
  { key: 'method', label: '请求方法' },
  { key: 'operParam', label: '请求参数' },
  { key: 'operTime', label: '请求时间' },
  { key: 'operName', label: '操作人' },
  { key: 'operIp', label: 'IP地址' },
]

const DEFAULT_VISIBLE_KEYS = OPTIONAL_COLUMNS.map((column) => column.key)

/** 参考页 pagerConfig: { pageSize: 10, pageSizes: [10, 20, 50, 100] } */
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

type ActionLogQuery = {
  operName: string
  page: number
  pageSize: number
  status: string
  title: string
}

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error ? error.message : fallback
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function statusText(status: number | string) {
  return STATUS_LABELS[String(status)] ?? display(status)
}

function statusVariant(status: number | string): TagVariant {
  if (String(status) === '0') return 'success'
  if (String(status) === '1') return 'error'
  return 'default'
}

export default function ActionLogPage() {
  const [rows, setRows] = useState<ActionLogRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // 筛选条件：操作模块 / 操作人 / 状态（顺序同参考页 formOptions.schema）
  const [title, setTitle] = useState('')
  const [operName, setOperName] = useState('')
  const [status, setStatus] = useState('')
  const [applied, setApplied] = useState({ operName: '', status: '', title: '' })

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const [visibleKeys, setVisibleKeys] = useState<string[]>(DEFAULT_VISIBLE_KEYS)
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  const load = useCallback(async (query: ActionLogQuery, options?: { append?: boolean }) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getActionLogPage({
        current: query.page,
        operName: query.operName.trim() || undefined,
        pageSize: query.pageSize,
        status: query.status || undefined,
        title: query.title.trim() || undefined,
      })
      const pagedList = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(body.total ?? 0)
      setPage(query.page)
      return true
    } catch (err) {
      setError(errorMessage(err, '加载失败'))
      return false
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load({ operName: '', page: 1, pageSize: 10, status: '', title: '' })
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    const next = { operName, status, title }
    setApplied(next)
    setNotice(null)
    void load({ ...next, page: 1, pageSize })
  }

  const handleReset = () => {
    setTitle('')
    setOperName('')
    setStatus('')
    setApplied({ operName: '', status: '', title: '' })
    setNotice(null)
    void load({ operName: '', page: 1, pageSize, status: '', title: '' })
  }

  const reload = (nextPage: number, nextSize = pageSize) =>
    void load({ ...applied, page: nextPage, pageSize: nextSize })

  const handleRefresh = async () => {
    const ok = await load({ ...applied, page, pageSize })
    setNotice(ok ? '刷新成功' : null)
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
    setVisibleKeys(DEFAULT_VISIBLE_KEYS.filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
    setNotice('列设置已更新')
  }

  const allColumns: DataTableColumn<ActionLogRow>[] = [
    {
      key: 'title',
      title: '操作模块',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.title)}
        </Text>
      ),
    },
    {
      key: 'status',
      title: '状态',
      width: 100,
      render: (row) => (
        <Tag variant={statusVariant(row.status)} size="sm">
          {statusText(row.status)}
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
      key: 'method',
      title: '请求方法',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={2}>
          {display(row.method)}
        </Text>
      ),
    },
    {
      key: 'operParam',
      title: '请求参数',
      width: 220,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={2}>
          {display(row.operParam)}
        </Text>
      ),
    },
    {
      key: 'operTime',
      title: '请求时间',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$gray11">
          {display(row.operTime)}
        </Text>
      ),
    },
    {
      key: 'operName',
      title: '操作人',
      width: 110,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.operName)}
        </Text>
      ),
    },
    {
      key: 'operIp',
      title: 'IP地址',
      width: 130,
      render: (row) => (
        <Text fontSize={14} color="$gray11">
          {display(row.operIp)}
        </Text>
      ),
    },
  ]

  const columns = allColumns.filter((column) => visibleKeys.includes(column.key))

  return (
    <PageShell title="操作日志">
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
          <FilterRow label="操作模块">
            <AppInput
              value={title}
              onChangeText={setTitle}
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="操作人">
            <AppInput
              value={operName}
              onChangeText={setOperName}
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="状态">
            <AppSelect
              options={STATUS_OPTIONS}
              value={status}
              onChange={setStatus}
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
          rowKey={(row, index) => `${row.operTime ?? ''}-${row.operName ?? ''}-${index}`}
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
          onLoadMore={() => void load({ ...applied, page: page + 1, pageSize }, { append: true })}
          onPageChange={(next) => reload(next)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            reload(1, size)
          }}
        />
      </TableCard>

      {/* 列设置（参考页 toolbarConfig.custom） */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={() => setDraftKeys([...DEFAULT_VISIBLE_KEYS])}>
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
