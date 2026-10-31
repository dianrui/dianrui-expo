import type { ReactNode } from 'react'
import {
  Label,
  RadioGroup as TRadioGroup,
  Text,
  XStack,
  YStack,
} from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

/** Fixed white dot for the checked state on top of the brand color. */
const ON_BRAND = '#fff'

export type RadioOption = { value: string; label: ReactNode; disabled?: boolean }

type RadioProps = {
  label: string
  checked: boolean
  onChange: () => void
  disabled?: boolean
}

/**
 * Standalone radio item (backwards compatible). Each item carries its own
 * RadioGroup so it can be dropped anywhere a single radio was used before.
 */
export function Radio({ label, checked, onChange, disabled }: RadioProps) {
  const { brandColor } = useTemplateConfig()

  return (
    <TRadioGroup
      value={checked ? 'on' : 'off'}
      onValueChange={() => onChange()}
      disabled={disabled}
    >
      <XStack
        items="center"
        gap={8}
        self="flex-start"
        opacity={disabled ? 0.55 : 1}
        cursor={disabled ? 'not-allowed' : 'pointer'}
      >
        <TRadioGroup.Item
          value="on"
          width={20}
          height={20}
          rounded={999}
          borderWidth={1.25}
          borderColor={(checked ? brandColor : '$borderColor') as any}
          bg={(checked ? brandColor : '$backgroundStrong') as any}
          hoverStyle={{
            borderColor: (checked ? brandColor : '$borderColorHover') as any,
            bg: (checked ? brandColor : '$backgroundStrong') as any,
          }}
          focusStyle={{ borderColor: brandColor as any, outlineWidth: 0 }}
        >
          <TRadioGroup.Indicator
            width={8}
            height={8}
            rounded={999}
            bg={ON_BRAND}
          />
        </TRadioGroup.Item>
        <Text
          fontSize={14}
          fontWeight="500"
          color={disabled ? '$gray8' : '$gray11'}
        >
          {label}
        </Text>
      </XStack>
    </TRadioGroup>
  )
}

type RadioGroupFieldProps = {
  label?: string
  options: RadioOption[]
  value?: string
  onChange: (value: string) => void
  disabled?: boolean
  /** default vertical, matching an AntD vertical radio group. */
  orientation?: 'horizontal' | 'vertical'
}

/**
 * AntD `a-radio-group` equivalent: one RadioGroup, N items.
 * Additive API — the standalone `Radio` above stays untouched.
 */
export function RadioGroupField({
  label,
  options,
  value,
  onChange,
  disabled,
  orientation = 'vertical',
}: RadioGroupFieldProps) {
  const { brandColor } = useTemplateConfig()

  return (
    <YStack gap={6} width="100%">
      {label ? (
        <Label unstyled fontSize={14} fontWeight="500" color="$color">
          {label}
        </Label>
      ) : null}
      <TRadioGroup
        value={value ?? ''}
        onValueChange={onChange}
        disabled={disabled}
        orientation={orientation}
      >
        <YStack
          flexDirection={orientation === 'horizontal' ? 'row' : 'column'}
          gap={8}
          flexWrap="wrap"
          width="100%"
        >
          {options.map((option) => {
            const active = (value ?? '') === option.value
            const itemDisabled = disabled || option.disabled
            return (
              <XStack
                key={option.value}
                items="center"
                gap={8}
                self={orientation === 'horizontal' ? undefined : 'flex-start'}
                opacity={itemDisabled ? 0.55 : 1}
                cursor={itemDisabled ? 'not-allowed' : 'pointer'}
                onPress={
                  itemDisabled
                    ? undefined
                    : () => {
                        if (!active) onChange(option.value)
                      }
                }
              >
                <TRadioGroup.Item
                  value={option.value}
                  disabled={itemDisabled}
                  width={20}
                  height={20}
                  rounded={999}
                  borderWidth={1.25}
                  borderColor={(active ? brandColor : '$borderColor') as any}
                  bg={(active ? brandColor : '$backgroundStrong') as any}
                  hoverStyle={{
                    borderColor: (active ? brandColor : '$borderColorHover') as any,
                    bg: (active ? brandColor : '$backgroundStrong') as any,
                  }}
                  focusStyle={{ borderColor: brandColor as any, outlineWidth: 0 }}
                >
                  <TRadioGroup.Indicator
                    width={8}
                    height={8}
                    rounded={999}
                    bg={ON_BRAND}
                  />
                </TRadioGroup.Item>
                <Text
                  fontSize={14}
                  fontWeight="500"
                  color={itemDisabled ? '$gray8' : '$gray11'}
                >
                  {option.label}
                </Text>
              </XStack>
            )
          })}
        </YStack>
      </TRadioGroup>
    </YStack>
  )
}
