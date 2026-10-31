import { Redirect } from 'expo-router'
import { Spinner, YStack } from 'tamagui'

import { useAuth } from '@/context/AuthContext'
import { AppLayout } from '@/layout/AppLayout'

export default function DashboardLayout() {
  const { status } = useAuth()

  if (status === 'loading') {
    return (
      <YStack flex={1} items="center" justify="center" bg="$background">
        <Spinner size="large" color="$color" />
      </YStack>
    )
  }

  if (status === 'signedOut') {
    return <Redirect href="/signin" />
  }

  return <AppLayout />
}
