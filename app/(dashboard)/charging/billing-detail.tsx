import { useEffect, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import {
  getBillDetail,
  getBillPage,
  type BillDetail,
  type BillRow,
} from '@/lib/api/charging'

const STATUS_LABELS: Record<string, string> = {
  A_ToBeConfirmed: '待确认',
  B_Unpaid: '已确认',
  C_HasPay: '已确认',
  D_Rejection: '已驳回',
}

function money(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? `¥${parsed.toFixed(2)}` : '-'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <XStack gap={12} py={7} borderBottomWidth={1} borderColor="$borderColor">
      <Text width={130} fontSize={13} color="$gray10">
        {label}
      </Text>
      <Text flex={1} minW={0} fontSize={13} color="$color">
        {value}
      </Text>
    </XStack>
  )
}

export default function BillDetailPage() {
  const router = useRouter()
  const { platform } = useAuth()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const [bill, setBill] = useState<BillRow | null>(null)
  const [detail, setDetail] = useState<BillDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (platform !== 'charging') {
        setError('当前为运维平台登录态，请退出后选择“光伏营账平台”登录。')
        setLoading(false)
        return
      }
      if (!id) {
        setError('缺少账单 ID')
        setLoading(false)
        return
      }
      try {
        const [page, meta] = await Promise.all([
          getBillPage({ current: 1, pageSize: 9999 }),
          getBillDetail(String(id)).catch(() => null),
        ])
        if (cancelled) return
        const row = (page.data ?? []).find((item) => String(item.id) === String(id)) ?? null
        setBill(row)
        setDetail(meta)
        if (!row) setError('未找到该账单的金额明细')
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, platform])

  const status = bill?.billStatus ?? detail?.billStatus ?? ''
  const siteName = detail?.siteName ?? bill?.billingName ?? '-'

  const generation = [
    { key: 'tip', label: '尖电费' },
    { key: 'peak', label: '峰电费' },
    { key: 'flat', label: '平电费' },
    { key: 'valley', label: '谷电费' },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="账单详情"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            节能电费账单详情
          </Text>
          <Text fontSize={13} color="$gray10">
            {siteName} · {display(detail?.statisticalTime ?? bill?.statisticalTime)}
          </Text>
        </YStack>
        <AppButton size="sm" variant="outline" onPress={() => router.back()}>
          返回
        </AppButton>
      </XStack>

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
      ) : bill ? (
        <>
          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={2}
          >
            <Text fontSize={16} fontWeight="600" color="$color" mb={8}>
              基础信息
            </Text>
            <InfoRow label="账单名称" value={display(bill.billingName)} />
            <InfoRow label="统计月份" value={display(bill.statisticalTime)} />
            <InfoRow label="账单状态" value={STATUS_LABELS[status] ?? status} />
            <InfoRow label="生成时间" value={display(bill.createTime)} />
            <InfoRow label="确认人" value={display(bill.customerconfirmername)} />
            <InfoRow label="确认时间" value={display(bill.confirmTime ?? detail?.checkTime)} />
            <InfoRow label="用电量确认单" value={display(detail?.energyName)} />
            {bill.reasonsForRejection ? (
              <InfoRow label="驳回原因" value={String(bill.reasonsForRejection)} />
            ) : null}
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={12}
          >
            <Text fontSize={16} fontWeight="600" color="$color">
              电费构成
            </Text>
            <XStack flexWrap="wrap" gap={12}>
              {generation.map((item) => {
                const value =
                  item.key === 'tip'
                    ? bill.electricityChargeTip
                    : item.key === 'peak'
                      ? bill.electricityChargePeak
                      : item.key === 'flat'
                        ? bill.electricityChargeFlat
                        : bill.electricityChargeValley
                return (
                  <YStack
                    key={item.key}
                    flex={1}
                    minW={150}
                    rounded={12}
                    borderWidth={1}
                    borderColor="$borderColor"
                    p={14}
                    gap={4}
                  >
                    <Text fontSize={12} color="$gray10">
                      {item.label}
                    </Text>
                    <Text fontSize={20} fontWeight="700" color="$color">
                      {money(value)}
                    </Text>
                  </YStack>
                )
              })}
            </XStack>
            <InfoRow label="电费合计" value={money(bill.electricityCharge)} />
            <InfoRow label="优惠合计" value={money(bill.discountChargeSum)} />
            <InfoRow label="节省电费" value={money(bill.saveElectricitySum)} />
            <InfoRow label="实收电费" value={money(bill.actualCharge)} />
          </YStack>
        </>
      ) : !error ? (
        <Text fontSize={13} color="$gray10">
          未找到该账单
        </Text>
      ) : null}
    </YStack>
  )
}
