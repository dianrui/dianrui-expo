import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { toast, useNotice } from '@/context/ToastContext'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppModal } from '@/components/kit/Modal'
import {
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
  TableCard,
} from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { getAlarmStatPage, type AlarmStatRow } from '@/lib/api/statistic'

/**
 * 告警统计 —— 对照 aofeine-yz `views/oam/statistical/alarm/index.vue`：
 * Page(告警统计)
 * ├─ 筛选卡：电站（Input）→ 重置 · 查询
 * └─ 表格卡：工具栏（custom 列设置 / refresh）→ 12 列
 *    （电站 · 时间 · 交流故障 · 优化器故障 · 储能故障 · 故障预警 · 环境异常 ·
 *      电器故障 · 直流故障 · 逆变器故障 · 设备离线 · 告警合计）→ 分页 10/20/50/100
 * 参考页没有指标卡 / 图表 / 日期区间，因此这里也不加。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

type ColumnKey =
  | 'acfault'
  | 'alarmsum'
  | 'dcfault'
  | 'electricalFault'
  | 'environmentalAbnormal'
  | 'esfault'
  | 'faultWarning'
  | 'inverterFault'
  | 'offline'
  | 'optimizerFault'
  | 'powerstationname'
  | 'timerange'

type ColumnDef = {
  align?: 'left' | 'right'
  bold?: boolean
  key: ColumnKey
  render: (row: AlarmStatRow) => ReactNode
  title: string
  width: number
}

/** 已生效的筛选条件：翻页沿用，避免读取输入框里尚未提交的值 */
type Filters = {
  powerstationname?: string
}

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  return String(value)
}

/** 告警条数是整数，0 是有效值（不能被当成空） */
function formatCount(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return parsed.toLocaleString('zh-CN')
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) return error.message.trim()
  return '加载失败，请稍后重试'
}

const COLUMN_DEFS: ColumnDef[] = [
  {
    key: 'powerstationname',
    title: '电站',
    width: 170,
    render: (row) => (
      <Text fontSize={14} color="$color" numberOfLines={2}>
        {display(row.powerstationname)}
      </Text>
    ),
  },
  {
    key: 'timerange',
    title: '时间',
    width: 120,
    render: (row) => (
      <Text fontSize={14} color="$gray11" numberOfLines={1}>
        {display(row.timerange)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'acfault',
    title: '交流故障',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.acfault)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'optimizerFault',
    title: '优化器故障',
    width: 110,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.optimizerFault)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'esfault',
    title: '储能故障',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.esfault)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'faultWarning',
    title: '故障预警',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.faultWarning)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'environmentalAbnormal',
    title: '环境异常',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.environmentalAbnormal)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'electricalFault',
    title: '电器故障',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.electricalFault)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'dcfault',
    title: '直流故障',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.dcfault)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'inverterFault',
    title: '逆变器故障',
    width: 110,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.inverterFault)}
      </Text>
    ),
  },
  {
    align: 'right',
    key: 'offline',
    title: '设备离线',
    width: 90,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatCount(row.offline)}
      </Text>
    ),
  },
  {
    align: 'right',
    bold: true,
    key: 'alarmsum',
    title: '告警合计',
    width: 100,
    render: (row) => (
      <Text fontSize={14} fontWeight="600" color="$color">
        {formatCount(row.alarmsum)}
      </Text>
    ),
  },
]

const ALL_KEYS = COLUMN_DEFS.map((column) => column.key)

export default function AlarmStatisticsPage() {
  const [powerstationname, setPowerstationname] = useState('')

  const [applied, setApplied] = useState<Filters>({})
  const [rows, setRows] = useState<AlarmStatRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [, setNotice] = useNotice('warning')

  // 列设置（参考页 toolbarConfig.custom）
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<ColumnKey[]>(ALL_KEYS)
  const [visibleKeys, setVisibleKeys] = useState<ColumnKey[]>(ALL_KEYS)

  const requestRef = useRef(0)

  const load = useCallback(async (nextPage: number, size: number, filters: Filters, options?: { append?: boolean }) => {
    const id = requestRef.current + 1
    requestRef.current = id
    setLoading(true)
    setError(null)
    try {
      const body = await getAlarmStatPage({
        current: nextPage,
        pageSize: size,
        powerstationname: filters.powerstationname,
      })
      if (requestRef.current !== id) return
      const pagedList = Array.isArray(body.data) ? body.data : []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(Number(body.total ?? 0))
      setPage(nextPage)
      setApplied(filters)
    } catch (err) {
      if (requestRef.current !== id) return
      setRows([])
      setTotal(0)
      setError(errorMessage(err))
    } finally {
      if (requestRef.current === id) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, DEFAULT_PAGE_SIZE, {})
  }, [load])

  const handleQuery = () => {
    setNotice(null)
    void load(1, pageSize, { powerstationname: powerstationname.trim() || undefined })
  }

  const handleReset = () => {
    setPowerstationname('')
    setNotice(null)
    void load(1, pageSize, {})
  }

  const handleRefresh = () => {
    void load(page, pageSize, applied)
  }

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const columns = useMemo<DataTableColumn<AlarmStatRow>[]>(
    () =>
      COLUMN_DEFS.filter((column) => visibleKeys.includes(column.key)).map((column) => ({
        key: column.key,
        title: column.title,
        width: column.width,
        align: column.align,
        render: column.render,
      })),
    [visibleKeys]
  )

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setNotice(null)
    setVisibleKeys(COLUMN_DEFS.map((column) => column.key).filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
  }

  return (
    <PageShell title="告警统计">
      { error ? <ErrorState title="加载失败" message={error} /> : null }
      
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleQuery}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="电站">
            <AppInput
              value={powerstationname}
              onChangeText={setPowerstationname}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size="middle"
            onRefresh={handleRefresh}
            onColumnSetting={() => {
              setDraftKeys([...visibleKeys])
              setColumnOpen(true)
            }}
            showExport={false}
            showDensity={false}
          />
        }
      >
        <DataTable
          columns={columns}
          rows={rows}
          loading={loading}
          size="middle"
          emptyText="暂无数据"
          rowKey={(row, index) =>
            String(row.id ?? `${row.powerstationname ?? ''}-${row.timerange ?? ''}-${index}`)
          }
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, applied, { append: true })}
          onPageChange={(next) => void load(next, pageSize, applied)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, applied)
          }}
        />
      </TableCard>

      {/* 列设置（参考页 vxe toolbar custom） */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={() => setDraftKeys(ALL_KEYS)}>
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
            勾选需要在表格中展示的列。
          </Text>
          {COLUMN_DEFS.map((column) => (
            <Checkbox
              key={column.key}
              label={column.title}
              checked={draftKeys.includes(column.key)}
              onChange={(next) =>
                setDraftKeys((prev) =>
                  next ? [...prev, column.key] : prev.filter((key) => key !== column.key)
                )
              }
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}
