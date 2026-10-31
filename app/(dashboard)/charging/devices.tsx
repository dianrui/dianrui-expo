import { Text, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { useAuth } from '@/context/AuthContext'
import DeviceListPage from '@/app/(dashboard)/oam/device'

export default function ChargingDevicesPage() {
  const { platform } = useAuth()

  if (platform !== 'charging') {
    return (
      <YStack gap={20} width="100%">
        <PageBreadcrumb pageTitle="营账 · 设备列表" />
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
        >
          <Text fontSize={14} color="$gray10">
            当前为运维平台登录态，请退出后选择“光伏营账平台”登录。
          </Text>
        </YStack>
      </YStack>
    )
  }

  return <DeviceListPage />
}
