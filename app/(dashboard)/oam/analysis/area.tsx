import { useCallback, useEffect, useRef, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getAreaPage, type AreaRow } from '@/lib/api/area-analysis'

const PAGE_SIZE = 10

/** 后端月份参数形如 `2026-10`（原站输入框同样按月份填写） */
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/** 已生效的筛选条件：翻页时沿用，避免读取输入框里尚未提交的值 */
type Filters = {
  month?: string
  regionName?: string
  siteName?: string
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

/** 是否建议清洗：原站只用 `是` 高亮，其余值保持默认灰底 */
function CleaningTag({ value }: { value: unknown }) {
  const text = display(value)
  if (text === '-') {
    return (
      <Text fontSize={12} color="$gray10">
        -
      </Text>
    )
  }
  const recommended = text === '是'
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(recommended ? '$green3' : '$gray3') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(recommended ? '$green10' : '$gray11') as any}>
        {text}
      </Text>
    </YStack>
  )
}

export default function AreaAnalysisPage() {
  const [month, setMonth] = useState('')
  const [regionName, setRegionName] = useState('')
  const [siteName, setSiteName] = useState('')

  const [applied, setApplied] = useState<Filters>({})
  const [rows, setRows] = useState<AreaRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const requestRef = useRef(0)

  const load = useCallback(async (nextPage: number, filters: Filters) => {
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setLoading(true)
    setError(null)
    try {
      const body = await getAreaPage({
        current: nextPage,
        month: filters.month,
        pageSize: PAGE_SIZE,
        regionName: filters.regionName,
        siteName: filters.siteName,
      })
      if (requestRef.current !== requestId) return
      setRows(Array.isArray(body.data) ? body.data : [])
      setTotal(Number(body.total ?? 0))
      setPage(nextPage)
    } catch (err) {
      if (requestRef.current !== requestId) return
      setRows([])
      setTotal(0)
      setError(errorMessage(err))
    } finally {
      if (requestRef.current === requestId) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, {})
  }, [load])

  const query = () => {
    const monthText = month.trim()
    if (monthText && !MONTH_PATTERN.test(monthText)) {
      setError('月份格式应为 YYYY-MM，例如 2026-10')
      return
    }
    const filters: Filters = {
      month: monthText || undefined,
      regionName: regionName.trim() || undefined,
      siteName: siteName.trim() || undefined,
    }
    setApplied(filters)
    void load(1, filters)
  }

  const reset = () => {
    setMonth('')
    setRegionName('')
    setSiteName('')
    setApplied({})
    void load(1, {})
  }

  const refresh = () => {
    void load(page, applied)
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<AreaRow>[] = [
    {
      key: 'month',
      title: '月份',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.month)}
        </Text>
      ),
    },
    {
      key: 'siteName',
      title: '电站名称',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'provincecitydistrict',
      title: '所在地区',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.provincecitydistrict)}
        </Text>
      ),
    },
    {
      key: 'areaHour',
      title: '地区日均满发小时数 (h)',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatNumber(row.areaHour)}
        </Text>
      ),
    },
    {
      key: 'installcapacity',
      title: '装机容量 (kWp)',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatNumber(row.installcapacity)}
        </Text>
      ),
    },
    {
      key: 'powerGeneration',
      title: '发电量 (kWh)',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatNumber(row.powerGeneration)}
        </Text>
      ),
    },
    {
      key: 'fullLoadHour',
      title: '当月实际满发小时数 (h)',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$green10" text="right">
          {formatNumber(row.fullLoadHour)}
        </Text>
      ),
    },
    {
      key: 'exceptionPowerGeneration',
      title: '补偿电量 (kWh)',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatNumber(row.exceptionPowerGeneration)}
        </Text>
      ),
    },
    {
      key: 'lastCleanDate',
      title: '上次清洗时间',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.lastCleanDate)}
        </Text>
      ),
    },
    {
      key: 'finalHealth',
      title: '电站健康度',
      width: 120,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatNumber(row.finalHealth)}
        </Text>
      ),
    },
    {
      key: 'DoYouRecommendCleaning',
      title: '是否建议清洗',
      width: 130,
      render: (row) => <CleaningTag value={row.DoYouRecommendCleaning} />,
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="区域分析"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            区域分析
          </Text>
          <Text fontSize={13} color="$gray10">
            按月份与地区查看装机容量、发电量、满发小时数与清洗建议 · 共 {total} 条
          </Text>
        </YStack>
        <AppButton size="sm" variant="outline" disabled={loading} onPress={refresh}>
          刷新
        </AppButton>
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={10}
      >
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={140}>
            <Text fontSize={12} color="$gray10" mb={4}>
              月份
            </Text>
            <AppInput value={month} onChangeText={setMonth} placeholder="YYYY-MM" />
          </YStack>
          <YStack flex={1} minW={160}>
            <Text fontSize={12} color="$gray10" mb={4}>
              所在地区
            </Text>
            <AppInput
              value={regionName}
              onChangeText={setRegionName}
              placeholder="地区名称关键字"
            />
          </YStack>
          <YStack flex={1} minW={180}>
            <Text fontSize={12} color="$gray10" mb={4}>
              电站名称
            </Text>
            <AppInput
              value={siteName}
              onChangeText={setSiteName}
              placeholder="电站名称关键字"
            />
          </YStack>
          <AppButton size="sm" disabled={loading} onPress={query}>
            查询
          </AppButton>
          <AppButton size="sm" variant="outline" disabled={loading} onPress={reset}>
            重置
          </AppButton>
        </XStack>
        <Text fontSize={12} color="$gray10">
          月份格式为 YYYY-MM（留空表示全部月份），地区与电站名称按后端关键字匹配。
        </Text>
      </YStack>

      {error ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$red7"
          bg="$red2"
          px={14}
          py={10}
          gap={8}
        >
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
          <XStack>
            <AppButton
              size="sm"
              variant="outline"
              disabled={loading}
              onPress={() => void load(page, applied)}
            >
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : rows.length === 0 ? (
        error ? null : (
          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={28}
            items="center"
            gap={8}
          >
            <Text fontSize={15} fontWeight="600" color="$color">
              暂无区域分析数据
            </Text>
            <Text fontSize={13} color="$gray10" text="center" lineHeight={20}>
              区域健康度接口未返回记录。可调整月份、地区或电站名称后重试，或确认该租户已生成区域健康度统计。
            </Text>
          </YStack>
        )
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
        onNext={() => {
          if (page < pages) void load(page + 1, applied)
        }}
        onPrev={() => {
          if (page > 1) void load(page - 1, applied)
        }}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
