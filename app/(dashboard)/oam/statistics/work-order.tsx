import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { toast, useNotice } from '@/context/ToastContext'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect } from '@/components/form/Select'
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
import { getStationPage } from '@/lib/api/station'
import { getWorkOrderStatPage, type WorkOrderStatRow } from '@/lib/api/statistic'

/**
 * 工单统计 —— 对照 aofeine-yz `views/oam/statistical/work-order/index.vue`：
 * Page(工单统计)
 * ├─ 筛选卡：电站（多选）+ 单位（月 / 年）+ 日期（区间）→ 重置 · 查询
 * └─ 表格卡：工具栏（custom 列设置 / refresh）→ 表格
 *    （电站 · 时间 · 巡检单 / 告警消缺单 / 临时消缺单 三组各 6 列 · 合计）→ 分页 10/20/50/100
 *
 * 数据诚实性：参考页把后端返回的同一组计数按 0.6 / 0.3 的比例「估算」成告警消缺单 /
 * 临时消缺单两组的演示数据。本项目不造假，这两组只展示后端真的返回的
 * `alarm_*` / `temp_*` 字段，缺失时显示「-」。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]
const STATION_PAGE_SIZE = 500

const UNITS = [
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
] as const

type Unit = (typeof UNITS)[number]['value']

type GroupKey = 'alarm' | 'inspection' | 'temp'

type StateKey = 'complete' | 'overdue' | 'pending' | 'processing' | 'total' | 'unstarted'

/** 参考页 `buildGroup` 的 6 个状态列，顺序一致 */
const STATES: Array<{ key: StateKey; label: string }> = [
  { key: 'unstarted', label: '未开始' },
  { key: 'processing', label: '处理中' },
  { key: 'pending', label: '待验收' },
  { key: 'complete', label: '已完成' },
  { key: 'overdue', label: '已逾期' },
  { key: 'total', label: '合计' },
]

/** 参考页 `buildGroup` 的 3 个分组，顺序一致 */
const GROUPS: Array<{ key: GroupKey; title: string }> = [
  { key: 'inspection', title: '巡检单' },
  { key: 'alarm', title: '告警消缺单' },
  { key: 'temp', title: '临时消缺单' },
]

type ColumnDef = {
  align?: 'left' | 'right'
  bold?: boolean
  key: string
  render: (row: WorkOrderStatRow) => ReactNode
  title: string
  width: number
}

/** 已生效的筛选条件：翻页沿用，避免读取输入框里尚未提交的值 */
type Filters = {
  date?: string
  sitename?: string
  unit?: Unit
}

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  return String(value)
}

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

/**
 * 取某分组某状态的单元格值。
 * 巡检单组对应后端扁平的 `unstarted_ / processing_ / pendingacceptance_ / complete_ /
 * overdue_ / total_`；告警消缺单与临时消缺单组只认 `alarm_*` / `temp_*`（没有就是「-」）。
 */
function groupValue(row: WorkOrderStatRow, group: GroupKey, state: StateKey): unknown {
  if (group === 'inspection') {
    const field = state === 'pending' ? 'pendingacceptance_' : `${state}_`
    return (row as Record<string, unknown>)[field]
  }
  return (row as Record<string, unknown>)[`${group}_${state}`]
}

function buildColumns(): ColumnDef[] {
  const columns: ColumnDef[] = [
    {
      key: 'sitename',
      title: '电站',
      width: 170,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.sitename)}
        </Text>
      ),
    },
    {
      key: 'yearmonth',
      title: '时间',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {display(row.yearmonth)}
        </Text>
      ),
    },
  ]

  for (const group of GROUPS) {
    for (const state of STATES) {
      columns.push({
        align: 'right',
        key: `${group.key}_${state.key}`,
        title: `${group.title}·${state.label}`,
        width: 120,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {formatCount(groupValue(row, group.key, state.key))}
          </Text>
        ),
      })
    }
  }

  columns.push({
    align: 'right',
    bold: true,
    key: 'grand_total',
    title: '合计',
    width: 100,
    render: (row) => (
      <Text fontSize={14} fontWeight="600" color="$color">
        {formatCount(row.grand_total ?? row.total_)}
      </Text>
    ),
  })

  return columns
}

const COLUMN_DEFS = buildColumns()
const ALL_KEYS = COLUMN_DEFS.map((column) => column.key)

type StationOption = {
  id: string
  name: string
}

