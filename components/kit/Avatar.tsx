import { Image as RNImage } from 'react-native'
import { Avatar, Text } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

export type KitAvatarProps = {
  /** image URL or require() asset id */
  src?: string | number
  /** used for the fallback initial(s) and accessibility label */
  name?: string
  /** diameter in px (default 40) */
  size?: number
}

function initialsOf(name?: string) {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return ''
  const parts = trimmed.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase()
  return `${parts[0].slice(0, 1)}${parts[parts.length - 1].slice(0, 1)}`.toUpperCase()
}

/** Tamagui `Avatar.Image` on web renders an `<img>`, so resolve `require()` ids to URLs. */
function resolveSrc(src?: string | number) {
  if (src === undefined || src === null || src === '') return undefined
  if (typeof src === 'number') {
    return RNImage.resolveAssetSource(src as never)?.uri ?? src
  }
  return src
}

/**
 * Ant Design `a-avatar` equivalent: Tamagui `Avatar` + `Avatar.Image` +
 * `Avatar.Fallback` (first character of `name`).
 */
export function KitAvatar({ src, name, size = 40 }: KitAvatarProps) {
  const { brandColor } = useTemplateConfig()
  const initial = initialsOf(name)
  const uri = resolveSrc(src)

  return (
    <Avatar circular size={size} overflow="hidden" bg="$gray3">
      {uri ? (
        <Avatar.Image src={uri as never} alt={name ?? 'avatar'} objectFit="cover" />
      ) : null}
      <Avatar.Fallback delayMs={0} items="center" justify="center" bg={brandColor as never}>
        <Text fontSize={Math.max(11, Math.round(size * 0.4))} fontWeight="600" color="#fff">
          {initial || '?'}
        </Text>
      </Avatar.Fallback>
    </Avatar>
  )
}
