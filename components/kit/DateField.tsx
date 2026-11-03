import { useMemo, useState, type ReactNode } from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
} from 'lucide-react-native'
import { Input as TInput, Popover, Text, XStack, YStack } from 'tamagui'

import { AppSheet } from '@/components/kit/AppSheet'
import { AppButton } from '@/components/ui/Button'
import { webFieldOutlineReset } from '@/components/form/fieldStyle'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { useThemeMode } from '@/context/ThemeContext'
import { gray } from '@/theme/colors'
import { TOUCH_HIT_SLOP, touchHeight } from '@/theme/layout'

export type DateFieldMode = 'date' | 'month' | 'datetime'
export type DateFieldSize = 'sm' | 'md'

type DateFieldProps = {
  /** Formatted value: `YYYY-MM-DD`, `YYYY-MM` or `YYYY-MM-DD HH:mm:ss`. */
  value?: string
  onChange: (value: string) => void
  mode?: DateFieldMode
  placeholder?: string
  disabled?: boolean
  size?: DateFieldSize
}

/** Fixed white for the selected day label on the brand color. */
const ON_BRAND = '#fff'
/** Monday-first, matching the AntD zh_CN locale used by the Vue reference. */
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']
/**
 * Panel metrics mirror the reference Ant Design date panel: 280 wide, a 40px
 * header/footer, 36px day cells and a 26px selection chip. The old 264px panel
 * with 26px rows looked cramped and its height jumped between 5- and 6-week
 * months; the grid is now always six weeks tall, like the reference.
 */
const PANEL_WIDTH = 280
const HEADER_HEIGHT = 40
const FOOTER_HEIGHT = 42
const WEEKDAY_HEIGHT = 30
const DAY_CELL_HEIGHT = 36
const DAY_CHIP_SIZE = 26
const PICKER_CELL_HEIGHT = 40
const WEEKS_IN_MONTH = 6

type CalendarView = 'day' | 'month' | 'year'

const fieldSizing = {
  sm: { height: 28, padX: 8 },
  md: { height: 32, padX: 11 },
} as const

const DEFAULT_PLACEHOLDER: Record<DateFieldMode, string> = {
  date: '请选择日期',
  month: '请选择月份',
  datetime: '请选择时间',
}

