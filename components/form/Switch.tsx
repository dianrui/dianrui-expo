import { useState } from 'react'
import { Switch as TSwitch, Text, XStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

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

  const trackOn = color === 'blue' ? brandColor : '$gray9'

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
        width={44}
        height={24}
        minH={24}
        rounded={999}
        p={2}
        bg={(isChecked ? trackOn : '$gray5') as any}
        hoverStyle={{ opacity: disabled ? 1 : 0.92 }}
        focusStyle={{ outlineWidth: 0 }}
      >
        <TSwitch.Thumb
          width={20}
          height={20}
          rounded={999}
          bg="$backgroundStrong"
          elevation={1}
        />
      </TSwitch>

      <Text fontSize={14} fontWeight="500" color="$gray11">
        {label}
      </Text>
    </XStack>
  )
}
