import type { ReactNode } from 'react'
import { ScrollView, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

export type DataTableColumn<T> = {
  key: string
  title: string
  width?: number
  render: (row: T) => ReactNode
}

/**
 * Lightweight responsive table: scrollable columns on desktop, stacked
 * label/value cards on narrow screens. Keeps mobile usable without a
 * virtualization dependency for these modest admin lists.
 */
export function DataTable<T extends { id: string }>({
  columns,
  rows,
}: {
  columns: DataTableColumn<T>[]
  rows: T[]
}) {
  const { width } = useWindowDimensions()
  const wide = width >= 900
  const totalWidth = columns.reduce((sum, column) => sum + (column.width ?? 140), 0)

  if (!wide) {
    return (
      <YStack gap={10} width="100%">
        {rows.map((row) => (
          <YStack
            key={row.id}
            rounded={12}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={14}
            gap={8}
          >
            {columns.map((column) => (
              <XStack key={column.key} gap={10} items="flex-start">
                <Text width={110} fontSize={12} color="$gray10">
                  {column.title}
                </Text>
                <XStack flex={1} minW={0} justify="flex-end">
                  {column.render(row)}
                </XStack>
              </XStack>
            ))}
          </YStack>
        ))}
      </YStack>
    )
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <YStack minW={totalWidth}>
        <XStack bg="$gray2" borderBottomWidth={1} borderColor="$borderColor">
          {columns.map((column) => (
            <XStack key={column.key} width={column.width ?? 140} px={10} py={9}>
              <Text fontSize={12} fontWeight="600" color="$gray10">
                {column.title}
              </Text>
            </XStack>
          ))}
        </XStack>
        {rows.map((row) => (
          <XStack
            key={row.id}
            borderBottomWidth={1}
            borderColor="$borderColor"
            items="center"
          >
            {columns.map((column) => (
              <XStack key={column.key} width={column.width ?? 140} px={10} py={8}>
                {column.render(row)}
              </XStack>
            ))}
          </XStack>
        ))}
      </YStack>
    </ScrollView>
  )
}
