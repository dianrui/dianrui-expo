import type { ImageSource } from 'expo-image'
import { Image as RNImage } from 'react-native'
import { Avatar as TAvatar, XStack, YStack } from 'tamagui'

import { useThemeMode } from '@/context/ThemeContext'
import { success, warning } from '@/theme/colors'

type AvatarSize = 'xsmall' | 'small' | 'medium' | 'large' | 'xlarge' | 'xxlarge'
type AvatarStatus = 'online' | 'offline' | 'busy' | 'none'

type AvatarProps = {
  source: ImageSource
  alt?: string
  size?: AvatarSize
  status?: AvatarStatus
}

const sizes: Record<AvatarSize, number> = {
  xsmall: 24,
  small: 32,
  medium: 40,
  large: 48,
  xlarge: 56,
  xxlarge: 64,
}

const statusSizes: Record<AvatarSize, number> = {
  xsmall: 6,
  small: 8,
  medium: 10,
  large: 12,
  xlarge: 14,
  xxlarge: 16,
}

const statusColors: Record<Exclude<AvatarStatus, 'none'>, string> = {
  online: success[500],
  offline: '#f97066',
  busy: warning[500],
}

function resolveSource(source: ImageSource): string | number | undefined {
  if (typeof source === 'string' || typeof source === 'number') {
    const resolved = RNImage.resolveAssetSource(source as never)
    return resolved?.uri ?? (source as string | number)
  }
  return source?.uri
}

/**
 * Legacy avatar API (image + status dot), re-implemented with Tamagui
 * `Avatar` / `Avatar.Image` / `Avatar.Fallback`.
 */
export function Avatar({ source, alt = 'User Avatar', size = 'medium', status = 'none' }: AvatarProps) {
  const dim = sizes[size]
  const src = resolveSource(source)
  const { resolvedTheme } = useThemeMode()
  const dotBorder = resolvedTheme === 'dark' ? '$gray12' : '$backgroundStrong'

  return (
    <YStack position="relative" width={dim} height={dim}>
      <TAvatar circular size={dim} overflow="hidden" bg="$gray3">
        {src ? (
          <TAvatar.Image src={src as never} alt={alt} objectFit="cover" />
        ) : null}
        <TAvatar.Fallback delayMs={0} items="center" justify="center" bg="$gray4">
          <XStack />
        </TAvatar.Fallback>
      </TAvatar>
      {status !== 'none' ? (
        <YStack
          position="absolute"
          r={0}
          b={0}
          width={statusSizes[size]}
          height={statusSizes[size]}
          rounded={999}
          bg={statusColors[status] as never}
          borderWidth={1.5}
          borderColor={dotBorder as never}
        />
      ) : null}
    </YStack>
  )
}
