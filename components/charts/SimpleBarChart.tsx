import { useMemo } from 'react'
import { ScrollView, View } from 'react-native'
import { BarChart } from 'react-native-gifted-charts'
import { YStack } from 'tamagui'

import {
  barGeometry,
  MIN_CHART_WIDTH,
  niceMax,
  plotHeight,
  useChartColors,
  visibleLabel,
} from '@/components/charts/chartKit'
import { ChartAxisLabel } from '@/components/charts/ChartAxisLabel'
import { useContainerWidth } from '@/components/useContainerWidth'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

const MONTHS = [
  '1月',
  '2月',
  '3月',
  '4月',
  '5月',
  '6月',
  '7月',
  '8月',
  '9月',
  '10月',
  '11月',
  '12月',
]

/** 左侧刻度留白，和旧的 SVG 版 `padL` 对齐 */
const Y_AXIS_WIDTH = 36

type SimpleBarChartProps = {
  data: number[]
  height?: number
  color?: string
  categories?: string[]
}

/**
 * 单序列柱状图：基于 `react-native-gifted-charts` 的 `BarChart`。
 *
 * 宽度由父容器实测宽度决定（窄屏横向滚动），柱子等分绘图区，
 * 只保留横向网格与月份刻度，视觉上与原 SVG 版一致。
 */
export function SimpleBarChart({
  data,
  height = 180,
  color,
  categories = MONTHS,
}: SimpleBarChartProps) {
  const { width: containerW, onLayout } = useContainerWidth(0)
  const colors = useChartColors()
  const { brandColor } = useTemplateConfig()
  const barColor = color ?? brandColor

  const needsScroll = containerW > 0 && containerW < MIN_CHART_WIDTH
  const totalW = needsScroll || containerW === 0 ? MIN_CHART_WIDTH : containerW
  const chartW = Math.max(totalW - Y_AXIS_WIDTH, 120)

  const { bars, max, barWidth, spacing } = useMemo(() => {
    const geometry = barGeometry(chartW, data.length)
    return {
      bars: data.map((value, index) => {
        const label = visibleLabel(categories[index])
        return {
          label: '',
          labelComponent: label
            ? () => <ChartAxisLabel color={colors.label} text={label} />
            : undefined,
          value,
        }
      }),
      max: niceMax(Math.max(...data, 1)),
      ...geometry,
    }
  }, [categories, chartW, colors.label, data])

  if (data.length === 0) return null

  const chart = (
    <View style={{ width: totalW }}>
      <BarChart
        backgroundColor="transparent"
        barBorderRadius={4}
        barWidth={barWidth}
        data={bars}
        disableScroll
        endSpacing={0}
        frontColor={barColor}
        height={plotHeight(height)}
        hideYAxisText
        initialSpacing={0}
        isAnimated={false}
        maxValue={max}
        noOfSections={4}
        rulesColor={colors.grid}
        rulesType="solid"
        showScrollIndicator={false}
        spacing={spacing}
        width={chartW}
        xAxisLabelTextStyle={{ color: colors.label, fontSize: 10 }}
        xAxisThickness={0}
        yAxisLabelWidth={Y_AXIS_WIDTH}
        yAxisThickness={0}
      />
    </View>
  )

  return (
    <YStack overflow="hidden" width="100%" onLayout={onLayout}>
      {containerW === 0 ? null : needsScroll ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {chart}
        </ScrollView>
      ) : (
        chart
      )}
    </YStack>
  )
}
