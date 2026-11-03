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

/**
 * Tamagui 的 `RadioGroup.Item` 自带各交互态的背景色：`hoverStyle` 用
 * `$backgroundHover`、`focusStyle` 用 `$backgroundHover`、`pressStyle` 用
 * `$backgroundFocus`。选中态把整个圆盘填成品牌色，这些框架级的背景会在
 * hover / focus 时把它覆盖掉，于是刚点完（圆点持有焦点）会变成“品牌色描边 +
 * 灰色空心”的怪样式，要等点到别处失焦才恢复正常。
 *
 * 因此每个交互态都必须重新声明背景：选中就保持品牌色，未选中保持白底，
 * 只让描边跟随状态变化。`focused` 用于保留原有的焦点描边（未选中也显示品牌色）。
 */
function radioStateStyle(active: boolean, brandColor: string, focused = false) {
  return {
    borderColor: (active || focused ? brandColor : '$borderColorHover') as any,
    bg: (active ? brandColor : '$backgroundStrong') as any,
  }
}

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
  const stateStyle = radioStateStyle(checked, brandColor)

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
          hoverStyle={stateStyle}
          focusStyle={{ ...radioStateStyle(checked, brandColor, true), outlineWidth: 0 }}
          pressStyle={stateStyle}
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
          /** `horizontal` radios sit in a form row, so match the 32px input box
           *  height and centre the options inside it — the label column aligns
           *  its own 22px line box to that same centre (pt 5 + 11 = 16). */
          minH={orientation === 'horizontal' ? 32 : undefined}
          items={orientation === 'horizontal' ? 'center' : 'flex-start'}
          gap={orientation === 'horizontal' ? 16 : 8}
          flexWrap="wrap"
          width="100%"
        >
          {options.map((option) => {
            const active = (value ?? '') === option.value
            const itemDisabled = disabled || option.disabled
            const stateStyle = radioStateStyle(active, brandColor)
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
                    : (event) => {
                        // Tamagui mirrors every item into a hidden `<input>` and
                        // re-dispatches a synthetic click on it whenever `checked`
                        // flips. That click bubbles into this row handler and used
                        // to re-select the *previous* option, cancelling every user
                        // click (the radio could not be changed). Ignore it.
                        const target =
                          (event as any)?.target ?? (event as any)?.nativeEvent?.target
                        if ((target as { tagName?: string } | undefined)?.tagName === 'INPUT') {
                          return
                        }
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
                  hoverStyle={stateStyle}
                  focusStyle={{ ...radioStateStyle(active, brandColor, true), outlineWidth: 0 }}
                  pressStyle={stateStyle}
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
                  lineHeight={20}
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
