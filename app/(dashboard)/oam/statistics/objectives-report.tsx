import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Platform, Share } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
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
import { ExportIcon } from '@/components/kit/ToolbarIcons'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  getObjectivePersons,
  getObjectiveTargetPage,
  type ObjectiveResponsiblePerson,
  type ObjectiveTargetRow,
} from '@/lib/api/objectives'

/**
 * 运维目标报表 —— 对照 aofeine-yz `oam/statistical/objectives-report/index.vue`：
 * Page(运维目标报表) → 筛选卡（运维经理 / 电站名称 / 年 + 重置·查询）
 * → 表格卡（导出 + 刷新 / 密度 / 列设置，列 = 基础字段 + 12 个月月度组 + 年度组）
 * → 右对齐分页。参考页没有指标卡行 / 图表，因此这里不引入。
 */

const PAGE_SIZE = 20
const CURRENT_YEAR = String(new Date().getFullYear())
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const
/** 主色实心按钮上的导出图标（与 kit 内 ON_BRAND 一致） */
const ON_BRAND = '#ffffff'

type Notice = { text: string; tone: 'success' | 'warning' }
type GroupKey = 'months' | 'annual'

const COLUMN_GROUPS: Array<{ key: GroupKey; label: string }> = [
  { key: 'months', label: '月度目标 / 完成 / 达成率（1-12 月）' },
  { key: 'annual', label: '年度汇总（发电目标 / 满发小时 / 完成率）' },
]

const DEFAULT_GROUPS: Record<GroupKey, boolean> = { annual: true, months: true }

type ReportColumn = {
  key: string
  title: string
  width: number
  align: 'center' | 'left' | 'right'
  render: (row: ObjectiveTargetRow) => ReactNode
  /** 导出 CSV 时写入单元格的原始值（表头已带单位） */
  csv: (row: ObjectiveTargetRow) => number | string
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    const message = error.message.trim()
    if (message && !/notlogin|not login|401/i.test(message)) return message
  }
  return '登录状态已失效，请重新登录后查看运维目标数据'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function text(value: unknown) {
  return value === null || value === undefined ? '' : String(value)
}