function pad2(value: number) {
  return value < 10 ? `0${value}` : String(value)
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

/** `YYYY-MM-DD` label used for screen readers and web automation. */
function isoDay(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

type ParsedValue = {
  date: Date | null
  hour: number
  minute: number
  second: number
}

const EMPTY_VALUE: ParsedValue = { date: null, hour: 0, minute: 0, second: 0 }

/** Parse `YYYY-MM`, `YYYY-MM-DD` and `YYYY-MM-DD HH:mm:ss` (no date library). */
function parseValue(raw?: string): ParsedValue {
  if (!raw) return EMPTY_VALUE
  const match =
    /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(
      raw.trim()
    )
  if (!match) return EMPTY_VALUE

  const year = Number(match[1])
  const month = Number(match[2])
  const day = match[3] ? Number(match[3]) : 1
  if (month < 1 || month > 12) return EMPTY_VALUE
  if (day < 1 || day > daysInMonth(year, month - 1)) return EMPTY_VALUE

  const hour = match[4] ? Number(match[4]) : 0
  const minute = match[5] ? Number(match[5]) : 0
  const second = match[6] ? Number(match[6]) : 0
  if (hour > 23 || minute > 59 || second > 59) return EMPTY_VALUE

  return {
    date: new Date(year, month - 1, day),
    hour,
    minute,
    second,
  }
}

function formatValue(
  date: Date,
  mode: DateFieldMode,
  hour: number,
  minute: number,
  second: number
) {
  const year = date.getFullYear()
  const month = pad2(date.getMonth() + 1)
  if (mode === 'month') return `${year}-${month}`
  const day = pad2(date.getDate())
  if (mode === 'datetime') {
    return `${year}-${month}-${day} ${pad2(hour)}:${pad2(minute)}:${pad2(second)}`
  }
  return `${year}-${month}-${day}`
}

function HeaderButton({
  children,
  label,
  onPress,
}: {
  children: ReactNode
  label: string
  onPress: () => void
}) {
  return (
    <XStack
      width={24}
      height={24}
      items="center"
      justify="center"
      rounded={4}
      cursor="pointer"
      aria-label={label}
      onPress={onPress}
      hoverStyle={{ bg: '$backgroundHover' }}
      pressStyle={{ opacity: 0.6 }}
    >
      {children}
    </XStack>
  )
}

/** Clickable `2026年` / `10月` header label; opens the year or month panel. */
function TitleButton({
  children,
  label,
  onPress,
}: {
  children: ReactNode
  label: string
  onPress: () => void
}) {
  return (
    <XStack
      height={24}
      px={3}
      rounded={4}
      items="center"
      justify="center"
      cursor="pointer"
      aria-label={label}
      onPress={onPress}
      hoverStyle={{ bg: '$backgroundHover' }}
      pressStyle={{ opacity: 0.6 }}
    >
      <Text fontSize={14} fontWeight="600" color="$color">
        {children}
      </Text>
    </XStack>
  )
}

function TimeBox({
  value,
  max,
  onChange,
}: {
  value: number
  max: number
  onChange: (next: number) => void
}) {
  const { brandColor } = useTemplateConfig()

  return (
    <TInput
      unstyled
      width={34}
      height={26}
      px={0}
      fontSize={13}
      textAlign="center"
      rounded={4}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      color="$color"
      keyboardType="numeric"
      outlineWidth={0}
      {...(webFieldOutlineReset as any)}
      focusStyle={{ borderColor: brandColor as any }}
      value={pad2(value)}
      onChangeText={(text) => {
        const digits = text.replace(/[^0-9]/g, '')
        if (!digits) {
          onChange(0)
          return
        }
        const next = Number(digits.slice(-2))
        onChange(Math.min(next > max ? max : next, max))
      }}
    />
  )
}

export function DateField({
  value,
  onChange,
  mode = 'date',
  placeholder,
  disabled,
  size = 'md',
}: DateFieldProps) {
  const { brandColor } = useTemplateConfig()
  const { isPhone } = useBreakpoints()
  const { resolvedTheme } = useThemeMode()
  const { width: windowWidth } = useWindowDimensions()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<CalendarView>(mode === 'month' ? 'month' : 'day')

  const parsed = useMemo(() => parseValue(value), [value])
  const today = startOfDay(new Date())
  const [cursor, setCursor] = useState(() => {
    const base = parsed.date ?? today
    return { year: base.getFullYear(), month: base.getMonth() }
  })
  const [time, setTime] = useState({
    hour: parsed.hour,
    minute: parsed.minute,
    second: parsed.second,
  })
  /** 原生日期选择器（仅手机 + date 模式）：iOS 走底部弹层，Android 走系统对话框 */
  const [nativeOpen, setNativeOpen] = useState(false)
  const [nativeValue, setNativeValue] = useState<Date>(parsed.date ?? today)
  const useNativePicker = isPhone && Platform.OS !== 'web' && mode === 'date'

  const dims = fieldSizing[size]
  // 手机：控件 44px 高，日历面板按屏宽收窄（320 上限），日期格子加高到 44。
  const controlHeight = touchHeight(dims.height, isPhone)
  const panelWidth = isPhone ? Math.min(320, Math.max(260, windowWidth - 32)) : PANEL_WIDTH
  const dayCellHeight = isPhone ? 44 : DAY_CELL_HEIGHT
  const dayChipSize = isPhone ? 32 : DAY_CHIP_SIZE
  const trimmed = value ? value.trim() : ''
  const filled = trimmed.length > 0
  const text = filled ? trimmed : placeholder ?? DEFAULT_PLACEHOLDER[mode]
  // The reference shows a clear icon instead of the chevron once a value is set.
  const showClear = filled && !disabled

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) return
    const nextParsed = parseValue(value)
    const base = nextParsed.date ?? new Date()
    setCursor({ year: base.getFullYear(), month: base.getMonth() })
    setTime({
      hour: nextParsed.hour,
      minute: nextParsed.minute,
      second: nextParsed.second,
    })
    setView(mode === 'month' ? 'month' : 'day')
  }

  const shift = (months: number) => {
    setCursor((prev) => {
      const base = new Date(prev.year, prev.month + months, 1)
      return { year: base.getFullYear(), month: base.getMonth() }
    })
  }

  const commitDay = (day: Date) => {
    onChange(formatValue(day, mode, time.hour, time.minute, time.second))
    if (mode === 'datetime') {
      // Keep the panel open for the time boxes; follow the clicked day when it
      // belongs to an adjacent month so the selection stays visible.
      setCursor((prev) => {
        if (prev.year === day.getFullYear() && prev.month === day.getMonth()) {
          return prev
        }
        return { year: day.getFullYear(), month: day.getMonth() }
      })
      return
    }
    setOpen(false)
  }

  const commitMonth = (month: number) => {
    if (mode === 'month') {
      onChange(
        formatValue(new Date(cursor.year, month, 1), mode, time.hour, time.minute, time.second)
      )
      setOpen(false)
      return
    }
    // Day view drill-down: pick the month, then the day (same as AntD).
    setCursor((prev) => ({ ...prev, month }))
    setView('day')
  }

  const selectYear = (year: number) => {
    setCursor((prev) => ({ ...prev, year }))
    setView('month')
  }

  const commitToday = () => {
    const now = new Date()
    if (mode === 'month') {
      onChange(formatValue(now, 'month', 0, 0, 0))
    } else if (mode === 'datetime') {
      onChange(
        formatValue(now, 'datetime', now.getHours(), now.getMinutes(), now.getSeconds())
      )
    } else {
      onChange(formatValue(now, 'date', 0, 0, 0))
    }
    setOpen(false)
  }

  const commitTime = (next: { hour: number; minute: number; second: number }) => {
    setTime(next)
    if (!parsed.date) return
    onChange(formatValue(parsed.date, 'datetime', next.hour, next.minute, next.second))
  }

  const weeks = useMemo(() => {
    const offset = (new Date(cursor.year, cursor.month, 1).getDay() + 6) % 7
    const rows: Date[][] = []
    for (let row = 0; row < WEEKS_IN_MONTH; row += 1) {
      const days: Date[] = []
      for (let col = 0; col < 7; col += 1) {
        days.push(new Date(cursor.year, cursor.month, 1 - offset + row * 7 + col))
      }
      rows.push(days)
    }
    return rows
  }, [cursor])

  const selectedDate = parsed.date ? startOfDay(parsed.date) : null
  const decadeStart = Math.floor(cursor.year / 10) * 10

  const header = (() => {
    if (view === 'year') {
      return (
        <XStack
          width="100%"
          height={HEADER_HEIGHT}
          px={8}
          items="center"
          justify="space-between"
          borderBottomWidth={1}
          borderColor="$borderColor"
        >
          <HeaderButton label="上个十年" onPress={() => shift(-120)}>
            <ChevronsLeft size={14} color={gray[500]} strokeWidth={1.75} />
          </HeaderButton>
          <Text fontSize={14} fontWeight="600" color="$color">
            {decadeStart}-{decadeStart + 9}
          </Text>
          <HeaderButton label="下个十年" onPress={() => shift(120)}>
            <ChevronsRight size={14} color={gray[500]} strokeWidth={1.75} />
          </HeaderButton>
        </XStack>
      )
    }

    if (view === 'month') {
      return (
        <XStack
          width="100%"
          height={HEADER_HEIGHT}
          px={8}
          items="center"
          justify="space-between"
          borderBottomWidth={1}
          borderColor="$borderColor"
        >
          <HeaderButton label="上一年" onPress={() => shift(-12)}>
            <ChevronsLeft size={14} color={gray[500]} strokeWidth={1.75} />
          </HeaderButton>
          <TitleButton label="选择年份" onPress={() => setView('year')}>
            {cursor.year}年
          </TitleButton>
          <HeaderButton label="下一年" onPress={() => shift(12)}>
            <ChevronsRight size={14} color={gray[500]} strokeWidth={1.75} />
          </HeaderButton>
        </XStack>
      )
    }

    return (
      <XStack
        width="100%"
        height={HEADER_HEIGHT}
        px={8}
        items="center"
        justify="space-between"
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <XStack gap={2}>
          <HeaderButton label="上一年" onPress={() => shift(-12)}>
            <ChevronsLeft size={14} color={gray[500]} strokeWidth={1.75} />
          </HeaderButton>
          <HeaderButton label="上个月" onPress={() => shift(-1)}>
            <ChevronLeft size={14} color={gray[500]} strokeWidth={1.75} />
          </HeaderButton>
        </XStack>

        <XStack items="center">
          <TitleButton label="选择年份" onPress={() => setView('year')}>
            {cursor.year}年
          </TitleButton>
          <TitleButton label="选择月份" onPress={() => setView('month')}>
            {cursor.month + 1}月
          </TitleButton>
        </XStack>

        <XStack gap={2}>
          <HeaderButton label="下个月" onPress={() => shift(1)}>
            <ChevronRight size={14} color={gray[500]} strokeWidth={1.75} />
          </HeaderButton>
          <HeaderButton label="下一年" onPress={() => shift(12)}>
            <ChevronsRight size={14} color={gray[500]} strokeWidth={1.75} />
          </HeaderButton>
        </XStack>
      </XStack>
    )
  })()

  // 手机端 date 模式改用系统日期选择器：比自绘日历更快，也符合平台习惯
  if (useNativePicker) {
    const openNative = () => {
      if (disabled) return
      setNativeValue(parsed.date ?? new Date())
      setNativeOpen(true)
    }

    const commitNative = (date: Date) => {
      const next = isoDay(date)
      setNativeOpen(false)
      if (next !== trimmed) onChange(next)
    }

    return (
      <YStack width="100%" position="relative">
        <XStack
          width="100%"
          height={controlHeight}
          rounded={6}
          borderWidth={1}
          borderColor={((nativeOpen && !disabled) ? brandColor : '$borderColor') as any}
          bg={(disabled ? '$gray3' : '$backgroundStrong') as any}
          pl={dims.padX}
          pr={dims.padX}
          flexDirection="row"
          items="center"
          justify="space-between"
          gap={6}
          cursor={disabled ? 'not-allowed' : 'pointer'}
          opacity={disabled ? 0.55 : 1}
          onPress={openNative}
          pressStyle={{ opacity: 0.7 }}
          aria-label={text}
        >
          <Text
            flex={1}
            minW={0}
            numberOfLines={1}
            fontSize={isPhone ? 15 : 14}
            color={(filled ? '$color' : '$placeholderColor') as any}
          >
            {text}
          </Text>
          <ChevronDown
            size={12}
            color={gray[600]}
            strokeWidth={1.75}
            opacity={showClear ? 0 : 1}
          />
        </XStack>

        {showClear ? (
          <XStack
            position="absolute"
            r={Math.max(dims.padX - 6, 2)}
            t={0}
            b={0}
            width={isPhone ? 36 : 24}
            items="center"
            justify="center"
            rounded={4}
            cursor="pointer"
            hitSlop={TOUCH_HIT_SLOP}
            aria-label="清除日期"
            onPress={() => onChange('')}
            pressStyle={{ opacity: 0.6 }}
          >
            <X size={13} color={gray[500]} strokeWidth={2} />
          </XStack>
        ) : null}

        {Platform.OS === 'android' && nativeOpen ? (
          <DateTimePicker
            value={nativeValue}
            mode="date"
            onChange={(event, date) => {
              setNativeOpen(false)
              if (event.type === 'set' && date) commitNative(date)
            }}
          />
        ) : null}

        {Platform.OS === 'ios' ? (
          <AppSheet
            open={nativeOpen}
            onClose={() => setNativeOpen(false)}
            title="选择日期"
            footer={
              <>
                <AppButton variant="default" onPress={() => setNativeOpen(false)}>
                  取消
                </AppButton>
                <AppButton variant="primary" onPress={() => commitNative(nativeValue)}>
                  确定
                </AppButton>
              </>
            }
          >
            <DateTimePicker
              value={nativeValue}
              mode="date"
              display="spinner"
              themeVariant={resolvedTheme === 'dark' ? 'dark' : 'light'}
              onChange={(_event, date) => {
                if (date) setNativeValue(date)
              }}
            />
          </AppSheet>
        ) : null}
      </YStack>
    )
  }

  return (
    <YStack width="100%" position="relative">
      <Popover open={open} onOpenChange={handleOpenChange} placement="bottom-start">
        <Popover.Trigger
          width="100%"
          height={controlHeight}
          rounded={6}
          borderWidth={1}
          borderColor={((open && !disabled) ? brandColor : '$borderColor') as any}
          bg={(disabled ? '$gray3' : '$backgroundStrong') as any}
          pl={dims.padX}
          pr={dims.padX}
          flexDirection="row"
          items="center"
          justify="space-between"
          gap={6}
          cursor={disabled ? 'not-allowed' : 'pointer'}
          opacity={disabled ? 0.55 : 1}
          pointerEvents={disabled ? 'none' : 'auto'}
          aria-label={text}
          hoverStyle={{
            borderColor: ((open && !disabled) ? brandColor : '$borderColorHover') as any,
          }}
          focusStyle={{ borderColor: brandColor as any, outlineWidth: 0 }}
        >
          <Text
            flex={1}
            minW={0}
            numberOfLines={1}
            fontSize={isPhone ? 15 : 14}
            color={(filled ? '$color' : '$placeholderColor') as any}
          >
            {text}
          </Text>
          <ChevronDown
            size={12}
            color={gray[600]}
            strokeWidth={1.75}
            opacity={showClear ? 0 : 1}
          />
        </Popover.Trigger>

        <Popover.Content
          width={panelWidth}
          items="stretch"
          p={0}
          rounded={10}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          shadowColor="$shadowColor"
          shadowOpacity={0.14}
          shadowRadius={20}
          shadowOffset={{ width: 0, height: 8 }}
          elevation={12}
          enterStyle={{ opacity: 0, y: -4 }}
          exitStyle={{ opacity: 0, y: -4 }}
        >
          {header}

          {view === 'day' ? (
            <YStack width="100%" px={12} pt={6} pb={8}>
              <XStack height={WEEKDAY_HEIGHT} items="center">
                {WEEKDAYS.map((weekday) => (
                  <YStack key={weekday} flex={1} items="center">
                    <Text fontSize={13} color={gray[500]}>
                      {weekday}
                    </Text>
                  </YStack>
                ))}
              </XStack>

              {weeks.map((week, weekIndex) => (
                <XStack key={weekIndex}>
                  {week.map((day) => {
                    const inMonth =
                      day.getMonth() === cursor.month && day.getFullYear() === cursor.year
                    const selected = selectedDate != null && isSameDay(day, selectedDate)
                    const isToday = isSameDay(day, today)
                    return (
                      <YStack
                        key={day.getTime()}
                        flex={1}
                        height={dayCellHeight}
                        items="center"
                        justify="center"
                        cursor="pointer"
                        aria-label={isoDay(day)}
                        onPress={() => commitDay(day)}
                        pressStyle={{ opacity: 0.7 }}
                      >
                        <YStack
                          width={dayChipSize}
                          height={dayChipSize}
                          rounded={isPhone ? 8 : 5}
                          items="center"
                          justify="center"
                          borderWidth={isToday && !selected ? 1 : 0}
                          borderColor={brandColor as any}
                          bg={(selected ? brandColor : 'transparent') as any}
                          hoverStyle={{
                            bg: (selected ? brandColor : '$backgroundHover') as any,
                          }}
                        >
                          <Text
                            fontSize={isPhone ? 15 : 14}
                            color={
                              (selected
                                ? ON_BRAND
                                : inMonth
                                  ? '$color'
                                  : gray[400]) as any
                            }
                          >
                            {day.getDate()}
                          </Text>
                        </YStack>
                      </YStack>
                    )
                  })}
                </XStack>
              ))}

              {mode === 'datetime' ? (
                <XStack items="center" justify="center" gap={6} pt={6}>
                  <TimeBox
                    value={time.hour}
                    max={23}
                    onChange={(hour) => commitTime({ ...time, hour })}
                  />
                  <Text fontSize={12} color={gray[500]}>
                    :
                  </Text>
                  <TimeBox
                    value={time.minute}
                    max={59}
                    onChange={(minute) => commitTime({ ...time, minute })}
                  />
                  <Text fontSize={12} color={gray[500]}>
                    :
                  </Text>
                  <TimeBox
                    value={time.second}
                    max={59}
                    onChange={(second) => commitTime({ ...time, second })}
                  />
                </XStack>
              ) : null}
            </YStack>
          ) : view === 'month' ? (
            <YStack width="100%" px={10} py={8}>
              {[0, 1, 2, 3].map((row) => (
                <XStack key={row}>
                  {[0, 1, 2].map((col) => {
                    const month = row * 3 + col
                    const active =
                      parsed.date != null &&
                      parsed.date.getFullYear() === cursor.year &&
                      parsed.date.getMonth() === month
                    return (
                      <YStack
                        key={month}
                        flex={1}
                        height={isPhone ? 48 : PICKER_CELL_HEIGHT}
                        mx={2}
                        my={2}
                        items="center"
                        justify="center"
                        cursor="pointer"
                        pressStyle={{ opacity: 0.7 }}
                        aria-label={`${cursor.year}-${pad2(month + 1)}`}
                        onPress={() => commitMonth(month)}
                      >
                        <YStack
                          width={64}
                          height={30}
                          rounded={6}
                          items="center"
                          justify="center"
                          bg={(active ? brandColor : 'transparent') as any}
                          hoverStyle={{
                            bg: (active ? brandColor : '$backgroundHover') as any,
                          }}
                        >
                          <Text fontSize={14} color={(active ? ON_BRAND : '$color') as any}>
                            {month + 1}月
                          </Text>
                        </YStack>
                      </YStack>
                    )
                  })}
                </XStack>
              ))}
            </YStack>
          ) : (
            <YStack width="100%" px={10} py={8}>
              {[0, 1, 2, 3].map((row) => (
                <XStack key={row}>
                  {[0, 1, 2].map((col) => {
                    const year = decadeStart - 1 + row * 3 + col
                    const active = parsed.date != null && parsed.date.getFullYear() === year
                    const inDecade = year >= decadeStart && year <= decadeStart + 9
                    return (
                      <YStack
                        key={year}
                        flex={1}
                        height={isPhone ? 48 : PICKER_CELL_HEIGHT}
                        mx={2}
                        my={2}
                        items="center"
                        justify="center"
                        cursor="pointer"
                        pressStyle={{ opacity: 0.7 }}
                        aria-label={`${year}年`}
                        onPress={() => selectYear(year)}
                      >
                        <YStack
                          width={64}
                          height={30}
                          rounded={6}
                          items="center"
                          justify="center"
                          bg={(active ? brandColor : 'transparent') as any}
                          hoverStyle={{
                            bg: (active ? brandColor : '$backgroundHover') as any,
                          }}
                        >
                          <Text
                            fontSize={14}
                            color={
                              (active ? ON_BRAND : inDecade ? '$color' : gray[400]) as any
                            }
                          >
                            {year}
                          </Text>
                        </YStack>
                      </YStack>
                    )
                  })}
                </XStack>
              ))}
            </YStack>
          )}

          <XStack
            width="100%"
            height={FOOTER_HEIGHT}
            items="center"
            justify="center"
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            <XStack
              px={10}
              py={4}
              rounded={4}
              cursor="pointer"
              onPress={commitToday}
              hoverStyle={{ bg: '$backgroundHover' }}
              pressStyle={{ opacity: 0.6 }}
            >
              <Text fontSize={13} lineHeight={18} color={brandColor as any}>
                今天
              </Text>
            </XStack>
          </XStack>
        </Popover.Content>
      </Popover>

      {showClear ? (
        <XStack
          position="absolute"
          r={Math.max(dims.padX - 6, 2)}
          t={0}
          b={0}
          width={isPhone ? 36 : 24}
          items="center"
          justify="center"
          rounded={4}
          cursor="pointer"
          hitSlop={TOUCH_HIT_SLOP}
          aria-label="清除日期"
          onPress={() => {
            onChange('')
            setOpen(false)
          }}
          hoverStyle={{ bg: '$backgroundHover' }}
          pressStyle={{ opacity: 0.6 }}
        >
          <X size={13} color={gray[500]} strokeWidth={2} />
        </XStack>
      ) : null}
    </YStack>
  )
}
