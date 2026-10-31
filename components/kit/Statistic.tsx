import type { ReactNode } from 'react'
import { Text, useMedia, XStack, YStack } from 'tamagui'

import { error, success } from '@/theme/colors'

export type TrendDirection = 'up' | 'down'

export type StatisticProps = {
  title: string
  value: ReactNode
  suffix?: ReactNode
  prefix?: ReactNode
  trend?: TrendDirection
  description?: ReactNode
}

function trendColor(trend: TrendDirection) {
  return trend === 'up' ? success[600] : error[600]
}

function TrendHint({ trend, text }: { trend: TrendDirection; text?: ReactNode }) {
  return (
    <XStack items="center" gap={4}>
      <Text fontSize={12} fontWeight="500" color={trendColor(trend) as never}>
        {trend === 'up' ? '↑' : '↓'}
      </Text>
      {text ? (
        <Text fontSize={12} color="$gray10">
          {text}
        </Text>
      ) : null}
    </XStack>
  )
}

/**
 * Ant Design `a-statistic` equivalent: white card, 13px gray title,
 * 24/600 value, 13px gray unit, small red/green trend hint.
 */
export function Statistic({ title, value, suffix, prefix, trend, description }: StatisticProps) {
  const media = useMedia()
  const compact = media['max-md']
  const cardPadding = compact ? 16 : 20

  return (
    <YStack
      flex={1}
      minW={0}
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={12}
      p={cardPadding}
      gap={8}
    >
      <Text fontSize={13} color="$gray10" numberOfLines={1}>
        {title}
      </Text>

      <XStack items="flex-end" gap={6} flexWrap="wrap">
        {prefix ? (
          <Text fontSize={13} color="$gray10" mb={3}>
            {prefix}
          </Text>
        ) : null}
        <Text fontSize={24} fontWeight="600" lineHeight={30} color="$color">
          {value}
        </Text>
        {suffix ? (
          <Text fontSize={13} color="$gray10" mb={3}>
            {suffix}
          </Text>
        ) : null}
      </XStack>

      {trend ? <TrendHint trend={trend} /> : null}

      {description ? (
        <Text fontSize={12} color="$gray10">
          {description}
        </Text>
      ) : null}
    </YStack>
  )
}

export type MetricCardProps = {
  title: string
  value: ReactNode
  suffix?: ReactNode
  icon?: ReactNode
  trend?: TrendDirection
  extra?: ReactNode
  footer?: ReactNode
}

/**
 * Dashboard metric tile (matches `power-station/components/metric-card.vue`):
 * title, value + unit, optional icon / extra / trend / footer.
 */
export function MetricCard({ title, value, suffix, icon, trend, extra, footer }: MetricCardProps) {
  const media = useMedia()
  const compact = media['max-md']
  const cardPadding = compact ? 16 : 20

  return (
    <YStack
      flex={1}
      minW={0}
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={12}
      p={cardPadding}
      gap={8}
    >
      <XStack items="flex-start" justify="space-between" gap={8}>
        <Text fontSize={13} color="$gray10" numberOfLines={1} flex={1}>
          {title}
        </Text>
        {icon ? (
          <YStack items="center" justify="center" width={32} height={32} rounded={8} bg="$gray2">
            {icon}
          </YStack>
        ) : null}
        {extra}
      </XStack>

      <XStack items="flex-end" gap={6} flexWrap="wrap">
        <Text fontSize={24} fontWeight="600" lineHeight={30} color="$color">
          {value}
        </Text>
        {suffix ? (
          <Text fontSize={13} color="$gray10" mb={3}>
            {suffix}
          </Text>
        ) : null}
      </XStack>

      {trend ? <TrendHint trend={trend} /> : null}

      {footer ? <YStack>{footer}</YStack> : null}
    </YStack>
  )
}
