import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { toast, useNotice } from '@/context/ToastContext'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect } from '@/components/form/Select'
import { DateField } from '@/components/kit/DateField'
import { AppModal } from '@/components/kit/Modal'
import { FilterCard, FilterGrid, FilterRow, PageShell, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { getStationNumberByProvince } from '@/lib/api/power-generation'
import { getEmissionPage, type EmissionRow } from '@/lib/api/statistic'

/**
 * 减排统计 —— 对照 aofeine-yz `views/oam/statistical/emission/index.vue`：
 * 筛选「地区 / 单位（日·月·年）/ 日期区间」→ 表格（电站、地区、发电量、CO₂、
 * 标煤、植树、时间）+ 刷新 / 列设置 + 分页 10/20/50/100。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

const UNITS = [
  { label: '日', value: 'day' },
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
] as const

type Granularity = (typeof UNITS)[number]['value']

type ColumnKey =
  | 'area'
  | 'coalReduction'
  | 'co2Reduction'
  | 'name'
  | 'time'
  | 'totalGeneration'
  | 'treeEquivalence'

const COLUMN_DEFS: Array<{
  align?: 'left' | 'right'
  key: ColumnKey
  render: (row: EmissionRow) => ReactNode
  title: string
  width: number
}> = [
  {
    key: 'name',
    title: '电站名称',
    width: 170,
    render: (row) => (
      <Text fontSize={14} color="$color" numberOfLines={2}>
        {display(row.name)}
      </Text>
    ),
  },
  {
    key: 'area',
    title: '所属地区',
    width: 120,
    render: (row) => (
      <Text fontSize={14} color="$gray11" numberOfLines={2}>
        {display(row.area)}
      </Text>
    ),
  },
  {
    key: 'totalGeneration',
    title: '总发电量（kWh）',
    width: 150,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$color">
        {formatNumber(row.totalGeneration ?? row.dph)}
      </Text>
    ),
  },
  {
    key: 'co2Reduction',
    title: '二氧化碳减排量（t）',
    width: 150,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$green10">
        {formatNumber(row.co2Reduction)}
      </Text>
    ),
  },
  {
    key: 'coalReduction',
    title: '节约标准煤（t）',
    width: 150,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$green10">
        {formatNumber(row.coalReduction)}
      </Text>
    ),
  },
  {
    key: 'treeEquivalence',
    title: '等效种植树（棵）',
    width: 140,
    align: 'right',
    render: (row) => (
      <Text fontSize={14} color="$green10">
        {formatNumber(row.treeEquivalence, 0)}
      </Text>
    ),
  },
  {
    key: 'time',
    title: '时间',
    width: 150,
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.time)}
      </Text>
    ),
  },
]

const ALL_KEYS = COLUMN_DEFS.map((column) => column.key)

function formatDate(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const TODAY = formatDate(new Date())
const YEAR_START = `${new Date().getFullYear()}-01-01`

function formatNumber(value: unknown, digits = 2) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return parsed.toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  return String(value)
}

function errorText(err: unknown, fallback: string) {
  if (err instanceof Error && err.message.trim()) return err.message.trim()
  return fallback
}

export default function EmissionStatisticsPage() {
  const [rows, setRows] = useState<EmissionRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [granularity, setGranularity] = useState<Granularity>('month')
  const [startTime, setStartTime] = useState(YEAR_START)
  const [endTime, setEndTime] = useState(TODAY)
  const [district, setDistrict] = useState('')
  const [areaOptions, setAreaOptions] = useState<Array<{ label: string; value: string }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [, setNotice] = useNotice('warning')

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<ColumnKey[]>(ALL_KEYS)
  const [visibleKeys, setVisibleKeys] = useState<ColumnKey[]>(ALL_KEYS)

  const load = useCallback(
    async (
      nextPage: number,
      nextSize: number,
      nextGranularity: Granularity,
      nextStart: string,
      nextEnd: string,
      nextDistrict: string
    , options?: { append?: boolean }) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getEmissionPage({
          current: nextPage,
          district: nextDistrict.trim() || undefined,
          endTime: nextEnd,
          granularity: nextGranularity,
          pageSize: nextSize,
          startTime: nextStart,
        })
        const pagedList = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
        setTotal(body.total ?? 0)
        setPage(nextPage)
      } catch (err) {
        setError(errorText(err, '加载失败'))
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, DEFAULT_PAGE_SIZE, 'month', YEAR_START, TODAY, '')
  }, [load])

  // 地区选项：参考页取电站列表的省份，这里用「各省电站数量」接口，末尾补「其他」
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = (await getStationNumberByProvince()) ?? []
        if (cancelled) return
        const provinces = [...new Set(list.map((item) => String(item.province ?? '')).filter(Boolean))]
        const options = provinces.map((province) => ({ label: province, value: province }))
        options.push({ label: '其他', value: '其他' })
        setAreaOptions(options)
      } catch {
        if (!cancelled) setAreaOptions([{ label: '其他', value: '其他' }])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const columns = useMemo<DataTableColumn<EmissionRow>[]>(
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

  const handleSearch = () => {
    if (!startTime || !endTime) {
      setError(null)
      setNotice('请选择完整的日期区间')
      return
    }
    if (startTime > endTime) {
      setError(null)
      setNotice('开始日期不能晚于结束日期')
      return
    }
    setNotice(null)
    void load(1, pageSize, granularity, startTime, endTime, district)
  }

  const handleReset = () => {
    setGranularity('month')
    setStartTime(YEAR_START)
    setEndTime(TODAY)
    setDistrict('')
    setNotice(null)
    void load(1, pageSize, 'month', YEAR_START, TODAY, '')
  }

  const handleRefresh = () => {
    void load(page, pageSize, granularity, startTime, endTime, district)
  }

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setVisibleKeys(COLUMN_DEFS.map((column) => column.key).filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
  }

  return (
    <PageShell title="减排统计">
      { error ? <ErrorState title="加载失败" message={error} /> : null }
      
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
          <FilterRow label="地区">
            <AppSelect
              options={areaOptions}
              value={district}
              onChange={setDistrict}
              placeholder="请选择"
              allowClear
            />
          </FilterRow>

          <FilterRow label="单位">
            <RadioGroupField
              options={UNITS.map((unit) => ({ label: unit.label, value: unit.value }))}
              value={granularity}
              onChange={(next) => setGranularity(next as Granularity)}
              orientation="horizontal"
            />
          </FilterRow>

          <FilterRow label="日期">
            <XStack width="100%" items="center" gap={8}>
              <YStack flex={1} minW={0}>
                <DateField
                  value={startTime}
                  onChange={setStartTime}
                  placeholder="开始日期"
                  mode="date"
                />
              </YStack>
              <Text fontSize={14} color="$gray10">
                至
              </Text>
              <YStack flex={1} minW={0}>
                <DateField
                  value={endTime}
                  onChange={setEndTime}
                  placeholder="结束日期"
                  mode="date"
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
            showDensity={false}
            showExport={false}
          />
        }
      >
        <DataTable
          columns={columns}
          rows={rows}
          loading={loading}
          size="middle"
          rowKey={(row, index) => row.uuid || String(index)}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={(next) =>
            void load(next, pageSize, granularity, startTime, endTime, district)
          }
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, granularity, startTime, endTime, district)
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
                  next
                    ? [...prev, column.key]
                    : prev.filter((key) => key !== column.key)
                )
              }
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}
