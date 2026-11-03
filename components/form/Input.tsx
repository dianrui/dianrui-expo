import { useState, type ReactNode } from 'react'
import { X } from 'lucide-react-native'
import { Platform } from 'react-native'
import { Input as TInput, Text, XStack, YStack } from 'tamagui'

import { webFieldOutlineReset } from '@/components/form/fieldStyle'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'
import { TOUCH_HIT_SLOP, touchHeight } from '@/theme/layout'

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
  /** 透传底层输入框的 ref（用于「下一项」聚焦） */
  inputRef?: React.Ref<{ focus: () => void }>
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'
  autoCorrect?: boolean
  autoComplete?: 'off' | 'username' | 'password' | 'current-password' | 'tel' | 'name' | 'email'
  returnKeyType?: 'done' | 'next' | 'go' | 'search' | 'send'
}

const sizing = {
  sm: { height: 28, padX: 8 },
  md: { height: 32, padX: 11 },
} as const

/** Space between the field edge and an adornment, and around the clear button. */
const ADORNMENT_GAP = 6
const CLEAR_SIZE = 16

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
  inputRef,
  autoCapitalize,
  autoCorrect,
  autoComplete,
  returnKeyType,
}: AppInputProps) {
  const { brandColor } = useTemplateConfig()
  const { isPhone } = useBreakpoints()
  const [focused, setFocused] = useState(false)
  // Adornments are overlays now that the Tamagui Input owns the border, so the
  // field re-pads itself by their measured width to keep text clear of them.
  const [prefixWidth, setPrefixWidth] = useState(0)
  const [suffixWidth, setSuffixWidth] = useState(0)

  const dims = sizing[size]
  // 手机统一 44px 高；字号在手机 Web 上不低于 16px，否则 iOS Safari 聚焦时会
  // 自动放大整页且退出后不还原。
  const controlHeight = touchHeight(dims.height, isPhone)
  const fontSize = Platform.OS === 'web' && isPhone ? 16 : isPhone ? 15 : 14
  const padLeft = paddingLeft ?? dims.padX
  const padRight = paddingRight ?? dims.padX
  const showClear = Boolean(
    allowClear && !disabled && typeof value === 'string' && value.length > 0
  )

  const clearGap = showClear ? CLEAR_SIZE + ADORNMENT_GAP : 0
  const fieldPadLeft = padLeft + (prefix ? prefixWidth + ADORNMENT_GAP : 0)
  const fieldPadRight =
    padRight + (suffix ? suffixWidth + ADORNMENT_GAP : 0) + clearGap

  const borderColor = error
    ? '$red9'
    : success
      ? '$green9'
      : focused
        ? brandColor
        : '$borderColor'
  const focusBorderColor = error ? '$red9' : success ? '$green9' : brandColor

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
        height={controlHeight}
        items="center"
        position="relative"
        opacity={disabled ? 0.55 : 1}
      >
        <TInput
        ref={inputRef as never}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        returnKeyType={returnKeyType}
          unstyled
          width="100%"
          minW={0}
          height={controlHeight}
          px={0}
          py={0}
          pl={fieldPadLeft}
          pr={fieldPadRight}
          rounded={6}
          borderWidth={1}
          borderColor={borderColor as any}
          bg={(disabled ? '$gray3' : '$backgroundStrong') as any}
          fontSize={fontSize}
          fontFamily="$body"
          color="$color"
          placeholderTextColor="$placeholderColor"
          outlineWidth={0}
          {...(webFieldOutlineReset as any)}
          hoverStyle={{
            borderColor: (error
              ? '$red9'
              : success
                ? '$green9'
                : focused
                  ? brandColor
                  : '$borderColorHover') as any,
          }}
          focusStyle={{ borderColor: focusBorderColor as any }}
          value={value}
          defaultValue={defaultValue}
          onChangeText={onChangeText}
          placeholder={placeholder}
          secureTextEntry={secureTextEntry}
          {...(webSecureProps as any)}
          disabled={disabled}
          keyboardType={keyboardType}
          maxLength={maxLength}
          autoCorrect={autoCorrect ?? false}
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
        {prefix ? (
          <XStack
            position="absolute"
            l={padLeft}
            t={0}
            b={0}
            items="center"
            onLayout={(event) => setPrefixWidth(event.nativeEvent.layout.width)}
          >
            {prefix}
          </XStack>
        ) : null}
        {suffix ? (
          <XStack
            position="absolute"
            r={padRight + clearGap}
            t={0}
            b={0}
            items="center"
            onLayout={(event) => setSuffixWidth(event.nativeEvent.layout.width)}
          >
            {suffix}
          </XStack>
        ) : null}
        {showClear ? (
          <XStack
            position="absolute"
            r={padRight}
            t={0}
            b={0}
            width={CLEAR_SIZE}
            items="center"
            justify="center"
          >
            <XStack
              width={CLEAR_SIZE}
              height={CLEAR_SIZE}
              items="center"
              justify="center"
              rounded={999}
              cursor="pointer"
              hoverStyle={{ bg: '$backgroundHover' }}
              pressStyle={{ opacity: 0.6 }}
              hitSlop={TOUCH_HIT_SLOP}
              onPress={() => onChangeText?.('')}
              aria-label="清空"
            >
              <X size={12} color={gray[500]} strokeWidth={2} />
            </XStack>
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
