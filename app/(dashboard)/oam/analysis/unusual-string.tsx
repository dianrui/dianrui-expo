import { useCallback, useEffect, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getUnusualStringPage, type UnusualStringRow } from '@/lib/api/unusual-string'

const PAGE_SIZE = 10

const AREA_LEVELS = [
  { label: '区县', value: 'district' },
  { label: '城市', value: 'city' },
  { label: '省份', value: 'province' },
]

const UNITS = [
  { label: '日', value: 'day' },
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
]

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function count(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? String(parsed) : '-'
}

export default function UnusualStringPage() {
  const [rows, setRows] = useState<UnusualStringRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [area, setArea] = useState('')
  const [siteName, setSiteName] = useState('')
  const [areaLevel, setAreaLevel] = useState('district')
  const [unit, setUnit] = useState('day')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, nextArea: string, nextSite: string, nextLevel: string, nextUnit: string) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getUnusualStringPage({
          area: nextArea.trim() || undefined,
          areaLevel: nextLevel,
          current: nextPage,
          pageSize: PAGE_SIZE,
          siteName: nextSite.trim() || undefined,
          unit: nextUnit,
        })
        setRows(body.data ?? [])
        setTotal(body.total ?? 0)
        setPage(nextPage)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败')
        setRows([])
        setTotal(0)
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, '', '', 'district', 'day')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<UnusualStringRow>[] = [
    {
      key: 'siteName',
      title: '电站',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'devName',
      title: '逆变器',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.devName)}
        </Text>
      ),
    },
    {
      key: 'stringName',
      title: '组串',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.stringName)}
        </Text>
      ),
    },
    {
      key: 'firstSeen',
      title: '首次发现',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.firstSeen)}
        </Text>
      ),
    },
    {
      key: 'lastSeen',
      title: '最近发现',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.lastSeen)}
        </Text>
      ),
    },
    ...(
      [
        ['broken', '组件破损'],
        ['shade', '遮挡'],
        ['voltageAbnormal', '电压异常'],
        ['diodeFault', '二极管故障'],
        ['lowEfficiency', '低效'],
        ['lowEfficiencyShade', '低效遮挡'],
        ['workAbnormal', '工作异常'],
      ] as Array<[string, string]>
    ).map(([key, title]) => ({
      key,
      title,
      width: 95,
      render: (row: UnusualStringRow) => (
        <Text fontSize={12} color="$color" text="right">
          {count(row[key])}
        </Text>
      ),
    })),
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="异常组串分析"  hideTitle />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          异常组串分析
        </Text>
        <Text fontSize={13} color="$gray10">
          按区域/电站查看异常组串及故障类型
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
          {AREA_LEVELS.map((item) => (
            <AppButton
              key={item.value}
              size="sm"
              variant={areaLevel === item.value ? 'primary' : 'outline'}
              onPress={() => setAreaLevel(item.value)}
            >
              {item.label}
            </AppButton>
          ))}
          {UNITS.map((item) => (
            <AppButton
              key={item.value}
              size="sm"
              variant={unit === item.value ? 'primary' : 'outline'}
              onPress={() => setUnit(item.value)}
            >
              {item.label}
            </AppButton>
          ))}
        </XStack>
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={160}>
            <AppInput value={area} onChangeText={setArea} placeholder="区域" />
          </YStack>
          <YStack flex={1} minW={200}>
            <AppInput value={siteName} onChangeText={setSiteName} placeholder="电站名称" />
          </YStack>
          <AppButton
            size="sm"
            onPress={() => void load(1, area, siteName, areaLevel, unit)}
          >
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setArea('')
              setSiteName('')
              setAreaLevel('district')
              setUnit('day')
              void load(1, '', '', 'district', 'day')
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
            暂无异常组串数据
          </Text>
          <Text fontSize={12} color="$gray9" text="center">
            该接口当前对部分账号返回错误或空数据;可尝试按电站名称筛选后重试。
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
        onNext={() => void load(page + 1, area, siteName, areaLevel, unit)}
        onPrev={() => void load(page - 1, area, siteName, areaLevel, unit)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
