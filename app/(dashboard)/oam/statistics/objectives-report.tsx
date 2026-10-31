import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, ScrollView, Share, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  getObjectivePersons,
  getObjectiveTargetPage,
  type ObjectiveResponsiblePerson,
  type ObjectiveTargetRow,
} from '@/lib/api/objectives'

const PAGE_SIZE = 20
const CURRENT_YEAR = String(new Date().getFullYear())
const CURRENT_MONTH = new Date().getMonth() + 1
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const

type ViewMode = 'annual' | 'month'
type Notice = { text: string; tone: 'success' | 'warning' }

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

function CellText({
  align,
  children,
  color = '$color',
}: {
  align?: 'left' | 'right'
  children: ReactNode
  color?: string
}) {
  return (
    <Text
      fontSize={12}
      color={color as any}
      numberOfLines={2}
      text={align === 'right' ? 'right' : 'left'}
    >
      {children}
    </Text>
  )
}

function ProgressCell({ value }: { value: unknown }) {
  return (
    <CellText align="right" color={progressColor(value)}>
      {percent(value)}
    </CellText>
  )
}

function Kpi({ hint, label, value }: { hint?: string; label: string; value: string }) {
  return (
    <YStack
      flex={1}
      minW={150}
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={16}
      gap={5}
    >
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text fontSize={22} fontWeight="700" color="$color" numberOfLines={1}>
        {value}
      </Text>
      {hint ? (
        <Text fontSize={11} color="$gray9" numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </YStack>
  )
}

function baseColumns(): DataTableColumn<ObjectiveTargetRow>[] {
  return [
    {
      key: 'chargeperson',
      title: '运维经理',
      width: 96,
      render: (row) => <CellText>{display(row.chargeperson)}</CellText>,
    },
    {
      key: 'siteName',
      title: '电站名称',
      width: 220,
      render: (row) => <CellText>{display(row.siteName)}</CellText>,
    },
    {
      key: 'installcapacity',
      title: '装机容量(kWp)',
      width: 130,
      render: (row) => <CellText align="right">{metric(numeric(row.installcapacity))}</CellText>,
    },
    {
      key: 'investmentTotal',
      title: '投资总额(元)',
      width: 130,
      render: (row) => <CellText align="right">{metric(numeric(row.investmentTotal))}</CellText>,
    },
    {
      key: 'costPerWatt',
      title: '每瓦造价(元)',
      width: 120,
      render: (row) => <CellText align="right">{metric(numeric(row.costPerWatt))}</CellText>,
    },
    {
      key: 'numOfMonthsOnline',
      title: '并网月数',
      width: 90,
      render: (row) => <CellText align="right">{display(row.numOfMonthsOnline)}</CellText>,
    },
  ]
}

function annualColumns(): DataTableColumn<ObjectiveTargetRow>[] {
  return [
    {
      key: 'energyKwh',
      title: '全年发电目标(MWh)',
      width: 160,
      render: (row) => <CellText align="right">{metric(mwh(row.energyKwh))}</CellText>,
    },
    {
      key: 'energyKwhCurrentAsOfToday',
      title: '年发电累计完成(MWh)',
      width: 180,
      render: (row) => (
        <CellText align="right">{metric(mwh(row.energyKwhCurrentAsOfToday))}</CellText>
      ),
    },
    {
      key: 'serviceHours',
      title: '全年满发小时目标(h)',
      width: 170,
      render: (row) => <CellText align="right">{metric(numeric(row.serviceHours))}</CellText>,
    },
    {
      key: 'energyKwhCurrentAsOfTodayServiceHours',
      title: '年满发累计完成(h)',
      width: 170,
      render: (row) => (
        <CellText align="right">
          {metric(numeric(row.energyKwhCurrentAsOfTodayServiceHours))}
        </CellText>
      ),
    },
    {
      key: 'progressAsOfToday',
      title: '年累计完成率',
      width: 120,
      render: (row) => <ProgressCell value={row.progressAsOfToday} />,
    },
  ]
}

function monthColumns(month: number): DataTableColumn<ObjectiveTargetRow>[] {
  const targetKey = `energyKwhMonth${month}`
  const actualKey = `energyKwhCurrentMonth${month}`
  const progressKey = `progressMonth${month}`
  return [
    {
      key: targetKey,
      title: `${month}月目标(MWh)`,
      width: 140,
      render: (row) => <CellText align="right">{metric(mwh(row[targetKey]))}</CellText>,
    },
    {
      key: actualKey,
      title: `${month}月完成(MWh)`,
      width: 140,
      render: (row) => <CellText align="right">{metric(mwh(row[actualKey]))}</CellText>,
    },
    {
      key: progressKey,
      title: `${month}月达成率`,
      width: 120,
      render: (row) => <ProgressCell value={row[progressKey]} />,
    },
  ]
}

function csvCell(value: unknown) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`
}

function text(value: unknown) {
  return value === null || value === undefined ? '' : String(value)
}

/** 导出全部列（与源页面一致：基础字段 + 12 个月 + 年度汇总） */
function buildCsv(rows: ObjectiveTargetRow[]) {
  const header = [
    '运维经理',
    '电站名称',
    '装机容量(kWp)',
    '投资总额(元)',
    '每瓦造价(元)',
    '并网月数',
    '全年发电目标(MWh)',
    '年发电累计完成(MWh)',
    '全年满发小时目标(h)',
    '年满发累计完成(h)',
    '年累计完成率',
  ]
  for (const month of MONTHS) {
    header.push(`${month}月目标(MWh)`, `${month}月完成(MWh)`, `${month}月达成率`)
  }

  const body = rows.map((row) => {
    const cells: Array<number | string> = [
      text(row.chargeperson),
      text(row.siteName),
      numeric(row.installcapacity),
      numeric(row.investmentTotal),
      numeric(row.costPerWatt),
      text(row.numOfMonthsOnline),
      mwh(row.energyKwh),
      mwh(row.energyKwhCurrentAsOfToday),
      numeric(row.serviceHours),
      numeric(row.energyKwhCurrentAsOfTodayServiceHours),
      percent(row.progressAsOfToday),
    ]
    for (const month of MONTHS) {
      cells.push(
        mwh(row[`energyKwhMonth${month}`]),
        mwh(row[`energyKwhCurrentMonth${month}`]),
        percent(row[`progressMonth${month}`])
      )
    }
    return cells
  })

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
  const { width } = useWindowDimensions()
  const wide = width >= 900
  const [persons, setPersons] = useState<ObjectiveResponsiblePerson[]>([])
  const [personError, setPersonError] = useState<null | string>(null)
  const [chargeperson, setChargeperson] = useState('')
  const [siteName, setSiteName] = useState('')
  const [year, setYear] = useState(CURRENT_YEAR)
  const [rows, setRows] = useState<ObjectiveTargetRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [view, setView] = useState<ViewMode>('annual')
  const [month, setMonth] = useState(CURRENT_MONTH)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const load = useCallback(
    async (
      nextChargeperson: string,
      nextSiteName: string,
      nextYear: string,
      nextPage: number
    ): Promise<boolean> => {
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
        const list = Array.isArray(body.data) ? body.data : []
        setRows(list)
        setTotal(Number(body.total ?? list.length))
        setPage(nextPage)
        return true
      } catch (err) {
        setRows([])
        setTotal(0)
        setPage(1)
        setError(errorMessage(err))
        return false
      } finally {
        setLoading(false)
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
      await load(first, '', CURRENT_YEAR, 1)
    })()
    return () => {
      cancelled = true
    }
  }, [load])

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
    if (page > maxPage) setPage(maxPage)
  }, [page, rows.length])

  const filteredCount = total || rows.length
  const pages = Math.max(1, Math.ceil(Math.max(rows.length, 1) / PAGE_SIZE))
  const pageRows = useMemo(
    () => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [page, rows]
  )

  const summary = useMemo(() => {
    let capacity = 0
    let investment = 0
    let target = 0
    let actual = 0
    for (const row of rows) {
      capacity += numeric(row.installcapacity)
      investment += numeric(row.investmentTotal)
      target += numeric(row.energyKwh)
      actual += numeric(row.energyKwhCurrentAsOfToday)
    }
    return {
      actual: actual / 1000,
      capacity: capacity / 1000,
      investment: investment / 10000,
      rate: target > 0 ? actual / target : null,
      target: target / 1000,
    }
  }, [rows])

  const columns = useMemo<DataTableColumn<ObjectiveTargetRow>[]>(() => {
    if (view === 'month') return [...baseColumns(), ...monthColumns(month)]
    return [...baseColumns(), ...annualColumns()]
  }, [month, view])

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
    setView('annual')
    setMonth(CURRENT_MONTH)
    void load(first, '', CURRENT_YEAR, 1)
  }

  const handleRefresh = () => {
    void load(chargeperson, siteName, year, page).then((ok) => {
      if (ok) setNotice({ text: '刷新成功', tone: 'success' })
    })
  }

  const handleExport = async () => {
    if (rows.length === 0) {
      setNotice({ text: '暂无可导出的数据', tone: 'warning' })
      return
    }
    try {
      const csv = buildCsv(rows)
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
    }
  }

  const personHint = personError
    ? `负责人列表加载失败：${personError}`
    : '暂无负责人数据，将按全部经理查询'

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="运维目标报表" />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            运维目标报表
          </Text>
          <Text fontSize={13} color="$gray10">
            {loading
              ? '正在加载运维目标数据…'
              : `共 ${filteredCount} 个电站 · 数据来自 aofeine 运维服务`}
          </Text>
        </YStack>
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={12}
      >
        <YStack gap={6}>
          <Text fontSize={12} color="$gray10">
            运维经理
          </Text>
          {persons.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <XStack gap={8} pr={8}>
                {persons.map((person, index) => {
                  const active = chargeperson === person.fullName
                  return (
                    <AppButton
                      key={person.uuid || person.id || `${person.fullName}-${index}`}
                      size="sm"
                      variant={active ? 'primary' : 'outline'}
                      onPress={() => setChargeperson(person.fullName)}
                    >
                      {person.fullName}
                    </AppButton>
                  )
                })}
              </XStack>
            </ScrollView>
          ) : (
            <Text fontSize={12} color="$gray10">
              {personHint}
            </Text>
          )}
        </YStack>

        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={200}>
            <Text fontSize={12} color="$gray10" mb={4}>
              电站名称
            </Text>
            <AppInput
              value={siteName}
              onChangeText={setSiteName}
              placeholder="请输入电站名称"
            />
          </YStack>
          <YStack width={wide ? 160 : '100%'} minW={120}>
            <Text fontSize={12} color="$gray10" mb={4}>
              年份
            </Text>
            <AppInput
              value={year}
              onChangeText={(text) => setYear(text.replace(/[^\d]/g, '').slice(0, 4))}
              placeholder="如 2026"
              keyboardType="numeric"
            />
          </YStack>
          <AppButton size="sm" disabled={loading} onPress={handleQuery}>
            查询
          </AppButton>
          <AppButton size="sm" variant="outline" disabled={loading} onPress={handleReset}>
            重置
          </AppButton>
        </XStack>
      </YStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {notice ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor={notice.tone === 'success' ? '$green9' : '$yellow9'}
          bg={notice.tone === 'success' ? '$green5' : '$yellow5'}
          px={14}
          py={10}
        >
          <Text fontSize={13} color={notice.tone === 'success' ? '$green10' : '$yellow10'}>
            {notice.text}
          </Text>
        </YStack>
      ) : null}

      <XStack flexWrap="wrap" gap={12} width="100%">
        <Kpi
          label="电站数"
          value={rows.length > 0 ? metric(filteredCount, 0) : '0'}
          hint={rows.length > 0 ? '当前筛选结果' : '暂无数据'}
        />
        <Kpi
          label="装机容量"
          value={rows.length > 0 ? `${metric(summary.capacity, 2)} MW` : '-'}
          hint={rows.length > 0 ? '按筛选电站汇总' : '暂无数据'}
        />
        <Kpi
          label="投资总额"
          value={rows.length > 0 ? `${metric(summary.investment, 2)} 万元` : '-'}
          hint={rows.length > 0 ? '按筛选电站汇总' : '暂无数据'}
        />
        <Kpi
          label="全年发电目标"
          value={rows.length > 0 ? `${metric(summary.target, 2)} MWh` : '-'}
          hint={rows.length > 0 ? '按筛选电站汇总' : '暂无数据'}
        />
        <Kpi
          label="年发电累计完成"
          value={rows.length > 0 ? `${metric(summary.actual, 2)} MWh` : '-'}
          hint={rows.length > 0 ? '按筛选电站汇总' : '暂无数据'}
        />
        <Kpi
          label="年累计完成率"
          value={summary.rate === null ? '-' : percent(summary.rate)}
          hint={summary.rate === null ? '暂无目标数据' : '累计完成 / 全年目标'}
        />
      </XStack>

      <XStack justify="space-between" items="center" gap={10} flexWrap="wrap" width="100%">
        <XStack gap={8} flexWrap="wrap">
          <AppButton
            size="sm"
            variant={view === 'annual' ? 'primary' : 'outline'}
            onPress={() => setView('annual')}
          >
            年度汇总
          </AppButton>
          <AppButton
            size="sm"
            variant={view === 'month' ? 'primary' : 'outline'}
            onPress={() => setView('month')}
          >
            月度明细
          </AppButton>
        </XStack>
        <XStack gap={8}>
          <AppButton
            size="sm"
            disabled={loading || rows.length === 0}
            onPress={() => void handleExport()}
          >
            导出
          </AppButton>
          <AppButton size="sm" variant="outline" disabled={loading} onPress={handleRefresh}>
            刷新
          </AppButton>
        </XStack>
      </XStack>

      {view === 'month' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <XStack gap={6} pr={8}>
            {MONTHS.map((item) => (
              <AppButton
                key={item}
                size="sm"
                variant={month === item ? 'primary' : 'outline'}
                onPress={() => setMonth(item)}
              >
                {item}月
              </AppButton>
            ))}
          </XStack>
        </ScrollView>
      ) : null}

      {loading && rows.length === 0 ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : rows.length === 0 ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
          gap={10}
        >
          <Text fontSize={14} color="$gray10">
            暂无运维目标数据
          </Text>
          <Text fontSize={12} color="$gray10">
            请确认所选年份与负责人是否有目标数据
          </Text>
          <AppButton size="sm" variant="outline" onPress={handleQuery}>
            重新加载
          </AppButton>
        </YStack>
      ) : (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <DataTable columns={columns} rows={pageRows} />
        </YStack>
      )}

      {rows.length > 0 ? (
        <TablePager
          loading={loading}
          onNext={() => setPage((current) => Math.min(pages, current + 1))}
          onPrev={() => setPage((current) => Math.max(1, current - 1))}
          page={page}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={filteredCount}
        />
      ) : null}
    </YStack>
  )
}
