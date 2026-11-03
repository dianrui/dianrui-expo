import { useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react-native'
import { Platform, type LayoutChangeEvent } from 'react-native'
import {
  Adapt,
  Button as TButton,
  Popover,
  Select as TSelect,
  Sheet,
  Text,
  XStack,
  YStack,
} from 'tamagui'

import { useBreakpoints } from '@/context/BreakpointsContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'
import { TOUCH_HIT_SLOP, touchHeight } from '@/theme/layout'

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
  sm: { height: 28, padX: 8, clearOffset: 24, fontSize: 13 },
  md: { height: 32, padX: 11, clearOffset: 28, fontSize: 14 },
} as const

/**
 * 站内统一的下拉选择器。
 *
 * Web 端不再用 Tamagui `Select` 的弹层：它默认是 Radix 的“选中项对齐触发器”
 * 模式，列表会直接盖住输入框本身（登录页表现为把「登录平台」标签和输入框一起
 * 挡住，选中第一项时还会压住下方「账号」输入框）。这里改用 `Popover`，弹层
 * 固定从触发器下方展开，宽度与触发器对齐。
 *
 * 原生端仍保留 `Select` + `Adapt`（手机上会变成底部弹层）。
 */
export function AppSelect(props: AppSelectProps) {
  return Platform.OS === 'web' ? <WebAppSelect {...props} /> : <NativeAppSelect {...props} />
}

function useSelectState({
  value,
  defaultValue = '',
  onChange,
}: Pick<AppSelectProps, 'value' | 'defaultValue' | 'onChange'>) {
  const [internal, setInternal] = useState(defaultValue)
  const current = value ?? internal
  const handleChange = (next: string) => {
    setInternal(next)
    onChange?.(next)
  }
  return { current, handleChange }
}

function useSelectMetrics(size: AppSelectSize, isPhone: boolean) {
  const dims = sizing[size]
  return {
    dims,
    controlHeight: touchHeight(dims.height, isPhone),
    // iOS Safari 在输入类控件字号 < 16px 时会自动放大页面
    fontSize: Platform.OS === 'web' && isPhone ? 16 : isPhone ? 15 : dims.fontSize,
  }
}

