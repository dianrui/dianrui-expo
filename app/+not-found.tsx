import { Link, Stack } from 'expo-router'
import { Text, YStack } from 'tamagui'

import { SiteTitle } from '@/components/SiteTitle'
import { AppButton } from '@/components/ui/Button'
import { Error404Art } from '@/components/ui/Error404Art'
import { useSiteBrand } from '@/lib/brand'

/** 404 页脚与标签页：站点名称跟随登录平台（电睿营账平台 / 电睿运维平台）。 */
export default function NotFoundScreen() {
  const { siteName } = useSiteBrand()

  return (
    <>
      <SiteTitle />
      <Stack.Screen options={{ title: '页面不存在', headerShown: false }} />
      <YStack flex={1} items="center" justify="center" bg="$background" p="$6" gap="$4">
        <Text fontSize={36} fontWeight="700" color="$color" letterSpacing={-0.5}>
          页面不存在
        </Text>
        <Error404Art />
        <Text text="center" fontSize={16} color="$gray10" maxW={420}>
          抱歉，未找到您要访问的页面。
        </Text>
        <Link href="/" asChild>
          <AppButton variant="outline" size="md">
            返回首页
          </AppButton>
        </Link>
        <Text position="absolute" b={24} fontSize={13} color="$gray10">
          © {new Date().getFullYear()} {siteName}
        </Text>
      </YStack>
    </>
  )
}
