import { Text, XStack, YStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

export type KitProgressProps = {
  /** 0 - 100 */
  value: number
  /** bar height in px (default 8) */
  size?: number
  showLabel?: boolean
  /** Override the indicator color (defaults to the active brand color). */
  color?: string
}

/**
 * Ant Design `a-progress` line equivalent: a grey track with a brand-colored
 * fill that always grows **from the left edge** (参考页 `a-progress` 行为).
 *
 * 为什么不用 Tamagui `Progress`：它把指示器画成 `width: 200%` 再靠
 * `translateX(-100% + value / 2 %)` 把可见部分推到左侧，而这个平移量只要带
 * 小数（`value` 为奇数时必然出现 `.5`，例如 43% → `-78.5%`）就会在
 * RN-Web / Tamagui 的样式管线里被截成 `5%`，指示器于是右移、进度条从**右**端
 * 开始画（本页曾出现「有的从左、有的从右」）。这里改成直接设置宽度百分比 +
 * 左对齐，不经过任何 transform，Web / Android / iOS 表现一致。
 */
export function KitProgress({ value, size = 8, showLabel = false, color }: KitProgressProps) {
  const { brandColor } = useTemplateConfig()
  // 取整既避免小数百分比（同上，样式管线对带小数的百分比不安全），
  // 也保证宽度文案与条形长度一致。
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const barHeight = Math.max(4, size)

  const bar = (
    <YStack
      width="100%"
      height={barHeight}
      rounded={999}
      bg="$gray4"
      overflow="hidden"
      // 轨道内部一律左对齐，填充从左往右长
      items="flex-start"
    >
      <YStack
        height={barHeight}
        width={`${pct}%`}
        bg={(color ?? brandColor) as never}
        rounded={999}
      />
    </YStack>
  )

  if (!showLabel) {
    return <YStack width="100%">{bar}</YStack>
  }

  return (
    <XStack items="center" gap={12} width="100%">
      <YStack flex={1} minW={0}>
        {bar}
      </YStack>
      <Text fontSize={13} color="$gray10" minW={40} text="right">
        {pct}%
      </Text>
    </XStack>
  )
}
