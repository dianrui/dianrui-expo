import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { toast, useNotice } from '@/context/ToastContext'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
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
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { getStationPage, type StationRow } from '@/lib/api/station'
import {
  getUnusualStringPage,
  type UnusualStringRow,
} from '@/lib/api/unusual-string'

/**
 * 异常组串分析
 *
 * 结构对照 `aofeine-yz/src/views/oam/analysis/unusual-string/index.vue`：
 * 筛选卡（单位 区/市/省 + 地区 + 单位 日/月/年 + 日期区间 + 电站 + 重置/查询/收起，
 * 展开后的「平均满发小时数 / 筛选阈值」次要筛选行）→ 表格卡（工具栏 + 明细 + 分页）。
 * 接口调用与参数沿用 `@/lib/api/unusual-string`。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

/** 参考页第一个 RadioGroup 的文案取自 `unit`（值实为区域级别），此处保持一致 */
const AREA_LEVELS = [
  { label: '区', value: 'district' },
  { label: '市', value: 'city' },
  { label: '省', value: 'province' },
]

const UNITS = [
  { label: '日', value: 'day' },
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
]

type ColumnKey =
  | 'broken'
  | 'devName'
  | 'diodeFault'
  | 'firstSeen'
  | 'lastSeen'
  | 'lowEfficiency'
  | 'lowEfficiencyShade'
  | 'shade'
  | 'siteName'
  | 'stringName'
  | 'voltageAbnormal'
  | 'workAbnormal'

type QueryState = {
  area: string
  areaLevel: string
  end: string
  page: number
  pageSize: number
  siteName: string
  start: string
  unit: string
}

const DEFAULT_QUERY: QueryState = {
  area: '',
  areaLevel: 'district',
  end: '',
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  siteName: '',
  start: '',
  unit: 'day',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function count(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? String(parsed) : '-'
}

function provinceOf(station: StationRow) {
  const own = typeof station.province === 'string' ? station.province.trim() : ''
  if (own) return own
  return (String(station.provincecitydistrict ?? '').split('-')[0] ?? '').trim()
}

/** 表格列定义（顺序 / 列名与参考页一致） */
const COLUMN_DEFS: Array<{
  align?: 'left' | 'right'
  key: ColumnKey
  render: (row: UnusualStringRow) => ReactNode
  title: string
  width: number
}> = [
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
    key: 'devName',
    title: '逆变器名称',
    width: 130,
    render: (row) => (
      <Text fontSize={14} color="$color" numberOfLines={2}>
        {display(row.devName)}
      </Text>
    ),
  },
  {
    key: 'stringName',
    title: '组串名称',
    width: 110,
    render: (row) => (
      <Text fontSize={14} color="$color" numberOfLines={2}>
        {display(row.stringName)}
      </Text>
    ),
  },
  {
    key: 'firstSeen',
    title: '首次出现',
    width: 170,
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.firstSeen)}
      </Text>
    ),
  },
  {
    key: 'lastSeen',
    title: '最后出现',
    width: 170,
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.lastSeen)}
      </Text>
    ),
  },
  {
    key: 'broken',
    title: '破损',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {count(row.broken)}
      </Text>
    ),
  },
  {
    key: 'shade',
    title: '遮挡',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {count(row.shade)}
      </Text>
    ),
  },
  {
    key: 'voltageAbnormal',
    title: '电压异常',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {count(row.voltageAbnormal)}
      </Text>
    ),
  },
  {
    key: 'diodeFault',
    title: '二极管故障',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {count(row.diodeFault)}
      </Text>
    ),
  },
  {
    key: 'lowEfficiency',
    title: '组串低效',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {count(row.lowEfficiency)}
      </Text>
    ),
  },
  {
    key: 'lowEfficiencyShade',
    title: '低效灰尘遮挡',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {count(row.lowEfficiencyShade)}
      </Text>
    ),
  },
  {
    key: 'workAbnormal',
    title: '工作异常',
    width: 100,
    render: (row) => (
      <Text fontSize={14} color="$color">
        {count(row.workAbnormal)}
      </Text>
    ),
  },
]

