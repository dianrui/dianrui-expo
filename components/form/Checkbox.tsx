import { Checkbox as TCheckbox, Label, Text, XStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

/** Fixed white glyph for the checked state on top of the brand color. */
const ON_BRAND = '#fff'

type CheckboxProps = {
  label?: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

export function Checkbox({ label, checked, onChange, disabled }: CheckboxProps) {
  const { brandColor } = useTemplateConfig()

  return (
    <XStack
      items="center"
      gap={8}
      self="flex-start"
      opacity={disabled ? 0.55 : 1}
      cursor={disabled ? 'not-allowed' : 'pointer'}
      onPress={disabled ? undefined : () => onChange(!checked)}
      hoverStyle={disabled ? undefined : { opacity: 0.9 }}
    >
      <TCheckbox
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
        disabled={disabled}
        width={18}
        height={18}
        rounded={4}
        borderWidth={1}
        borderColor={(checked ? brandColor : '$borderColor') as any}
        bg={(checked ? brandColor : '$backgroundStrong') as any}
        pointerEvents="none"
        focusStyle={{ borderColor: brandColor as any, outlineWidth: 0 }}
      >
        <TCheckbox.Indicator
          items="center"
          justify="center"
          width={16}
          height={16}
          rounded={3}
        >
          <Text fontSize={11} lineHeight={13} fontWeight="700" color={ON_BRAND}>
            ✓
          </Text>
        </TCheckbox.Indicator>
      </TCheckbox>

      {label ? (
        <Label unstyled fontSize={14} fontWeight="500" color="$color" pointerEvents="none">
          {label}
        </Label>
      ) : null}
    </XStack>
  )
}
