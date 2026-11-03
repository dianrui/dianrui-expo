import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { toast, useNotice } from '@/context/ToastContext'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { DateField } from '@/components/kit/DateField'
import { AppModal } from '@/components/kit/Modal'
import {
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
  TableCard,
} from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Tag } from '@/components/kit/Tag'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { getAreaPage, type AreaRow } from '@/lib/api/area-analysis'

/**
 * 区域分析 —— 对照 aofeine-yz `views/oam/analysis/area/index.vue`：
 * Page(区域分析)
 * ├─ 筛选卡：电站名称 + 月份 → 重置 · 查询
 * └─ 表格卡：工具栏（刷新 / 列设置）→ 10 列表格（是否建议清洗用 Tag）→ 分页
 * 参考页没有指标卡 / 图表 / 月份列，因此这里也不加。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

/** 后端月份参数形如 `2026-10` */
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/** 已生效的筛选条件：翻页时沿用，避免读取输入框里尚未提交的值 */
type Filters = {
  month?: string
  siteName?: string
}

type ColumnKey =
  | 'DoYouRecommendCleaning'
  | 'areaHour'
  | 'exceptionPowerGeneration'
  | 'finalHealth'
  | 'fullLoadHour'
  | 'installcapacity'
  | 'lastCleanDate'
  | 'powerGeneration'
  | 'provincecitydistrict'
  | 'siteName'

type ColumnDef = {
  align?: 'left' | 'center' | 'right'
  key: ColumnKey
  render: (row: AreaRow) => ReactNode
  title: string
  width: number
}

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  return String(value)
}

function formatNumber(value: unknown, digits = 2) {
  if (value === null || value === undefined || value === '') return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return parsed.toLocaleString('zh-CN', { maximumFractionDigits: digits })
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '加载失败，请稍后重试'
}

/** 是否建议清洗：参考页 `是` 用绿色 Tag，其余保持默认灰底 */
function CleaningTag({ value }: { value: unknown }) {
  const text = display(value)
  if (text === '-') return <Text fontSize={14} color="$gray10">-</Text>
  return <Tag variant={text === '是' ? 'success' : 'default'}>{text}</Tag>
}

const COLUMN_DEFS: ColumnDef[] = [
  {
    key: 'siteName',
    title: '电站名称',
    width: 170,
    render: (row) => (
      <Text fontSize={14} color="$color" numberOfLines={2}>
        {display(row.siteName)}
      </Text>
    ),
  },
  {
    key: 'provincecitydistrict',
    title: '所在地区',
    width: 150,
    render: (row) => (
      <Text fontSize={14} color="$gray11" numberOfLines={2}>
        {display(row.provincecitydistrict)}
      </Text>
    ),
  },
  {
    key: 'areaHour',
    title: '地区日均满发小时数 (h)',
    width: 160,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatNumber(row.areaHour)}
      </Text>
    ),
  },
  {
    key: 'installcapacity',
    title: '装机容量 (kWp)',
    width: 130,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatNumber(row.installcapacity)}
      </Text>
    ),
  },
  {
    key: 'powerGeneration',
    title: '发电量 (kWh)',
    width: 130,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatNumber(row.powerGeneration)}
      </Text>
    ),
  },
  {
    key: 'fullLoadHour',
    title: '当月实际满发小时数 (h)',
    width: 160,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$green10">
        {formatNumber(row.fullLoadHour)}
      </Text>
    ),
  },
  {
    key: 'exceptionPowerGeneration',
    title: '补偿电量 (kWh)',
    width: 130,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatNumber(row.exceptionPowerGeneration)}
      </Text>
    ),
  },
  {
    key: 'lastCleanDate',
    title: '上次清洗时间',
    width: 120,
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.lastCleanDate)}
      </Text>
    ),
  },
  {
    key: 'finalHealth',
    title: '电站健康度',
    width: 130,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatNumber(row.finalHealth)}
      </Text>
    ),
  },
  {
    key: 'DoYouRecommendCleaning',
    title: '是否建议清洗',
    width: 120,
    render: (row) => <CleaningTag value={row.DoYouRecommendCleaning} />,
  },
]

const ALL_KEYS = COLUMN_DEFS.map((column) => column.key)

export default function AreaAnalysisPage() {
  const [siteName, setSiteName] = useState('')
  const [month, setMonth] = useState('')

  const [applied, setApplied] = useState<Filters>({})
  const [rows, setRows] = useState<AreaRow[]>([])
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
      const body = await getAreaPage({
        current: nextPage,
        month: filters.month,
        pageSize: size,
        siteName: filters.siteName,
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
    const monthText = month.trim()
    if (monthText && !MONTH_PATTERN.test(monthText)) {
      setNotice('月份格式应为 YYYY-MM，例如 2026-10')
      return
    }
    setNotice(null)
    void load(1, pageSize, {
      month: monthText || undefined,
      siteName: siteName.trim() || undefined,
    })
  }

  const handleReset = () => {
    setMonth('')
    setSiteName('')
    setNotice(null)
    void load(1, pageSize, {})
  }

  const handleRefresh = () => {
    void load(page, pageSize, applied)
  }

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const columns = useMemo<DataTableColumn<AreaRow>[]>(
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
    <PageShell title="区域分析">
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
          <FilterRow label="电站名称">
            <AppInput
              value={siteName}
              onChangeText={setSiteName}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>

          <FilterRow label="月份">
            <DateField
              value={month}
              onChange={setMonth}
              mode="month"
              placeholder="请选择月份"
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
          rowKey={(row, index) => String(row.id ?? `${row.siteName ?? ''}-${index}`)}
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