function numeric(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function round2(value: number) {
  return Math.round(value * 100) / 100
}

function metric(value: number, digits = 2) {
  return value.toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

/** 后端电量单位为 kWh，报表按 MWh 展示 */
function mwh(value: unknown) {
  return round2(numeric(value) / 1000)
}

/** 达成率：0 原样显示 0，其余按百分比保留两位 */
function percent(value: unknown) {
  const rate = numeric(value)
  if (rate === 0) return '0'
  return `${round2(rate * 100)}%`
}

function progressColor(value: unknown) {
  const rate = numeric(value)
  if (rate === 0) return '$gray10'
  return rate < 1 ? '$red10' : '$green10'
}

function Cell({ children, lines = 2 }: { children: ReactNode; lines?: number }) {
  return (
    <Text fontSize={14} color="$color" numberOfLines={lines}>
      {children}
    </Text>
  )
}

function NumberCell({ value }: { value: number }) {
  return (
    <Text fontSize={14} color="$color">
      {metric(value)}
    </Text>
  )
}

function ProgressCell({ value }: { value: unknown }) {
  return (
    <Text fontSize={14} color={progressColor(value) as any}>
      {percent(value)}
    </Text>
  )
}

function baseColumns(): ReportColumn[] {
  return [
    {
      key: 'chargeperson',
      title: '运维经理',
      width: 80,
      align: 'center',
      render: (row) => <Cell>{display(row.chargeperson)}</Cell>,
      csv: (row) => text(row.chargeperson),
    },
    {
      key: 'siteName',
      title: '电站名称',
      width: 220,
      align: 'left',
      render: (row) => <Cell lines={1}>{display(row.siteName)}</Cell>,
      csv: (row) => text(row.siteName),
    },
    {
      key: 'installcapacity',
      title: '装机容量(kWp)',
      width: 90,
      align: 'center',
      render: (row) => <NumberCell value={round2(numeric(row.installcapacity))} />,
      csv: (row) => round2(numeric(row.installcapacity)),
    },
    {
      key: 'investmentTotal',
      title: '投资总额(元)',
      width: 110,
      align: 'center',
      render: (row) => <NumberCell value={round2(numeric(row.investmentTotal))} />,
      csv: (row) => round2(numeric(row.investmentTotal)),
    },
    {
      key: 'costPerWatt',
      title: '每瓦造价(元)',
      width: 88,
      align: 'center',
      render: (row) => <NumberCell value={round2(numeric(row.costPerWatt))} />,
      csv: (row) => round2(numeric(row.costPerWatt)),
    },
    {
      key: 'numOfMonthsOnline',
      title: '并网月数',
      width: 90,
      align: 'center',
      render: (row) => <Cell lines={1}>{display(row.numOfMonthsOnline)}</Cell>,
      csv: (row) => text(row.numOfMonthsOnline),
    },
  ]
}

/** 12 个月 × 目标 / 完成 / 达成率 */
function monthColumns(): ReportColumn[] {
  const list: ReportColumn[] = []
  for (const month of MONTHS) {
    const targetKey = `energyKwhMonth${month}`
    const actualKey = `energyKwhCurrentMonth${month}`
    const progressKey = `progressMonth${month}`
    const width = month >= 10 ? 100 : 90
    const rateWidth = month >= 10 ? 108 : 100
    list.push(
      {
        key: targetKey,
        title: `${month}月目标(MWh)`,
        width,
        align: 'center',
        render: (row) => <NumberCell value={mwh(row[targetKey])} />,
        csv: (row) => mwh(row[targetKey]),
      },
      {
        key: actualKey,
        title: `${month}月完成(MWh)`,
        width,
        align: 'center',
        render: (row) => <NumberCell value={mwh(row[actualKey])} />,
        csv: (row) => mwh(row[actualKey]),
      },
      {
        key: progressKey,
        title: `${month}月达成率`,
        width: rateWidth,
        align: 'center',
        render: (row) => <ProgressCell value={row[progressKey]} />,
        csv: (row) => percent(row[progressKey]),
      }
    )
  }
  return list
}

/** 年度汇总：发电目标 / 累计完成 / 满发小时目标 / 累计满发 / 完成率 */
function annualColumns(): ReportColumn[] {
  return [
    {
      key: 'energyKwh',
      title: '全年发电目标(MWh)',
      width: 116,
      align: 'center',
      render: (row) => <NumberCell value={mwh(row.energyKwh)} />,
      csv: (row) => mwh(row.energyKwh),
    },
    {
      key: 'energyKwhCurrentAsOfToday',
      title: '年发电累计完成(MWh)',
      width: 112,
      align: 'center',
      render: (row) => <NumberCell value={mwh(row.energyKwhCurrentAsOfToday)} />,
      csv: (row) => mwh(row.energyKwhCurrentAsOfToday),
    },
    {
      key: 'serviceHours',
      title: '全年满发小时目标(h)',
      width: 116,
      align: 'center',
      render: (row) => <NumberCell value={round2(numeric(row.serviceHours))} />,
      csv: (row) => round2(numeric(row.serviceHours)),
    },
    {
      key: 'energyKwhCurrentAsOfTodayServiceHours',
      title: '年满发累计完成(h)',
      width: 112,
      align: 'center',
      render: (row) => (
        <NumberCell value={round2(numeric(row.energyKwhCurrentAsOfTodayServiceHours))} />
      ),
      csv: (row) => round2(numeric(row.energyKwhCurrentAsOfTodayServiceHours)),
    },
    {
      key: 'progressAsOfToday',
      title: '年累计完成率',
      width: 116,
      align: 'center',
      render: (row) => <ProgressCell value={row.progressAsOfToday} />,
      csv: (row) => percent(row.progressAsOfToday),
    },
  ]
}

function csvCell(value: unknown) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`
}

/** 导出当前可见列（与参考页一致：跟随列设置） */
function buildCsv(columns: ReportColumn[], rows: ObjectiveTargetRow[]) {
  const header = columns.map((column) => column.title)
  const body = rows.map((row) => columns.map((column) => column.csv(row)))
  return [header, ...body].map((cells) => cells.map(csvCell).join(',')).join('\r\n')
}

function downloadCsv(csv: string, year: string) {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `运维目标报表-${year || '全部年份'}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ObjectivesReportPage() {
  const [persons, setPersons] = useState<ObjectiveResponsiblePerson[]>([])
  const [personError, setPersonError] = useState<null | string>(null)
  const [chargeperson, setChargeperson] = useState('')
  const [siteName, setSiteName] = useState('')
  const [year, setYear] = useState(CURRENT_YEAR)
  const [rows, setRows] = useState<ObjectiveTargetRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')
  const [visibleGroups, setVisibleGroups] = useState<Record<GroupKey, boolean>>(DEFAULT_GROUPS)
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftGroups, setDraftGroups] =
    useState<Record<GroupKey, boolean>>(DEFAULT_GROUPS)

  const requestId = useRef(0)

  const load = useCallback(
    async (
      nextChargeperson: string,
      nextSiteName: string,
      nextYear: string,
      nextPage: number
    ): Promise<boolean> => {
      const id = requestId.current + 1
      requestId.current = id
      setLoading(true)
      setError(null)
      setNotice(null)
      try {
        const body = await getObjectiveTargetPage({
          chargeperson: nextChargeperson || undefined,
          current: 1,
          pageSize: 9999,
          siteName: nextSiteName.trim() || undefined,
          year: nextYear.trim() || undefined,
        })
        if (requestId.current !== id) return false
        const list = Array.isArray(body.data) ? body.data : []
        setRows(list)
        setTotal(Number(body.total ?? list.length))
        setPage(nextPage)
        return true
      } catch (err) {
        if (requestId.current !== id) return false
        setRows([])
        setTotal(0)
        setPage(1)
        setError(errorMessage(err))
        return false
      } finally {
        if (requestId.current === id) setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      let list: ObjectiveResponsiblePerson[] = []
      try {
        list = (await getObjectivePersons()) ?? []
      } catch (err) {
        if (!cancelled) setPersonError(errorMessage(err))
      }
      if (cancelled) return
      setPersons(list)
      const first = list[0]?.fullName ?? ''
      setChargeperson(first)
      void load(first, '', CURRENT_YEAR, 1)
    })()
    return () => {
      cancelled = true
    }
  }, [load])

  const personOptions = useMemo(
    () => persons.map((person) => ({ label: person.fullName, value: person.fullName })),
    [persons]
  )

  const columns = useMemo<ReportColumn[]>(
    () => [
      ...baseColumns(),
      ...(visibleGroups.months ? monthColumns() : []),
      ...(visibleGroups.annual ? annualColumns() : []),
    ],
    [visibleGroups]
  )

  const tableColumns = useMemo<DataTableColumn<ObjectiveTargetRow>[]>(
    () =>
      columns.map((column) => ({
        key: column.key,
        title: column.title,
        width: column.width,
        align: column.align,
        render: (row) => column.render(row),
      })),
    [columns]
  )

  const filteredCount = total || rows.length
  const pages = Math.max(1, Math.ceil(Math.max(rows.length, 1) / PAGE_SIZE))
  const pageRows = useMemo(
    () => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [page, rows]
  )

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
    if (page > maxPage) setPage(maxPage)
  }, [page, rows.length])

  const handleQuery = () => {
    if (year !== '' && !/^\d{4}$/.test(year)) {
      setNotice({ text: '年份需为 4 位数字，如 2026', tone: 'warning' })
      return
    }
    void load(chargeperson, siteName, year, 1)
  }

  const handleReset = () => {
    const first = persons[0]?.fullName ?? ''
    setChargeperson(first)
    setSiteName('')
    setYear(CURRENT_YEAR)
    void load(first, '', CURRENT_YEAR, 1)
  }

  const handleRefresh = () => {
    void load(chargeperson, siteName, year, page).then((ok) => {
      if (ok) setNotice({ text: '刷新成功', tone: 'success' })
    })
  }

  const toggleDensity = () => {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  const applyColumns = () => {
    setVisibleGroups(draftGroups)
    setColumnOpen(false)
    setNotice(null)
  }

  const handleExport = async () => {
    if (rows.length === 0) {
      setNotice({ text: '暂无可导出的数据', tone: 'warning' })
      return
    }
    setExporting(true)
    try {
      const csv = buildCsv(columns, rows)
      if (Platform.OS === 'web') {
        downloadCsv(csv, year)
      } else {
        const result = await Share.share({ message: csv, title: '运维目标报表' })
        if (result.action !== Share.sharedAction) {
          setNotice({ text: '已取消导出', tone: 'warning' })
          return
        }
      }
      setNotice({ text: `已导出 ${rows.length} 条数据`, tone: 'success' })
    } catch (err) {
      setNotice({ text: `导出失败：${errorMessage(err)}`, tone: 'warning' })
    } finally {
      setExporting(false)
    }
  }

  return (
    <PageShell title="运维目标报表">
      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}
      {notice ? (
        <Alert
          variant={notice.tone === 'success' ? 'success' : 'warning'}
          title="提示"
          message={notice.text}
        />
      ) : null}

      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" loading={loading} onPress={handleQuery}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="运维经理">
            <YStack width="100%" gap={4}>
              <AppSelect
                options={personOptions}
                value={chargeperson}
                onChange={setChargeperson}
                placeholder="运维经理"
              />
              {personError ? (
                <Text fontSize={12} lineHeight={18} color="$red10">
                  负责人列表加载失败：{personError}
                </Text>
              ) : null}
            </YStack>
          </FilterRow>

          <FilterRow label="电站名称">
            <AppInput
              value={siteName}
              onChangeText={setSiteName}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>

          <FilterRow label="年">
            <DateField
              value={year}
              onChange={(next) => setYear(next.slice(0, 4))}
              mode="month"
              placeholder="请选择年份"
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onRefresh={handleRefresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={() => {
              setDraftGroups({ ...visibleGroups })
              setColumnOpen(true)
            }}
            showExport={false}
          >
            <AppButton
              variant="primary"
              size="sm"
              loading={exporting}
              onPress={() => void handleExport()}
              startIcon={<ExportIcon color={ON_BRAND} size={16} />}
            >
              导出
            </AppButton>
          </TableToolbar>
        }
      >
        <DataTable
          columns={tableColumns}
          rows={pageRows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row, index) => String(row.id ?? index)}
        />

        {rows.length > 0 ? (
          <TablePager
            page={page}
            pageSize={PAGE_SIZE}
            pages={pages}
            total={filteredCount}
            loading={loading}
            showSizeChanger={false}
            onPageChange={setPage}
          />
        ) : null}
      </TableCard>

      {/* 列设置（参考页 Settings 下拉里的两个分组） */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={460}
        footer={
          <XStack justify="flex-end" items="center" gap={8} width="100%">
            <AppButton variant="default" onPress={() => setColumnOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" onPress={applyColumns}>
              确定
            </AppButton>
          </XStack>
        }
      >
        <YStack gap={12}>
          <Text fontSize={14} color="$gray10">
            勾选需要在表格中展示的列分组，基础字段始终展示。
          </Text>
          {COLUMN_GROUPS.map((group) => (
            <Checkbox
              key={group.key}
              label={group.label}
              checked={draftGroups[group.key]}
              onChange={(next) =>
                setDraftGroups((prev) => ({ ...prev, [group.key]: next }))
              }
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}
