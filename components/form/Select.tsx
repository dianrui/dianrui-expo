import { useState } from 'react'
import { ChevronDown, X } from 'lucide-react-native'
import { Adapt, Select as TSelect, Sheet, Text, XStack, YStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'

export type SelectOption = { value: string; label: string }

export type AppSelectSize = 'sm' | 'md'

type AppSelectProps = {
  options: SelectOption[]
  placeholder?: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  /** Renders an inline clear button while a value is selected. */
  allowClear?: boolean
  size?: AppSelectSize
  disabled?: boolean
}

const sizing = {
  sm: { height: 28, padX: 8, clearOffset: 24 },
  md: { height: 32, padX: 11, clearOffset: 28 },
} as const

export function AppSelect({
  options,
  placeholder = '请选择',
  value,
  defaultValue = '',
  onChange,
  allowClear,
  size = 'md',
  disabled,
}: AppSelectProps) {
  const { brandColor } = useTemplateConfig()
  const [open, setOpen] = useState(false)
  const [internal, setInternal] = useState(defaultValue)

  const current = value ?? internal
  const dims = sizing[size]
  const showClear = Boolean(allowClear && !disabled && current.length > 0)

  const handleChange = (next: string) => {
    setInternal(next)
    onChange?.(next)
  }

  return (
    <YStack width="100%" position="relative">
      <TSelect
        value={current}
        onValueChange={handleChange}
        open={open}
        onOpenChange={setOpen}
        renderValue={(next) =>
          options.find((option) => option.value === next)?.label ?? next
        }
      >
        <TSelect.Trigger
          width="100%"
          height={dims.height}
          minH={dims.height}
          rounded={6}
          borderWidth={1}
          borderColor={(open ? brandColor : '$borderColor') as any}
          bg="$backgroundStrong"
          px={dims.padX}
          py={0}
          disabled={disabled}
          opacity={disabled ? 0.55 : 1}
          cursor={disabled ? 'not-allowed' : 'pointer'}
          iconAfter={<ChevronDown size={12} color={gray[500]} strokeWidth={1.75} />}
          hoverStyle={{
            bg: '$backgroundStrong',
            borderColor: (open ? brandColor : '$borderColorHover') as any,
          }}
          focusStyle={{ borderColor: brandColor as any, outlineWidth: 0 }}
        >
          <TSelect.Value
            placeholder={placeholder}
            fontSize={14}
            numberOfLines={1}
            color="$color"
          />
        </TSelect.Trigger>

        <Adapt when="sm" platform="touch">
          <Sheet modal dismissOnSnapToBottom>
            <Sheet.Frame>
              <Sheet.ScrollView>
                <Adapt.Contents />
              </Sheet.ScrollView>
            </Sheet.Frame>
            <Sheet.Overlay />
          </Sheet>
        </Adapt>

        <TSelect.Content>
          <TSelect.Viewport minW={200}>
            {options.map((option, index) => (
              <TSelect.Item
                key={option.value}
                value={option.value}
                index={index}
                py={8}
                px={10}
                rounded={4}
                cursor="pointer"
                focusStyle={{ bg: '$accentBackground' }}
              >
                <TSelect.ItemText fontSize={14}>{option.label}</TSelect.ItemText>
              </TSelect.Item>
            ))}
          </TSelect.Viewport>
        </TSelect.Content>
      </TSelect>

      {showClear ? (
        <XStack
          position="absolute"
          r={dims.clearOffset}
          t={0}
          b={0}
          items="center"
          justify="center"
          onPress={() => handleChange('')}
          cursor="pointer"
          aria-label="清空"
          hoverStyle={{ opacity: 0.7 }}
          pressStyle={{ opacity: 0.5 }}
        >
          <X size={12} color={gray[500]} strokeWidth={2} />
        </XStack>
      ) : null}
    </YStack>
  )
}
