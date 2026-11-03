import type { ReactNode } from 'react'
import { X } from 'lucide-react-native'
import { Sheet, ScrollView, Text, XStack, YStack } from 'tamagui'

import { AppSheet } from '@/components/kit/AppSheet'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { gray } from '@/theme/colors'
import { TOUCH_HIT_SLOP } from '@/theme/layout'

export type AppDrawerProps = {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  width?: number
}

/**
 * Ant Design `a-drawer` equivalent, built from Tamagui `Sheet`
 * (`Sheet` / `Sheet.Overlay` / `Sheet.Frame`).
 *
 * The sheet frame is pinned to the right edge and spans the full viewport
 * height (Tamagui v2 Sheet only has numeric snap-point positions, so the
 * "drawer" geometry is composed with `Sheet.Frame` props instead of a
 * non-existent `position="right"` string).
 *
 * NOTE: Tamagui `Sheet` requires an animation driver in `createTamagui`;
 * see `tamagui.config.ts` (`animations`).
 */
export function AppDrawer({ open, onClose, title, children, footer, width = 400 }: AppDrawerProps) {
  const { isPhone } = useBreakpoints()

  // 手机：右侧 400px 抽屉会占满整屏且从侧边滑入，改成底部弹层更符合手势习惯。
  if (isPhone) {
    return (
      <AppSheet open={open} onClose={onClose} title={title} footer={footer}>
        {children}
      </AppSheet>
    )
  }

  return (
    // 注意：不要给 Sheet 传 zIndex。Tamagui 的 `Sheet.Overlay` 固定 zIndex 99999，
    // 而 `Sheet.Frame` 的层级取 `zIndex + 1`（默认父级 100000 + 1 = 100001）。
    // 传一个更小的值（例如 10000）会让遮罩盖住抽屉本身：整屏发灰、抽屉内容
    // 无法点击，且任意点击都落到遮罩上把抽屉关掉。
    <Sheet
      modal
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onClose()
      }}
      snapPoints={[100]}
      dismissOnOverlayPress
    >
      <Sheet.Overlay bg="rgba(0,0,0,.45)" />
      <Sheet.Frame
        disableHideBottomOverflow
        position="absolute"
        t={0}
        b={0}
        r={0}
        height="100%"
        maxH="100%"
        width={width}
        maxW="92%"
        bg="$backgroundStrong"
        borderLeftWidth={1}
        borderColor="$borderColor"
        borderTopLeftRadius={8}
        borderBottomLeftRadius={8}
        overflow="hidden"
        px={20}
        py={16}
        gap={12}
      >
        <XStack items="center" justify="space-between" gap={12}>
          <Text fontSize={16} fontWeight="600" color="$color" flex={1} numberOfLines={1}>
            {title}
          </Text>
          <XStack
            items="center"
            justify="center"
            width={36}
            height={36}
            rounded={6}
            cursor="pointer"
            hitSlop={TOUCH_HIT_SLOP}
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.6 }}
            onPress={onClose}
            aria-label="关闭"
          >
            <X size={16} color={gray[500]} strokeWidth={1.75} />
          </XStack>
        </XStack>

        <ScrollView flex={1} showsVerticalScrollIndicator={false}>
          <YStack gap={16} pb={8}>
            {children}
          </YStack>
        </ScrollView>

        {footer ? (
          <XStack justify="flex-end" items="center" gap={8} flexWrap="wrap">
            {footer}
          </XStack>
        ) : null}
      </Sheet.Frame>
    </Sheet>
  )
}
