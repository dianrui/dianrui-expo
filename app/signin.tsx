import { Redirect } from 'expo-router'
import { Spinner, YStack } from 'tamagui'

import { AuthLayout } from '@/components/auth/AuthLayout'
import { SignInForm } from '@/components/auth/SignInForm'
import { useAuth } from '@/context/AuthContext'

export default function SignInPage() {
  const { status } = useAuth()

  if (status === 'loading') {
    return (
      <YStack flex={1} items="center" justify="center" bg="$background">
        <Spinner size="large" color="$color" />
      </YStack>
    )
  }

  if (status === 'signedIn') {
    return <Redirect href="/" />
  }

  return (
    <AuthLayout>
      <SignInForm />
    </AuthLayout>
  )
}
