import type { ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { useContainerWidth } from '@/components/useContainerWidth'

export type MetricGridItem = {
  label: string
  /** 单位：按 `unitPlacement` 显示在数值下方或右侧 */
  unit?: ReactNode
  value: ReactNode
}

export type MetricGridProps = {
  /** 宽屏列数（参考页看板为 5 列等宽栅格） */
  columns?: number
  /** 顶部 1px 分隔线（参考页 energy-kpis 有，history-stats 没有） */
  divider?: boolean
  gap?: number
  items: MetricGridItem[]
  /** 最小列宽：放不下就降列数，避免标题/数值被挤到换行 */
  minCellWidth?: number
  /** 手机（<768）列数，参考页为 2 */
  mobileColumns?: number
  /** `below`：标题 / 数值 / 单位三行；`inline`：数值与单位同一行 */
  unitPlacement?: 'below' | 'inline'
}

/**
 * Ant Design 统计栅格的 Tamagui 版：等宽单元格、可换行。
 *
 * 参考页用 `grid-template-columns: repeat(5, minmax(0, 1fr))`，RN 没有 CSS grid，
 * 这里改成「按实测宽度算等宽格子 + flexWrap」，因此不会出现最后一行被拉满、
 * 或卡片被挤成两行数字的错乱（这也是之前套 `Statistic` 卡片的问题）。
 */
export function MetricGrid({
  columns = 5,
  divider = false,
  gap = 8,
  items,
  minCellWidth = 92,
  mobileColumns = 2,
  unitPlacement = 'below',
}: MetricGridProps) {
  const { width: windowWidth } = useWindowDimensions()
  const mobile = windowWidth < 768
  const { width, onLayout } = useContainerWidth()

  const candidates = mobile ? [mobileColumns] : [columns, 3, 2]
  const fits = (count: number) => width === 0 || (width - (count - 1) * gap) / count >= minCellWidth
  const columnsNow = candidates.find(fits) ?? candidates[candidates.length - 1] ?? 1
  const cellWidth =
    width > 0 ? Math.floor((width - (columnsNow - 1) * gap) / columnsNow) : undefined

  return (
    <YStack
      width="100%"
      gap={gap}
      pt={divider ? 16 : 0}
      borderTopWidth={divider ? 1 : 0}
      borderColor="$borderColor"
    >
      <XStack width="100%" flexWrap="wrap" gap={gap} onLayout={onLayout}>
        {items.map((item, index) => (
          <YStack key={`${item.label}-${index}`} width={cellWidth} minW={0} gap={0}>
            <Text fontSize={13} lineHeight={18} maxFontSizeMultiplier={1.3} color="$gray10" numberOfLines={1}>
              {item.label}
            </Text>

            {unitPlacement === 'inline' ? (
              <XStack items="flex-end" gap={4} mt={10}>
                <Text fontSize={23} fontWeight="600" lineHeight={28} color="$color" numberOfLines={1}>
                  {item.value}
                </Text>
                {item.unit ? (
                  <Text fontSize={13} lineHeight={18} color="$gray9" mb={2}>
                    {item.unit}
                  </Text>
                ) : null}
              </XStack>
            ) : (
              <>
                <Text
                  mt={8}
                  fontSize={23}
                  fontWeight="600"
                  lineHeight={29}
                  color="$color"
                  numberOfLines={1}
                >
                  {item.value}
                </Text>
                {item.unit ? (
                  <Text mt={3} fontSize={13} lineHeight={18} maxFontSizeMultiplier={1.3} color="$gray9">
                    {item.unit}
                  </Text>
                ) : null}
              </>
            )}
          </YStack>
        ))}
      </XStack>
    </YStack>
  )
}
