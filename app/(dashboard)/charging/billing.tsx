import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { getBillPage, type BillRow } from '@/lib/api/charging'

const PAGE_SIZE = 9

const STATUS_OPTIONS = [
  { label: '全部', value: '' },
  { label: '待确认', value: 'A_ToBeConfirmed' },
  { label: '已确认', value: 'B_Unpaid' },
  { label: '已驳回', value: 'D_Rejection' },
]

const STATUS_LABELS: Record<string, string> = {
  A_ToBeConfirmed: '待确认',
  B_Unpaid: '已确认',
  C_HasPay: '已确认',
  D_Rejection: '已驳回',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function money(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? `¥${parsed.toFixed(2)}` : '-'
}

function StatusTag({ status }: { status: string }) {
  const label = STATUS_LABELS[status] ?? status
  const rejected = status === 'D_Rejection'
  const pending = status === 'A_ToBeConfirmed'
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(rejected ? '$red2' : pending ? '$orange2' : '$green2') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(rejected ? '$red10' : pending ? '$orange10' : '$green10') as any}>
        {label}
      </Text>
    </YStack>
  )
}

export default function ChargingBillingPage() {
  const router = useRouter()
  const { platform } = useAuth()
  const [rows, setRows] = useState<BillRow[]>([])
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
        const body = await getBillPage({
          billingState: nextStatus || undefined,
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

  const columns: DataTableColumn<BillRow>[] = [
    {
      key: 'billingName',
      title: '账单名称',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.billingName)}
        </Text>
      ),
    },
    {
      key: 'statisticalTime',
      title: '账单月份',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.statisticalTime)}
        </Text>
      ),
    },
    {
      key: 'billStatus',
      title: '状态',
      width: 90,
      render: (row) => <StatusTag status={row.billStatus} />,
    },
    {
      key: 'electricityCharge',
      title: '电费合计',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {money(row.electricityCharge)}
        </Text>
      ),
    },
    {
      key: 'actualCharge',
      title: '实收电费',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$green10" text="right">
          {money(row.actualCharge)}
        </Text>
      ),
    },
    {
      key: 'customerconfirmername',
      title: '确认人',
      width: 120,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.customerconfirmername)}
        </Text>
      ),
    },
    {
      key: 'createTime',
      title: '创建时间',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.createTime)}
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
              pathname: '/charging/billing-detail',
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
      <PageBreadcrumb pageTitle="营账 · 账单管理" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          账单管理
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 张账单 · 数据来自 aofeine 营账平台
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
            暂无账单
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
