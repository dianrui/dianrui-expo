import type { ReactNode } from 'react'
import Svg, { Circle } from 'react-native-svg'
import { YStack } from 'tamagui'

import { useThemeMode } from '@/context/ThemeContext'
import { gray } from '@/theme/colors'

export type RingProgressProps = {
  /** 百分比 0 - 100 */
  value: number
  /** 直径，参考页 `a-progress type="circle" :size="160"` */
  size?: number
  /** 环宽 */
  strokeWidth?: number
  color: string
  /** 环中心内容（参考页是「达成率数字 + 标签」） */
  children?: ReactNode
}

/**
 * 圆环进度：Ant Design `a-progress type="circle"` 的 SVG 等价物。
 *
 * 轨道与进度都用 `react-native-svg` 的 `Circle` + `strokeDasharray` 绘制，
 * 从 12 点方向顺时针推进；中心文案由调用方传入。
 */
export function RingProgress({
  value,
  size = 160,
  strokeWidth = 10,
  color,
  children,
}: RingProgressProps) {
  const { resolvedTheme } = useThemeMode()
  const track = resolvedTheme === 'dark' ? gray[700] : gray[200]
  const clamped = Math.max(0, Math.min(100, value))
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const center = size / 2

  return (
    <YStack width={size} height={size} items="center" justify="center" shrink={0}>
      <Svg width={size} height={size}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={track}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - clamped / 100)}
          transform={`rotate(-90 ${center} ${center})`}
        />
      </Svg>

      <YStack position="absolute" items="center" justify="center" gap={2}>
        {children}
      </YStack>
    </YStack>
  )
}
