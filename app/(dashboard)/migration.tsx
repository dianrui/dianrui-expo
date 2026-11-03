import { useLocalSearchParams, useRouter } from 'expo-router'
import { Text, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppButton } from '@/components/ui/Button'
import { useIsPhone } from '@/context/BreakpointsContext'

export default function MigrationPlaceholderPage() {
  const router = useRouter()
  const isPhone = useIsPhone()
  const { source, title } = useLocalSearchParams<{ source?: string; title?: string }>()

  return (
    <YStack gap={20} width="100%">
      {/* 手机端不显示面包屑（页面标题在卡片里已经有了） */}
      {isPhone ? null : <PageBreadcrumb pageTitle={title ?? '迁移中'} />}

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={32}
        items="center"
        gap={12}
      >
        <Text fontSize={20} fontWeight="700" color="$color">
          {title ?? '该页面'} · 迁移中
        </Text>
        <Text fontSize={13} color="$gray10" text="center">
          该页面尚未迁移到当前客户端，菜单结构已按运维平台对齐。
        </Text>
        {source ? (
          <Text fontSize={12} color="$gray9" text="center">
            源路由:{source}
          </Text>
        ) : null}
        <AppButton size="sm" variant="outline" onPress={() => router.back()}>
          返回
        </AppButton>
      </YStack>
    </YStack>
  )
}
