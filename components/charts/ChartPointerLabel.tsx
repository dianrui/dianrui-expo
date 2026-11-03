import { Text, YStack } from 'tamagui'

export type ChartPointerLabelProps = {
  /** gifted-charts 传入的当前指针数据 */
  items: Array<{ value?: number }>
  format?: (value: number) => string
  /** 第二个序列（柱 + 折线的组合图） */
  formatSecondary?: (value: number) => string
}

/**
 * 图表点按后的数值气泡。
 *
 * 手机上柱顶/折点的小字看不清，点一下就能看到精确数值；
 * 双序列时同时给出两个值。
 */
export function ChartPointerLabel({ items, format }: ChartPointerLabelProps) {
  const values = (items ?? [])
    .map((item) => Number(item?.value ?? 0))
    .filter((value) => Number.isFinite(value))

  const formatValue = (value: number) => (format ? format(value) : String(Math.round(value * 100) / 100))

  return (
    <YStack
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={8}
      px={8}
      py={5}
      gap={2}
      shadowColor="$shadowColor"
      shadowOpacity={0.16}
      shadowRadius={8}
      shadowOffset={{ width: 0, height: 2 }}
      elevation={6}
    >
      {values.length === 0 ? (
        <Text fontSize={12} color="$gray10">
          -
        </Text>
      ) : (
        values.slice(0, 2).map((value, index) => (
          <Text
            key={index}
            fontSize={index === 0 ? 13 : 12}
            fontWeight={index === 0 ? '600' : '400'}
            color={index === 0 ? '$color' : '$gray10'}
            numberOfLines={1}
          >
            {formatValue(value)}
          </Text>
        ))
      )}
    </YStack>
  )
}
