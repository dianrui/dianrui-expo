import { useMemo, useState, type ReactNode } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react-native'
import { Input as TInput, Popover, Text, XStack, YStack } from 'tamagui'

import { webFieldOutlineReset } from '@/components/form/fieldStyle'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'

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
const PANEL_WIDTH = 264
const DAY_HEIGHT = 26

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

function NavButton({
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
      width={22}
      height={22}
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
      width={30}
      height={24}
      px={0}
      fontSize={12}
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
  const [open, setOpen] = useState(false)

  const parsed = useMemo(() => parseValue(value), [value])
  const today = useMemo(() => startOfDay(new Date()), [])
  const [cursor, setCursor] = useState(() => {
    const base = parsed.date ?? today
    return { year: base.getFullYear(), month: base.getMonth() }
  })
  const [time, setTime] = useState({
    hour: parsed.hour,
    minute: parsed.minute,
    second: parsed.second,
  })

  const dims = fieldSizing[size]
  const text = value && value.trim() ? value.trim() : placeholder ?? DEFAULT_PLACEHOLDER[mode]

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
  }

  const shift = (months: number) => {
    setCursor((prev) => {
      const base = new Date(prev.year, prev.month + months, 1)
      return { year: base.getFullYear(), month: base.getMonth() }
    })
  }

  const commitDay = (day: Date) => {
    onChange(formatValue(day, mode, time.hour, time.minute, time.second))
    // datetime keeps the panel open so 时分秒 can still be edited.
    if (mode !== 'datetime') setOpen(false)
  }

  const commitMonth = (month: number) => {
    onChange(
      formatValue(new Date(cursor.year, month, 1), mode, time.hour, time.minute, time.second)
    )
    setOpen(false)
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
    const total = Math.ceil((offset + daysInMonth(cursor.year, cursor.month)) / 7) * 7
    const rows: Date[][] = []
    for (let row = 0; row < total / 7; row += 1) {
      const days: Date[] = []
      for (let col = 0; col < 7; col += 1) {
        days.push(
          new Date(cursor.year, cursor.month, 1 - offset + row * 7 + col)
        )
      }
      rows.push(days)
    }
    return rows
  }, [cursor])

  const selectedDate = parsed.date ? startOfDay(parsed.date) : null
  const title =
    mode === 'month' ? `${cursor.year}年` : `${cursor.year}年${cursor.month + 1}月`

  return (
    <Popover open={open} onOpenChange={handleOpenChange} placement="bottom-start">
      <Popover.Trigger
        width="100%"
        height={dims.height}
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
          fontSize={14}
          color={(value && value.trim() ? '$color' : '$placeholderColor') as any}
        >
          {text}
        </Text>
        <ChevronDown size={12} color={gray[600]} strokeWidth={1.75} />
      </Popover.Trigger>

      <Popover.Content
        width={PANEL_WIDTH}
        p={10}
        rounded={8}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        elevation={8}
        enterStyle={{ opacity: 0, y: -4 }}
        exitStyle={{ opacity: 0, y: -4 }}
      >
        <XStack items="center" justify="space-between" mb={6}>
          {mode === 'month' ? (
            <NavButton label="上一年" onPress={() => shift(-12)}>
              <ChevronsLeft size={14} color={gray[600]} strokeWidth={1.75} />
            </NavButton>
          ) : (
            <XStack gap={2}>
              <NavButton label="上一年" onPress={() => shift(-12)}>
                <ChevronsLeft size={14} color={gray[600]} strokeWidth={1.75} />
              </NavButton>
              <NavButton label="上个月" onPress={() => shift(-1)}>
                <ChevronLeft size={14} color={gray[600]} strokeWidth={1.75} />
              </NavButton>
            </XStack>
          )}

          <Text fontSize={13} fontWeight="600" color="$color">
            {title}
          </Text>

          {mode === 'month' ? (
            <NavButton label="下一年" onPress={() => shift(12)}>
              <ChevronsRight size={14} color={gray[600]} strokeWidth={1.75} />
            </NavButton>
          ) : (
            <XStack gap={2}>
              <NavButton label="下个月" onPress={() => shift(1)}>
                <ChevronRight size={14} color={gray[600]} strokeWidth={1.75} />
              </NavButton>
              <NavButton label="下一年" onPress={() => shift(12)}>
                <ChevronsRight size={14} color={gray[600]} strokeWidth={1.75} />
              </NavButton>
            </XStack>
          )}
        </XStack>

        {mode === 'month' ? (
          <YStack>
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
                      height={30}
                      mx={1}
                      my={1}
                      items="center"
                      justify="center"
                      rounded={4}
                      cursor="pointer"
                      bg={(active ? brandColor : 'transparent') as any}
                      hoverStyle={{ bg: (active ? brandColor : '$backgroundHover') as any }}
                      pressStyle={{ opacity: 0.7 }}
                      onPress={() => commitMonth(month)}
                    >
                      <Text
                        fontSize={12}
                        color={(active ? ON_BRAND : '$color') as any}
                      >
                        {month + 1}月
                      </Text>
                    </YStack>
                  )
                })}
              </XStack>
            ))}
          </YStack>
        ) : (
          <YStack>
            <XStack>
              {WEEKDAYS.map((weekday) => (
                <YStack key={weekday} flex={1} items="center" py={4}>
                  <Text fontSize={11} color="$gray10">
                    {weekday}
                  </Text>
                </YStack>
              ))}
            </XStack>

            {weeks.map((week, weekIndex) => (
              <XStack key={weekIndex}>
                {week.map((day) => {
                  const inMonth = day.getMonth() === cursor.month
                  const selected = selectedDate != null && isSameDay(day, selectedDate)
                  const isToday = isSameDay(day, today)
                  return (
                    <YStack
                      key={day.getTime()}
                      flex={1}
                      height={DAY_HEIGHT}
                      m={1}
                      items="center"
                      justify="center"
                      rounded={4}
                      cursor="pointer"
                      borderWidth={isToday && !selected ? 1 : 0}
                      borderColor={brandColor as any}
                      bg={(selected ? brandColor : 'transparent') as any}
                      hoverStyle={{
                        bg: (selected ? brandColor : '$backgroundHover') as any,
                      }}
                      pressStyle={{ opacity: 0.7 }}
                      onPress={() => commitDay(day)}
                    >
                      <Text
                        fontSize={12}
                        color={
                          (selected
                            ? ON_BRAND
                            : inMonth
                              ? '$color'
                              : '$gray9') as any
                        }
                      >
                        {day.getDate()}
                      </Text>
                    </YStack>
                  )
                })}
              </XStack>
            ))}
          </YStack>
        )}

        {mode === 'datetime' ? (
          <XStack items="center" justify="center" gap={4} mt={6}>
            <TimeBox
              value={time.hour}
              max={23}
              onChange={(hour) => commitTime({ ...time, hour })}
            />
            <Text fontSize={12} color="$gray10">
              :
            </Text>
            <TimeBox
              value={time.minute}
              max={59}
              onChange={(minute) => commitTime({ ...time, minute })}
            />
            <Text fontSize={12} color="$gray10">
              :
            </Text>
            <TimeBox
              value={time.second}
              max={59}
              onChange={(second) => commitTime({ ...time, second })}
            />
          </XStack>
        ) : null}

        <XStack
          items="center"
          justify="space-between"
          borderTopWidth={1}
          borderColor="$borderColor"
          pt={6}
          mt={8}
        >
          <XStack
            px={6}
            py={3}
            rounded={4}
            cursor="pointer"
            onPress={commitToday}
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.6 }}
          >
            <Text fontSize={12} lineHeight={16} color={brandColor as any}>
              今天
            </Text>
          </XStack>
          <XStack
            px={6}
            py={3}
            rounded={4}
            cursor="pointer"
            onPress={() => {
              onChange('')
              setOpen(false)
            }}
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.6 }}
          >
            <Text fontSize={12} lineHeight={16} color="$gray11">
              清除
            </Text>
          </XStack>
        </XStack>
      </Popover.Content>
    </Popover>
  )
}
