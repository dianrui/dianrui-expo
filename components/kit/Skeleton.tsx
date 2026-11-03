import { useEffect, useRef, type ReactNode } from 'react'
import { Animated, type StyleProp, type ViewStyle } from 'react-native'
import { YStack, XStack } from 'tamagui'

import { useThemeMode } from '@/context/ThemeContext'
import { gray } from '@/theme/colors'

/**
 * 骨架屏：一个容器只跑一条透明度动画（不是每个色块各跑一条），
 * 避免长列表首次加载时同时挂几十个 animation。
 */
export function Skeleton({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const opacity = useRef(new Animated.Value(0.5)).current

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 620, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 620, useNativeDriver: true }),
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [opacity])

  return <Animated.View style={[{ opacity }, style]}>{children}</Animated.View>
}

/** 单个占位色块：宽高按行内容给，圆角 6 更接近文字行的观感。 */
export function SkeletonBlock({
  width,
  height = 12,
  rounded = 6,
}: {
  width?: number | `${number}%`
  height?: number
  rounded?: number
}) {
  const { resolvedTheme } = useThemeMode()
  const color = resolvedTheme === 'dark' ? gray[800] : gray[200]

  return (
    <YStack
      width={width ?? '100%'}
      height={height}
      rounded={rounded}
      style={{ backgroundColor: color }}
    />
  )
}

/**
 * 列表卡骨架：与 `DataTable` 手机卡片同构（标题行 + 两列副信息 + 操作行），
 * 加载完成后不会跳版。
 */
export function ListCardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Skeleton>
      <YStack width="100%" gap={10}>
        {Array.from({ length: rows }).map((_, index) => (
          <YStack
            key={index}
            width="100%"
            gap={12}
            p={14}
            rounded={12}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
          >
            <XStack items="center" justify="space-between" gap={12}>
              <SkeletonBlock width="52%" height={16} />
              <SkeletonBlock width={56} height={20} rounded={999} />
            </XStack>
            <XStack gap={14}>
              <YStack flex={1} gap={6}>
                <SkeletonBlock width={48} height={10} />
                <SkeletonBlock width="72%" height={13} />
              </YStack>
              <YStack flex={1} gap={6}>
                <SkeletonBlock width={48} height={10} />
                <SkeletonBlock width="64%" height={13} />
              </YStack>
            </XStack>
          </YStack>
        ))}
      </YStack>
    </Skeleton>
  )
}

/** 桌面表格骨架：表头一行 + 若干行等宽格子。 */
export function TableSkeleton({ rows = 5, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <Skeleton>
      <YStack width="100%">
        <XStack width="100%" gap={12} py={12} borderBottomWidth={1} borderColor="$borderColor">
          {Array.from({ length: columns }).map((_, index) => (
            <YStack key={index} flex={1}>
              <SkeletonBlock height={12} />
            </YStack>
          ))}
        </XStack>
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <XStack
            key={rowIndex}
            width="100%"
            gap={12}
            py={14}
            borderBottomWidth={1}
            borderColor="$borderColor"
          >
            {Array.from({ length: columns }).map((_, cellIndex) => (
              <YStack key={cellIndex} flex={1}>
                <SkeletonBlock height={12} />
              </YStack>
            ))}
          </XStack>
        ))}
      </YStack>
    </Skeleton>
  )
}

/**
 * 卡片组骨架：用于「看板 / 卡片列表」首屏加载。
 * 替代整页转圈，加载完成后不会跳版。
 */
export function CardsSkeleton({ rows = 2, height = 88 }: { rows?: number; height?: number }) {
  return (
    <Skeleton>
      <YStack width="100%" gap={10}>
        {Array.from({ length: rows }).map((_, index) => (
          <YStack
            key={index}
            width="100%"
            height={height}
            rounded={12}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={14}
            gap={10}
            justify="center"
          >
            <SkeletonBlock width="42%" height={15} />
            <SkeletonBlock width="76%" height={12} />
          </YStack>
        ))}
      </YStack>
    </Skeleton>
  )
}
