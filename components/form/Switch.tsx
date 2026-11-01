import { useState } from 'react'
import { Switch as TSwitch, Text, XStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'

/** Track / thumb geometry (px). Travel keeps the thumb inside the 2px padding. */
const TRACK_WIDTH = 44
const TRACK_HEIGHT = 24
const TRACK_PADDING = 2
const THUMB_SIZE = 20
const THUMB_TRAVEL = TRACK_WIDTH - TRACK_PADDING * 2 - THUMB_SIZE

type SwitchProps = {
  label: string
  defaultChecked?: boolean
  /** Optional controlled value; keeps `defaultChecked` behaviour when omitted. */
  checked?: boolean
  disabled?: boolean
  color?: 'blue' | 'gray'
  onChange?: (checked: boolean) => void
}

export function Switch({
  label,
  defaultChecked = false,
  checked,
  disabled,
  color = 'blue',
  onChange,
}: SwitchProps) {
  const [internal, setInternal] = useState(defaultChecked)
  const { brandColor } = useTemplateConfig()

  const isChecked = checked ?? internal

  const activeColor = color === 'blue' ? brandColor : gray[600]

  return (
    <XStack
      items="center"
      gap={8}
      self="flex-start"
      opacity={disabled ? 0.55 : 1}
      cursor={disabled ? 'not-allowed' : 'pointer'}
    >
      <TSwitch
        checked={isChecked}
        onCheckedChange={(next) => {
          if (checked === undefined) setInternal(next)
          onChange?.(next)
        }}
        disabled={disabled}
        width={TRACK_WIDTH}
        height={TRACK_HEIGHT}
        minH={TRACK_HEIGHT}
        rounded={999}
        p={TRACK_PADDING}
        bg={(isChecked ? activeColor : '$gray5') as any}
        // Tamagui's checked state paints `$backgroundActive` after our `bg`;
        // force the brand track back through `activeStyle` (spread last).
        activeStyle={{ backgroundColor: activeColor }}
        hoverStyle={{ opacity: disabled ? 1 : 0.92 }}
        focusStyle={{ outlineWidth: 0 }}
      >
        <TSwitch.Thumb
          width={THUMB_SIZE}
          height={THUMB_SIZE}
          rounded={999}
          bg="$backgroundStrong"
          elevation={1}
          // Tamagui computes the offset from a layout measurement that is 0 on
          // web, leaving the thumb parked on the left; drive it explicitly.
          x={isChecked ? THUMB_TRAVEL : 0}
        />
      </TSwitch>

      <Text fontSize={14} fontWeight="500" color="$gray11">
        {label}
      </Text>
    </XStack>
  )
}
