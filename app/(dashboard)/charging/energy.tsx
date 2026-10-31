import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { getEnergyPage, type EnergyRow } from '@/lib/api/charging'

const PAGE_SIZE = 9

const STATUS_OPTIONS = [
  { label: '全部', value: '' },
  { label: '核对无误', value: 'Errorless' },
  { label: '等待核对', value: 'Await' },
]

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function number(value: unknown, digits = 2) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(digits) : '-'
}

function CheckTag({ status }: { status: string }) {
  const ok = status === 'Errorless'
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(ok ? '$green2' : '$orange2') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(ok ? '$green10' : '$orange10') as any}>
        {ok ? '核对无误' : '等待核对'}
      </Text>
    </YStack>
  )
}

export default function ChargingEnergyPage() {
  const router = useRouter()
  const { platform } = useAuth()
  const [rows, setRows] = useState<EnergyRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [month, setMonth] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, nextStatus: string, nextMonth: string) => {
      if (platform !== 'charging') {
        setLoading(false)
        setError('当前为运维平台登录态，请退出后选择“光伏营账平台”登录。')
        return
      }
      setLoading(true)
      setError(null)
      try {
        const body = await getEnergyPage({
          checkStatus: nextStatus || undefined,
          current: nextPage,
          endTime: nextMonth || undefined,
          pageSize: PAGE_SIZE,
          startTime: nextMonth || undefined,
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
    [platform]
  )

  useEffect(() => {
    void load(1, '', '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<EnergyRow>[] = [
    {
      key: 'name',
      title: '确认单名称',
      width: 240,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'siteName',
      title: '电站',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'statisticalTime',
      title: '月份',
      width: 90,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.statisticalTime)}
        </Text>
      ),
    },
    {
      key: 'checkStatus',
      title: '核对状态',
      width: 100,
      render: (row) => <CheckTag status={row.checkStatus} />,
    },
    {
      key: 'monthGenerateElectricity',
      title: '月发电量',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {number(row.monthGenerateElectricity)}
        </Text>
      ),
    },
    {
      key: 'monthElectricityConsumption',
      title: '月用电量',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {number(row.monthElectricityConsumption)}
        </Text>
      ),
    },
    {
      key: 'monthOnGridEnergy',
      title: '上网电量',
      width: 120,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {number(row.monthOnGridEnergy)}
        </Text>
      ),
    },
    {
      key: 'alarm',
      title: '异常',
      width: 80,
      render: (row) => (
        <YStack
          px={8}
          py={2}
          rounded={999}
          bg={(row.alarm ? '$red2' : '$green2') as any}
          self="flex-start"
        >
          <Text fontSize={11} color={(row.alarm ? '$red10' : '$green10') as any}>
            {row.alarm ? '异常' : '正常'}
          </Text>
        </YStack>
      ),
    },
    {
      key: 'checkUsername',
      title: '核对人',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.checkUsername)}
        </Text>
      ),
    },
    {
      key: 'operation',
      title: '操作',
      width: 80,
      render: (row) => (
        <AppButton
          size="sm"
          variant="outline"
          onPress={() =>
            router.push({
              pathname: '/charging/energy-detail',
              params: { id: row.id },
            } as any)
          }
        >
          查看
        </AppButton>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="营账 · 电量确认单" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          电量确认单
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 张确认单 · 数据来自 aofeine 营账平台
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
        <XStack gap={6} flexWrap="wrap">
          {STATUS_OPTIONS.map((item) => {
            const active = status === item.value
            return (
              <AppButton
                key={item.value || 'all'}
                size="sm"
                variant={active ? 'primary' : 'outline'}
                onPress={() => setStatus(item.value)}
              >
                {item.label}
              </AppButton>
            )
          })}
        </XStack>
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={160}>
            <AppInput value={month} onChangeText={setMonth} placeholder="月份 YYYY-MM" />
          </YStack>
          <AppButton size="sm" onPress={() => void load(1, status, month)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setStatus('')
              setMonth('')
              void load(1, '', '')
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
            暂无电量确认单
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
        onNext={() => void load(page + 1, status, month)}
        onPrev={() => void load(page - 1, status, month)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