export default function WorkOrderStatisticsPage() {
  const [sitenames, setSitenames] = useState<string[]>([])
  const [unit, setUnit] = useState<Unit>('month')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const [stationOptions, setStationOptions] = useState<StationOption[]>([])
  const [stationsLoading, setStationsLoading] = useState(true)

  const [applied, setApplied] = useState<Filters>({})
  const [rows, setRows] = useState<WorkOrderStatRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [, setNotice] = useNotice('warning')

  // 列设置（参考页 toolbarConfig.custom）
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>(ALL_KEYS)
  const [visibleKeys, setVisibleKeys] = useState<string[]>(ALL_KEYS)

  const requestRef = useRef(0)

  // 电站选项：参考页 ApiSelect 取的电站列表（label / value 都是 name）
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const body = await getStationPage({ current: 1, pageSize: STATION_PAGE_SIZE })
        if (cancelled) return
        const list = Array.isArray(body.data) ? body.data : []
        const options = list
          .map((row) => ({ id: String(row.uuid ?? ''), name: String(row.name ?? '').trim() }))
          .filter((option) => option.name !== '')
        setStationOptions(options)
      } catch {
        if (!cancelled) setStationOptions([])
      } finally {
        if (!cancelled) setStationsLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const load = useCallback(async (nextPage: number, size: number, filters: Filters, options?: { append?: boolean }) => {
    const id = requestRef.current + 1
    requestRef.current = id
    setLoading(true)
    setError(null)
    try {
      const body = await getWorkOrderStatPage({
        current: nextPage,
        date: filters.date,
        pageSize: size,
        sitename: filters.sitename,
        unit: filters.unit,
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
    void load(1, DEFAULT_PAGE_SIZE, { unit: 'month' })
  }, [load])

  const addStation = (name: string) => {
    if (!name || sitenames.includes(name)) return
    setSitenames((prev) => [...prev, name])
  }

  const removeStation = (name: string) => {
    setSitenames((prev) => prev.filter((item) => item !== name))
  }

  const handleQuery = () => {
    if (startDate && endDate && startDate > endDate) {
      setNotice('开始日期不能晚于结束日期')
      return
    }
    setNotice(null)
    const range = [startDate, endDate].filter(Boolean).join(',')
    void load(1, pageSize, {
      date: range || undefined,
      sitename: sitenames.length > 0 ? sitenames.join(',') : undefined,
      unit,
    })
  }

  const handleReset = () => {
    setSitenames([])
    setUnit('month')
    setStartDate('')
    setEndDate('')
    setNotice(null)
    void load(1, pageSize, { unit: 'month' })
  }

  const handleRefresh = () => {
    void load(page, pageSize, applied)
  }

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const columns = useMemo<DataTableColumn<WorkOrderStatRow>[]>(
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
    <PageShell title="工单统计">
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
          <FilterRow label="电站" span={2}>
            <YStack width="100%" gap={8}>
              <AppSelect
                options={stationOptions.map((option) => ({
                  label: option.name,
                  value: option.name,
                }))}
                value=""
                onChange={addStation}
                placeholder="请选择"
                disabled={stationsLoading}
              />

              {sitenames.length > 0 ? (
                <XStack flexWrap="wrap" gap={6} items="center">
                  {sitenames.map((name) => (
                    <XStack
                      key={name}
                      cursor="pointer"
                      aria-label={`移除 ${name}`}
                      onPress={() => removeStation(name)}
                      hoverStyle={{ opacity: 0.8 }}
                    >
                      <Tag variant="processing" size="sm">
                        {`${name} ✕`}
                      </Tag>
                    </XStack>
                  ))}
                  <AppButton size="xs" variant="link" onPress={() => setSitenames([])}>
                    清空
                  </AppButton>
                </XStack>
              ) : null}
            </YStack>
          </FilterRow>

          <FilterRow label="单位">
            <RadioGroupField
              orientation="horizontal"
              options={UNITS.map((item) => ({ label: item.label, value: item.value }))}
              value={unit}
              onChange={(next) => setUnit(next as Unit)}
            />
          </FilterRow>

          <FilterRow label="日期" span={2}>
            <XStack width="100%" minW={0} items="center" gap={8}>
              <YStack flex={1} minW={0}>
                <DateField
                  mode="date"
                  value={startDate}
                  onChange={setStartDate}
                  placeholder="请选择"
                />
              </YStack>
              <Text fontSize={14} color="$gray10">
                至
              </Text>
              <YStack flex={1} minW={0}>
                <DateField
                  mode="date"
                  value={endDate}
                  onChange={setEndDate}
                  placeholder="请选择"
                />
              </YStack>
            </XStack>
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
            String(row.id ?? `${row.sitename ?? ''}-${row.yearmonth ?? ''}-${index}`)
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

        <Text fontSize={12} lineHeight={18} color="$gray10" mt={12}>
          说明：后端返回的是单组计数（未开始 / 处理中 / 待验收 / 已完成 / 已逾期 /
          合计）。参考页把同一组数字按 0.6、0.3 的比例估算成「告警消缺单」「临时消缺单」，
          属于演示数据；本项目不造假，这两组只展示后端返回的 alarm_* / temp_* 字段，
          缺失时显示「-」。
        </Text>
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
