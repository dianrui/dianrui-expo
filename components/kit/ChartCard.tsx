import { useState, type ReactNode } from 'react'
import { Maximize2, X } from 'lucide-react-native'
import { Modal, Pressable } from 'react-native'
import { Text, useMedia, XStack, YStack } from 'tamagui'

import { useBreakpoints } from '@/context/BreakpointsContext'
import { gray } from '@/theme/colors'

export type ChartCardProps = {
  title: string
  extra?: ReactNode
  children: ReactNode
  /** fixed content height in px (charts usually pass 300) */
  height?: number
  /**
   * 不渲染卡片头（标题 + extra）。
   *
   * 用于「卡片内容就是页面主体」的场景：标题已经交给 `PageShell` 当页面 H1，
   * 卡片再写一遍标题等于多加一层 UI 层级。
   */
  hideHeader?: boolean
  /**
   * 不渲染卡片外框（底色 / 描边 / 圆角 / 阴影）。
   *
   * 手机次级页的筛选 + 列表本身就是页面主体，外面再包一张白卡会让内容
   * 嵌两层；这种情况直接把内容铺在页面底色上。
   */
  plain?: boolean
  /**
   * 显示「全屏」按钮。默认在传了 `height`（即图表卡）时开启：
   * 手机上一个 300px 高的曲线图很难看清，全屏后图表会按屏宽重新绘制。
   */
  expandable?: boolean
}

/**
 * Ant Design `a-card` with title + extra (mirrors
 * `power-station/components/chart-card.vue`). White card, header 16/600,
 * right-aligned `extra`, content area below.
 *
 * 图表卡支持全屏查看：全屏层里重新渲染同一份 children，图表组件会按新的
 * 容器宽度重新测量并绘制，点按取值等交互照常可用。
 */
export function ChartCard({
  title,
  extra,
  children,
  height,
  hideHeader = false,
  plain = false,
  expandable,
}: ChartCardProps) {
  const media = useMedia()
  const { isPhone } = useBreakpoints()
  const compact = media['max-md']
  const pad = compact ? 16 : 20
  const [fullscreen, setFullscreen] = useState(false)
  const canExpand = expandable ?? height != null

  return (
    <>
      <YStack
        minW={0}
        {...(plain
          ? null
          : {
              bg: '$backgroundStrong' as const,
              borderWidth: 1,
              borderColor: '$borderColor' as const,
              rounded: 12,
              overflow: 'hidden' as const,
            })}
      >
        {hideHeader ? null : (
          <XStack
            items="center"
            justify="space-between"
            gap={12}
            px={pad}
            py={compact ? 12 : 16}
            borderBottomWidth={1}
            borderColor="$borderColor"
            flexWrap="wrap"
          >
            <Text fontSize={16} fontWeight="600" color="$color" flex={1} minW={0} numberOfLines={1}>
              {title}
            </Text>
            <XStack items="center" gap={8} flexWrap="wrap" minW={0} shrink={1}>
              {extra}
              {canExpand ? (
                <XStack
                  width={isPhone ? 40 : 32}
                  height={isPhone ? 40 : 32}
                  items="center"
                  justify="center"
                  rounded={8}
                  cursor="pointer"
                  hoverStyle={{ bg: '$backgroundHover' }}
                  pressStyle={{ opacity: 0.6 }}
                  onPress={() => setFullscreen(true)}
                  aria-label="全屏查看"
                >
                  <Maximize2 size={16} color={gray[500]} strokeWidth={1.75} />
                </XStack>
              ) : null}
            </XStack>
          </XStack>
        )}

        <YStack px={plain ? 0 : pad} py={plain ? 0 : pad} gap={12} minW={0} height={height}>
          {children}
        </YStack>
      </YStack>

      <Modal
        visible={fullscreen}
        animationType="fade"
        onRequestClose={() => setFullscreen(false)}
        statusBarTranslucent
      >
        <YStack flex={1} bg="$background" p={16} gap={12}>
          <XStack width="100%" items="center" justify="space-between" gap={12}>
            <Text fontSize={17} fontWeight="600" color="$color" flex={1} minW={0} numberOfLines={1}>
              {title}
            </Text>
            <Pressable
              onPress={() => setFullscreen(false)}
              aria-label="关闭全屏"
              style={{ padding: 8 }}
            >
              <X size={20} color={gray[500]} strokeWidth={2} />
            </Pressable>
          </XStack>

          <YStack flex={1} minH={0} width="100%">
            {children}
          </YStack>
        </YStack>
      </Modal>
    </>
  )
}
