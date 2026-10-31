import type { ReactNode } from 'react'
import { X } from 'lucide-react-native'
import { Sheet, ScrollView, Text, XStack, YStack } from 'tamagui'

import { gray } from '@/theme/colors'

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
  return (
    <Sheet
      modal
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onClose()
      }}
      snapPoints={[100]}
      dismissOnOverlayPress
      zIndex={10000}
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
            width={28}
            height={28}
            rounded={6}
            cursor="pointer"
            hoverStyle={{ bg: '$backgroundHover' }}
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