function WebAppSelect({
  options,
  placeholder = '请选择',
  value,
  defaultValue,
  onChange,
  allowClear,
  size = 'md',
  disabled,
}: AppSelectProps) {
  const { brandColor } = useTemplateConfig()
  const { isPhone } = useBreakpoints()
  const { dims, controlHeight, fontSize } = useSelectMetrics(size, isPhone)
  const { current, handleChange } = useSelectState({ value, defaultValue, onChange })
  const [open, setOpen] = useState(false)
  const [triggerWidth, setTriggerWidth] = useState(0)
  const [activeIndex, setActiveIndex] = useState(-1)

  const selected = options.find((option) => option.value === current)
  const showClear = Boolean(allowClear && !disabled && current.length > 0)

  const handleLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width)
    setTriggerWidth((prev) => (prev === next ? prev : next))
  }

  const choose = (next: string) => {
    handleChange(next)
    setOpen(false)
  }

  const handleOpenChange = (next: boolean) => {
    if (next) {
      const index = options.findIndex((option) => option.value === current)
      setActiveIndex(index >= 0 ? index : 0)
    }
    setOpen(next)
  }

  /** 桌面端键盘操作（方向键 / Home / End / Enter / Esc），保持与原生 select 接近。 */
  const handleKeyDown = (event: {
    key: string
    preventDefault: () => void
  }) => {
    if (!open || options.length === 0) return
    const count = options.length
    const index = activeIndex >= 0 ? activeIndex : 0

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActiveIndex((index + 1) % count)
        break
      case 'ArrowUp':
        event.preventDefault()
        setActiveIndex((index - 1 + count) % count)
        break
      case 'Home':
        event.preventDefault()
        setActiveIndex(0)
        break
      case 'End':
        event.preventDefault()
        setActiveIndex(count - 1)
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        if (options[index]) choose(options[index].value)
        break
      case 'Escape':
        event.preventDefault()
        setOpen(false)
        break
      default:
        break
    }
  }

  return (
    <YStack width="100%" position="relative" onLayout={handleLayout}>
      <Popover
        open={disabled ? false : open}
        onOpenChange={handleOpenChange}
        placement="bottom-start"
        offset={4}
        allowFlip
      >
        <Popover.Trigger asChild>
          <TButton
            unstyled
            width="100%"
            height={controlHeight}
            minH={controlHeight}
            rounded={6}
            borderWidth={1}
            borderColor={(open ? brandColor : '$borderColor') as never}
            bg="$backgroundStrong"
            px={dims.padX}
            py={0}
            flexDirection="row"
            items="center"
            justify="space-between"
            gap={6}
            opacity={disabled ? 0.55 : 1}
            cursor={disabled ? 'not-allowed' : 'pointer'}
            disabled={disabled}
            hoverStyle={{
              bg: '$backgroundStrong',
              borderColor: (open ? brandColor : '$borderColorHover') as never,
            }}
            focusStyle={{ borderColor: brandColor as never, outlineWidth: 0 }}
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            <Text
              flex={1}
              minW={0}
              fontSize={fontSize}
              style={{ textAlign: 'left' }}
              numberOfLines={1}
              color={current ? '$color' : '$gray10'}
            >
              {selected?.label ?? (current || placeholder)}
            </Text>
            <ChevronDown size={12} color={gray[500]} strokeWidth={1.75} />
          </TButton>
        </Popover.Trigger>

        <Popover.Content
          width={triggerWidth || undefined}
          minW={180}
          p={4}
          bg="$backgroundStrong"
          rounded={6}
          borderWidth={1}
          borderColor="$borderColor"
          elevation={12}
          enterStyle={{ opacity: 0, y: -4 }}
          exitStyle={{ opacity: 0, y: -4 }}
          {...({ zIndex: 100000, onKeyDown: handleKeyDown } as Record<string, unknown>)}
        >
          <YStack
            role={'listbox' as never}
            width="100%"
            gap={2}
            maxH={isPhone ? 320 : 280}
            overflow="scroll"
            aria-label={placeholder}
          >
            {options.length === 0 ? (
              <Text px={10} py={10} fontSize={13} color="$gray10">
                暂无选项
              </Text>
            ) : (
              options.map((option, index) => {
                const active = option.value === current
                const highlighted = active || index === activeIndex
                return (
                  <TButton
                    key={option.value}
                    unstyled
                    width="100%"
                    minH={isPhone ? 44 : 32}
                    px={10}
                    py={8}
                    rounded={4}
                    flexDirection="row"
                    items="center"
                    justify="space-between"
                    gap={8}
                    cursor="pointer"
                    bg={highlighted ? '$accentBackground' : 'transparent'}
                    hoverStyle={{ bg: '$accentBackground' }}
                    pressStyle={{ opacity: 0.8 }}
                    focusStyle={{ bg: '$accentBackground', outlineWidth: 0 }}
                    role="option"
                    aria-selected={active}
                    onPress={() => choose(option.value)}
                  >
                    <Text
                      flex={1}
                      minW={0}
                      fontSize={14}
                      style={{ textAlign: 'left' }}
                      numberOfLines={1}
                      color={active ? (brandColor as never) : '$color'}
                    >
                      {option.label}
                    </Text>
                    {active ? (
                      <Check size={14} color={brandColor} strokeWidth={2} />
                    ) : null}
                  </TButton>
                )
              })
            )}
          </YStack>
        </Popover.Content>
      </Popover>

      {showClear ? (
        <XStack
          position="absolute"
          r={dims.clearOffset}
          t={0}
          b={0}
          z={2}
          items="center"
          justify="center"
          onPress={() => handleChange('')}
          cursor="pointer"
          hitSlop={TOUCH_HIT_SLOP}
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

function NativeAppSelect({
  options,
  placeholder = '请选择',
  value,
  defaultValue,
  onChange,
  allowClear,
  size = 'md',
  disabled,
}: AppSelectProps) {
  const { brandColor } = useTemplateConfig()
  const { isPhone } = useBreakpoints()
  const { dims, controlHeight, fontSize } = useSelectMetrics(size, isPhone)
  const { current, handleChange } = useSelectState({ value, defaultValue, onChange })
  const [open, setOpen] = useState(false)
  const showClear = Boolean(allowClear && !disabled && current.length > 0)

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
          height={controlHeight}
          minH={controlHeight}
          rounded={6}
          borderWidth={1}
          borderColor={(open ? brandColor : '$borderColor') as never}
          bg="$backgroundStrong"
          px={dims.padX}
          py={0}
          disabled={disabled}
          opacity={disabled ? 0.55 : 1}
          cursor={disabled ? 'not-allowed' : 'pointer'}
          iconAfter={<ChevronDown size={12} color={gray[500]} strokeWidth={1.75} />}
          hoverStyle={{
            bg: '$backgroundStrong',
            borderColor: (open ? brandColor : '$borderColorHover') as never,
          }}
          focusStyle={{ borderColor: brandColor as never, outlineWidth: 0 }}
        >
          <TSelect.Value
            placeholder={placeholder}
            fontSize={fontSize}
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
          hitSlop={TOUCH_HIT_SLOP}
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