const ALL_KEYS = COLUMN_DEFS.map((column) => column.key)

export default function UnusualStringPage() {
  /* -------------------------------- 筛选表单 -------------------------------- */

  const [areaLevel, setAreaLevel] = useState('district')
  const [unit, setUnit] = useState('day')
  const [area, setArea] = useState('')
  const [siteName, setSiteName] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [avgHours, setAvgHours] = useState('')
  const [thresholdMin, setThresholdMin] = useState('')
  const [thresholdMax, setThresholdMax] = useState('')
  const [collapsed, setCollapsed] = useState(false)

  /* -------------------------------- 选项 -------------------------------- */

  const [stationOptions, setStationOptions] = useState<{ label: string; value: string }[]>([])
  const [areaOptions, setAreaOptions] = useState<{ label: string; value: string }[]>([
    { label: '其他', value: '其他' },
  ])

  /* -------------------------------- 明细 -------------------------------- */

  const [rows, setRows] = useState<UnusualStringRow[]>([])
  const [total, setTotal] = useState(0)
  const [applied, setApplied] = useState<QueryState>(DEFAULT_QUERY)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [, setNotice] = useNotice('warning')

  /* -------------------------------- 列设置 -------------------------------- */

  const [visibleKeys, setVisibleKeys] = useState<ColumnKey[]>(ALL_KEYS)
  const [draftKeys, setDraftKeys] = useState<ColumnKey[]>(ALL_KEYS)
  const [columnOpen, setColumnOpen] = useState(false)

  const load = useCallback(async (query: QueryState, options?: { append?: boolean }) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getUnusualStringPage({
        area: query.area.trim() || undefined,
        areaLevel: query.areaLevel,
        current: query.page,
        pageSize: query.pageSize,
        siteName: query.siteName.trim() || undefined,
        unit: query.unit,
        ...(query.start && query.end ? { dateRange: [query.start, query.end] } : null),
      })
      setRows(body.data ?? [])
      setTotal(Number(body.total ?? 0))
      setApplied(query)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
      setRows([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [])

  const submit = useCallback(
    (query: QueryState) => {
      setNotice(null)
      setApplied(query)
      void load(query)
    },
    [load]
  )

  useEffect(() => {
    void load(DEFAULT_QUERY)
  }, [load])

  /** 电站 / 地区选项：参考页取电站列表的名称与省份，末尾补「其他」 */
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const body = await getStationPage({ current: 1, pageSize: 500 })
        if (cancelled) return
        const list = body.data ?? []
        setStationOptions(list.map((station) => ({ label: station.name, value: station.name })))
        const provinces = [
          ...new Set([
            ...list.map((station) => provinceOf(station)).filter(Boolean),
            '其他',
          ]),
        ]
          .sort((a, b) => a.localeCompare(b, 'zh-CN'))
          .map((province) => ({ label: province, value: province }))
        setAreaOptions(provinces)
      } catch {
        if (!cancelled) {
          setStationOptions([])
          setAreaOptions([{ label: '其他', value: '其他' }])
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const formQuery = useCallback(
    (page = 1): QueryState => ({
      area,
      areaLevel,
      end: endDate,
      page,
      pageSize: applied.pageSize,
      siteName,
      start: startDate,
      unit,
    }),
    [applied.pageSize, area, areaLevel, endDate, siteName, startDate, unit]
  )

  const validateDates = () => {
    if (!startDate && !endDate) return true
    if (!startDate || !endDate) {
      setNotice('请选择完整的日期区间')
      return false
    }
    if (startDate > endDate) {
      setNotice('开始日期不能晚于结束日期')
      return false
    }
    return true
  }

  const handleQuery = () => {
    if (!validateDates()) return
    submit(formQuery(1))
  }

  const handleReset = () => {
    setAreaLevel(DEFAULT_QUERY.areaLevel)
    setUnit(DEFAULT_QUERY.unit)
    setArea('')
    setSiteName('')
    setStartDate('')
    setEndDate('')
    setAvgHours('')
    setThresholdMin('')
    setThresholdMax('')
    submit({ ...DEFAULT_QUERY, pageSize: applied.pageSize })
  }

  const handleRefresh = () => {
    void load(applied)
  }

  const pages = Math.max(1, Math.ceil(total / applied.pageSize))

  const columns = useMemo<DataTableColumn<UnusualStringRow>[]>(
    () =>
      COLUMN_DEFS.filter((column) => visibleKeys.includes(column.key)).map((column) => ({
        align: column.align,
        key: column.key,
        render: column.render,
        title: column.title,
        width: column.width,
      })),
    [visibleKeys]
  )

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setVisibleKeys(ALL_KEYS.filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
  }

  return (
    <PageShell title="异常组串分析">
      { error ? <ErrorState title="加载失败" message={error} /> : null }
      
      <FilterCard
        actions={
          <>
            <AppButton size="sm" variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton size="sm" variant="primary" onPress={handleQuery}>
              查询
            </AppButton>
            <AppButton
              size="sm"
              variant="link"
              onPress={() => setCollapsed((prev) => !prev)}
            >
              {collapsed ? '展开' : '收起'}
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="单位">
            <RadioGroupField
              options={AREA_LEVELS}
              value={areaLevel}
              onChange={setAreaLevel}
              orientation="horizontal"
            />
          </FilterRow>

          <FilterRow label="地区">
            <AppSelect
              options={areaOptions}
              value={area}
              placeholder="请选择"
              allowClear
              onChange={setArea}
            />
          </FilterRow>

          <FilterRow label="单位">
            <RadioGroupField
              options={UNITS}
              value={unit}
              onChange={setUnit}
              orientation="horizontal"
            />
          </FilterRow>

          <FilterRow label="日期">
            <XStack width="100%" items="center" gap={8}>
              <YStack flex={1} minW={0}>
                <DateField
                  value={startDate}
                  onChange={setStartDate}
                  placeholder="开始日期"
                />
              </YStack>
              <Text fontSize={14} color="$gray10">
                至
              </Text>
              <YStack flex={1} minW={0}>
                <DateField value={endDate} onChange={setEndDate} placeholder="结束日期" />
              </YStack>
            </XStack>
          </FilterRow>

          <FilterRow label="电站">
            <AppSelect
              options={stationOptions}
              value={siteName}
              placeholder="请选择电站"
              allowClear
              onChange={setSiteName}
            />
          </FilterRow>
        </FilterGrid>

        {/* 次要筛选行（参考页「收起」后隐藏） */}
        {collapsed ? null : (
          <YStack
            width="100%"
            borderTopWidth={1}
            borderStyle="dashed"
            borderColor="$borderColor"
            pt={12}
            gap={12}
          >
            <XStack width="100%" items="center" gap={12} flexWrap="wrap">
              <Text fontSize={14} color="$gray10">
                平均满发小时数(h)
              </Text>
              <YStack width={90}>
                <AppInput
                  value={avgHours}
                  onChangeText={setAvgHours}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </YStack>

              <Text fontSize={14} color="$gray10">
                筛选阈值 %
              </Text>
              <YStack width={90}>
                <AppInput
                  value={thresholdMin}
                  onChangeText={setThresholdMin}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </YStack>
              <Text fontSize={14} color="$gray10">
                ~
              </Text>
              <YStack width={100}>
                <AppInput
                  value={thresholdMax}
                  onChangeText={setThresholdMax}
                  placeholder="0"
                  keyboardType="numeric"
                />
              </YStack>
              <Text fontSize={14} color="$gray10">
                h
              </Text>

              <AppButton size="sm" variant="default" onPress={handleQuery}>
                筛选
              </AppButton>
            </XStack>
          </YStack>
        )}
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
          size="middle"
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row, index) =>
            `${row.siteName ?? ''}-${row.devName ?? ''}-${row.stringName ?? ''}-${index}`
          }
        />

        <TablePager
          page={applied.page}
          pageSize={applied.pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={(next) => submit({ ...applied, page: next })}
          onPageSizeChange={(size) => submit({ ...applied, page: 1, pageSize: size })}
        />
      </TableCard>

      {/* 列设置（工具栏「列设置」图标） */}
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
