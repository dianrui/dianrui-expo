import { useCallback, useEffect, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getEmissionPage, type EmissionRow } from '@/lib/api/statistic'

const PAGE_SIZE = 10

const UNITS = [
  { label: '按月', value: 'month' },
  { label: '按日', value: 'day' },
  { label: '按年', value: 'year' },
] as const

type Granularity = (typeof UNITS)[number]['value']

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

export default function EmissionStatisticsPage() {
  const [rows, setRows] = useState<EmissionRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [granularity, setGranularity] = useState<Granularity>('month')
  const [startTime, setStartTime] = useState(YEAR_START)
  const [endTime, setEndTime] = useState(TODAY)
  const [district, setDistrict] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (
      nextPage: number,
      nextGranularity: Granularity,
      nextStart: string,
      nextEnd: string,
      nextDistrict: string
    ) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getEmissionPage({
          current: nextPage,
          district: nextDistrict.trim() || undefined,
          endTime: nextEnd,
          granularity: nextGranularity,
          pageSize: PAGE_SIZE,
          startTime: nextStart,
        })
        setRows(body.data ?? [])
        setTotal(body.total ?? 0)
        setPage(nextPage)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, 'month', YEAR_START, TODAY, '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<EmissionRow>[] = [
    {
      key: 'name',
      title: '电站名称',
      width: 230,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'area',
      title: '地区',
      width: 190,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.area)}
        </Text>
      ),
    },
    {
      key: 'time',
      title: '时间',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.time)}
        </Text>
      ),
    },
    {
      key: 'dph',
      title: '发电量 kWh',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatNumber(row.dph)}
        </Text>
      ),
    },
    {
      key: 'co2Reduction',
      title: 'CO₂ 减排 kg',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$green10" text="right">
          {formatNumber(row.co2Reduction)}
        </Text>
      ),
    },
    {
      key: 'coalReduction',
      title: '标煤减排 kg',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$green10" text="right">
          {formatNumber(row.coalReduction)}
        </Text>
      ),
    },
    {
      key: 'treeEquivalence',
      title: '等效植树 棵',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$green10" text="right">
          {formatNumber(row.treeEquivalence, 0)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="减排统计" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          减排统计
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 条 · 数据来自 aofeine 统计服务
        </Text>
      </YStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={10}
      >
        <XStack gap={8} flexWrap="wrap">
          {UNITS.map((unit) => {
            const active = granularity === unit.value
            return (
              <AppButton
                key={unit.value}
                size="sm"
                variant={active ? 'primary' : 'outline'}
                onPress={() => setGranularity(unit.value)}
              >
                {unit.label}
              </AppButton>
            )
          })}
        </XStack>
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={150}>
            <Text fontSize={12} color="$gray10" mb={4}>
              开始日期
            </Text>
            <AppInput value={startTime} onChangeText={setStartTime} placeholder="YYYY-MM-DD" />
          </YStack>
          <YStack flex={1} minW={150}>
            <Text fontSize={12} color="$gray10" mb={4}>
              结束日期
            </Text>
            <AppInput value={endTime} onChangeText={setEndTime} placeholder="YYYY-MM-DD" />
          </YStack>
          <YStack flex={1} minW={160}>
            <Text fontSize={12} color="$gray10" mb={4}>
              地区
            </Text>
            <AppInput value={district} onChangeText={setDistrict} placeholder="地区名称（可选）" />
          </YStack>
          <AppButton
            size="sm"
            onPress={() => void load(1, granularity, startTime, endTime, district)}
          >
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setGranularity('month')
              setStartTime(YEAR_START)
              setEndTime(TODAY)
              setDistrict('')
              void load(1, 'month', YEAR_START, TODAY, '')
            }}
          >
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

      {loading ? (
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
        >
          <Text fontSize={14} color="$gray10">
            暂无减排数据
          </Text>
        </YStack>
      ) : (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <DataTable columns={columns} rows={rows} />
        </YStack>
      )}

      <TablePager
        loading={loading}
        onNext={() => void load(page + 1, granularity, startTime, endTime, district)}
        onPrev={() => void load(page - 1, granularity, startTime, endTime, district)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
