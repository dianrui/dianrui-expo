import type { ReactNode } from 'react'
import { ShoppingBag, Users } from 'lucide-react-native'
import { useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { Badge } from '@/components/ui/Badge'

function MetricIcon({ kind }: { kind: 'users' | 'orders' }) {
  const Glyph = kind === 'users' ? Users : ShoppingBag
  return (
    <YStack
      width={48}
      height={48}
      rounded={12}
      bg="$gray3"
      items="center"
      justify="center"
    >
      <Glyph color="#344054" size={22} strokeWidth={1.7} />
    </YStack>
  )
}

function MetricCard({
  kind,
  label,
  value,
  badge,
}: {
  kind: 'users' | 'orders'
  label: string
  value: string
  badge: ReactNode
}) {
  return (
    <YStack
      flex={1}
      minW={240}
      rounded={16}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={20}
    >
      <MetricIcon kind={kind} />
      <XStack mt={20} items="flex-end" justify="space-between" gap={12} width="100%">
        <YStack flex={1} minW={0}>
          <Text fontSize={14} color="$gray10" numberOfLines={1}>
            {label}
          </Text>
          <Text
            mt={8}
            fontSize={28}
            fontWeight="700"
            color="$color"
            letterSpacing={-0.4}
            numberOfLines={1}
          >
            {value}
          </Text>
        </YStack>
        {badge}
      </XStack>
    </YStack>
  )
}

export function EcommerceMetrics() {
  const { width } = useWindowDimensions()
  const two = width >= 640

  return (
    <XStack flexDirection={two ? 'row' : 'column'} gap={16} width="100%">
      <MetricCard
        kind="users"
        label="Customers"
        value="3,782"
        badge={<Badge color="success">↑ 11.01%</Badge>}
      />
      <MetricCard
        kind="orders"
        label="Orders"
        value="5,359"
        badge={<Badge color="error">↓ 9.05%</Badge>}
      />
    </XStack>
  )
}
