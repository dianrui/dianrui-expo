import { useState, type ReactNode } from 'react'
import { Platform } from 'react-native'
import { Input as TInput, Text, XStack, YStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

export type AppInputSize = 'sm' | 'md'

type AppInputProps = {
  value?: string
  defaultValue?: string
  onChangeText?: (text: string) => void
  placeholder?: string
  secureTextEntry?: boolean
  disabled?: boolean
  error?: boolean
  success?: boolean
  hint?: string
  keyboardType?:
    | 'default'
    | 'email-address'
    | 'numeric'
    | 'phone-pad'
    | 'number-pad'
    | 'decimal-pad'
    | 'url'
  onSubmitEditing?: () => void
  onFocus?: () => void
  onBlur?: () => void
  maxLength?: number
  paddingLeft?: number
  paddingRight?: number
  /** AntD sizes: md = 32px tall (default), sm = 28px tall. */
  size?: AppInputSize
  /** Shows an inline clear button when the (controlled) value is non-empty. */
  allowClear?: boolean
  prefix?: ReactNode
  suffix?: ReactNode
}

const sizing = {
  sm: { height: 28, padX: 8 },
  md: { height: 32, padX: 11 },
} as const

export function AppInput({
  value,
  defaultValue,
  onChangeText,
  placeholder,
  secureTextEntry,
  disabled,
  error,
  success,
  hint,
  keyboardType = 'default',
  onSubmitEditing,
  onFocus,
  onBlur,
  maxLength,
  paddingLeft,
  paddingRight,
  size = 'md',
  allowClear,
  prefix,
  suffix,
}: AppInputProps) {
  const { brandColor } = useTemplateConfig()
  const [focused, setFocused] = useState(false)

  const dims = sizing[size]
  const padLeft = paddingLeft ?? dims.padX
  const padRight = paddingRight ?? dims.padX
  const showClear = Boolean(
    allowClear && !disabled && typeof value === 'string' && value.length > 0
  )

  const borderColor = error
    ? '$red9'
    : success
      ? '$green9'
      : focused
        ? brandColor
        : '$borderColor'

  // Tamagui drops `secureTextEntry` on web, which rendered passwords in plain
  // text. Map it onto the native `<input type="password">` attribute instead.
  const webSecureProps =
    Platform.OS === 'web' && secureTextEntry
      ? ({ type: 'password', autoComplete: 'current-password' } as const)
      : null

  return (
    <YStack gap={6} width="100%">
      <XStack
        width="100%"
        height={dims.height}
        items="center"
        gap={6}
        rounded={6}
        borderWidth={1}
        borderColor={borderColor as any}
        bg={(disabled ? '$gray3' : '$backgroundStrong') as any}
        pl={padLeft}
        pr={padRight}
        opacity={disabled ? 0.55 : 1}
        hoverStyle={{
          borderColor: (error
            ? '$red9'
            : success
              ? '$green9'
              : focused
                ? brandColor
                : '$borderColorHover') as any,
        }}
        focusWithinStyle={{ outlineWidth: 0 }}
      >
        {prefix ?? null}
        <TInput
          unstyled
          flex={1}
          minW={0}
          height="100%"
          px={0}
          py={0}
          fontSize={14}
          fontFamily="$body"
          color="$color"
          placeholderTextColor="$placeholderColor"
          outlineWidth={0}
          value={value}
          defaultValue={defaultValue}
          onChangeText={onChangeText}
          placeholder={placeholder}
          secureTextEntry={secureTextEntry}
          {...(webSecureProps as any)}
          disabled={disabled}
          keyboardType={keyboardType}
          maxLength={maxLength}
          autoCorrect={false}
          onFocus={() => {
            setFocused(true)
            onFocus?.()
          }}
          onBlur={() => {
            setFocused(false)
            onBlur?.()
          }}
          onSubmitEditing={onSubmitEditing ? () => onSubmitEditing() : undefined}
          {...(Platform.OS === 'android'
            ? { textAlignVertical: 'center' as const }
            : null)}
        />
        {suffix ?? null}
        {showClear ? (
          <XStack
            items="center"
            justify="center"
            width={16}
            height={16}
            rounded={999}
            cursor="pointer"
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.6 }}
            onPress={() => onChangeText?.('')}
            aria-label="清空"
          >
            <Text fontSize={10} lineHeight={12} color="$gray9">
              ✕
            </Text>
          </XStack>
        ) : null}
      </XStack>
      {hint ? (
        <Text
          fontSize={12}
          lineHeight={18}
          color={
            (error ? '$red9' : success ? '$green9' : '$gray10') as any
          }
        >
          {hint}
        </Text>
      ) : null}
    </YStack>
  )
}
