import { useEffect, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppButton } from '@/components/ui/Button'
import { useIsPhone } from '@/context/BreakpointsContext'
import { getDeviceDetail, type DeviceDetail } from '@/lib/api/device'

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <XStack gap={12} py={8} borderBottomWidth={1} borderColor="$borderColor">
      <Text width={130} fontSize={13} color="$gray10">
        {label}
      </Text>
      <Text flex={1} minW={0} fontSize={13} color="$color">
        {value}
      </Text>
    </XStack>
  )
}

export default function DeviceDetailPage() {
  const router = useRouter()
  const isPhone = useIsPhone()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const [detail, setDetail] = useState<DeviceDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!id) {
        setError('缺少设备 ID')
        setLoading(false)
        return
      }
      try {
        const data = await getDeviceDetail(String(id))
        if (!cancelled) setDetail(data)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  const device = detail?.photovoltaicDeviceVO

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="设备详情" />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={13} color="$gray10">
            {display(device?.name)} · {display(device?.sn)}
          </Text>
        </YStack>
        {/* 手机端顶栏左上角就是返回键，页内不再重复一个「返回」按钮 */}
        {isPhone ? null : (
          <AppButton size="sm" variant="outline" onPress={() => router.back()}>
            返回
          </AppButton>
        )}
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
      ) : device ? (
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
            <InfoRow label="设备名称" value={display(device.name)} />
            <InfoRow label="设备 SN" value={display(device.sn)} />
            <InfoRow label="ESN" value={display(device.esnCode)} />
            <InfoRow label="所属电站" value={display(device.powerStationName)} />
            <InfoRow label="设备型号" value={display(device.modelname)} />
            <InfoRow label="告警状态" value={display(device.alarmstate)} />
            <InfoRow label="使用状态" value={display(device.usagestatus)} />
            <InfoRow label="区域" value={display(device.area ?? device.province)} />
            <InfoRow label="创建时间" value={display(device.createddate)} />
            <InfoRow label="离线时间" value={display(device.offlinetime)} />
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={8}
          >
            <Text fontSize={16} fontWeight="600" color="$color">
              设备参数
            </Text>
            {(detail?.dynamicValueVOs ?? []).length === 0 ? (
              <Text fontSize={13} color="$gray10">
                暂无扩展参数
              </Text>
            ) : (
              (detail?.dynamicValueVOs ?? []).map((item) => (
                <XStack
                  key={item.id}
                  gap={12}
                  py={7}
                  borderBottomWidth={1}
                  borderColor="$borderColor"
                >
                  <Text width={220} fontSize={12} color="$gray10" numberOfLines={1}>
                    {item.fieldId}
                  </Text>
                  <Text flex={1} fontSize={13} color="$color">
                    {display(item.value)}
                  </Text>
                </XStack>
              ))
            )}
          </YStack>
        </>
      ) : !error ? (
        <Text fontSize={13} color="$gray10">
          未找到设备
        </Text>
      ) : null}
    </YStack>
  )
}
