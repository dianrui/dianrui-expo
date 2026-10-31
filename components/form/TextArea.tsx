import { Text, TextArea as TTextArea, YStack } from 'tamagui'

import { webFieldOutlineReset } from '@/components/form/fieldStyle'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

type AppTextAreaProps = {
  value?: string
  onChangeText?: (text: string) => void
  placeholder?: string
  disabled?: boolean
  error?: boolean
  hint?: string
  numberOfLines?: number
  /** Minimum height in px (default 88). */
  minH?: number
  /**
   * Let the textarea follow `numberOfLines` instead of an explicit height,
   * keeping `minH` as the lower bound.
   */
  autoRows?: boolean
}

export function AppTextArea({
  value,
  onChangeText,
  placeholder = 'Enter your message',
  disabled,
  error,
  hint,
  numberOfLines = 4,
  minH = 88,
  autoRows,
}: AppTextAreaProps) {
  const { brandColor } = useTemplateConfig()

  const rowsHeight = numberOfLines * 22 + 16
  const height = autoRows ? undefined : Math.max(minH, rowsHeight)

  return (
    <YStack gap={6} width="100%">
      <TTextArea
        unstyled
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        disabled={disabled}
        numberOfLines={numberOfLines}
        width="100%"
        minH={minH}
        {...(height != null ? { height } : null)}
        rounded={6}
        borderWidth={1}
        borderColor={(error ? '$red9' : '$borderColor') as any}
        bg={(disabled ? '$gray3' : '$backgroundStrong') as any}
        color="$color"
        placeholderTextColor="$placeholderColor"
        fontFamily="$body"
        fontSize={14}
        lineHeight={22}
        px={11}
        py={8}
        outlineWidth={0}
        {...(webFieldOutlineReset as any)}
        opacity={disabled ? 0.55 : 1}
        hoverStyle={{
          borderColor: (error ? '$red9' : '$borderColorHover') as any,
        }}
        focusStyle={{
          borderColor: (error ? '$red9' : brandColor) as any,
          outlineWidth: 0,
        }}
      />
      {hint ? (
        <Text fontSize={12} lineHeight={18} color={(error ? '$red9' : '$gray10') as any}>
          {hint}
        </Text>
      ) : null}
    </YStack>
  )
}
