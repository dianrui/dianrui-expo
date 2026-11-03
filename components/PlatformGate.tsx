import type { ReactNode } from 'react'
import { Text, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { useAuth } from '@/context/AuthContext'
import { PLATFORM_LABELS } from '@/lib/brand'

export function PlatformGate({
  children,
  platform,
  title,
}: {
  children: ReactNode
  platform: 'charging' | 'oam'
  title: string
}) {
  const auth = useAuth()

  if (auth.platform !== platform) {
    const label = PLATFORM_LABELS[platform]
    return (
      <YStack gap={20} width="100%">
        <PageBreadcrumb pageTitle={title} />
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
        >
          <Text fontSize={14} color="$gray10">
            当前为{PLATFORM_LABELS[auth.platform]}登录态，请退出后选择“{label}”登录。
          </Text>
        </YStack>
      </YStack>
    )
  }

  return <>{children}</>
}
