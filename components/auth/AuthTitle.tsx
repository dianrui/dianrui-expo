import { useWindowDimensions } from 'react-native'
import { Text, YStack } from 'tamagui'

type AuthTitleProps = {
  title: string
  subtitle: string
}

/**
 * Vben `auth-title.vue`: bold heading + muted description, centered column on
 * small screens. Title 30/36 on phones and 36/40 from `lg` up, description 14.
 */
export function AuthTitle({ title, subtitle }: AuthTitleProps) {
  const { width } = useWindowDimensions()
  const large = width >= 1024

  return (
    <YStack width="100%" mb={28} gap={12}>
      <Text
        fontSize={large ? 36 : 30}
        lineHeight={large ? 40 : 36}
        fontWeight="700"
        letterSpacing={-0.5}
        color="$color"
      >
        {title}
      </Text>
      <Text fontSize={14} lineHeight={22} color="$gray10">
        {subtitle}
      </Text>
    </YStack>
  )
}
