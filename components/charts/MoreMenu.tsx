import { useState } from 'react'
import { Ellipsis } from 'lucide-react-native'
import { Popover, Text, XStack, YStack } from 'tamagui'

import { gray } from '@/theme/colors'

const ITEMS = ['View More', 'Delete']

/**
 * Overflow menu built on Tamagui `Popover` (`Popover.Trigger` /
 * `Popover.Content`) instead of a hand-rolled absolutely-positioned panel.
 * Popover portals, so it is never clipped by a card's `overflow: hidden`.
 */
export function MoreMenu() {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen} placement="bottom-end" allowFlip>
      <Popover.Trigger asChild>
        <XStack
          width={28}
          height={28}
          items="center"
          justify="center"
          rounded={6}
          cursor="pointer"
          hoverStyle={{ bg: '$backgroundHover' }}
          pressStyle={{ opacity: 0.6 }}
          focusStyle={{ outlineWidth: 0 }}
          aria-label="更多操作"
        >
          <Ellipsis size={20} color={gray[600]} strokeWidth={1.75} />
        </XStack>
      </Popover.Trigger>

      <Popover.Content
        width={140}
        p={4}
        rounded={8}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        elevation={8}
        z={100000}
        enterStyle={{ opacity: 0, y: -4 }}
        exitStyle={{ opacity: 0, y: -4 }}
      >
        <YStack gap={2}>
          {ITEMS.map((item) => (
            <XStack
              key={item}
              px="$3"
              py="$2"
              rounded={6}
              cursor="pointer"
              hoverStyle={{ bg: '$backgroundHover' }}
              onPress={() => setOpen(false)}
            >
              <Text fontSize={14} color="$gray10">
                {item}
              </Text>
            </XStack>
          ))}
        </YStack>
      </Popover.Content>
    </Popover>
  )
}
