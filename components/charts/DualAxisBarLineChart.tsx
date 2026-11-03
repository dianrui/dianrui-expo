import { useMemo } from 'react'
import { ScrollView, View } from 'react-native'
import { BarChart } from 'react-native-gifted-charts'
import { Text, XStack, YStack } from 'tamagui'

import {
  barGeometry,
  chartCanvasWidth,
  DESKTOP_POINT_WIDTH,
  MIN_CHART_WIDTH,
  niceMax,
  PHONE_POINT_WIDTH,
  plotHeight,
  useChartColors,
  visibleLabel,
} from '@/components/charts/chartKit'
import { ChartAxisLabel } from '@/components/charts/ChartAxisLabel'
import { ChartPointerLabel } from '@/components/charts/ChartPointerLabel'
import { useContainerWidth } from '@/components/useContainerWidth'
import { useBreakpoints } from '@/context/BreakpointsContext'

/** 左右两侧刻度留白，和旧的 SVG 版 `padL` / `padR` 对齐 */
const Y_AXIS_WIDTH = 46
const TICK_COUNT = 4

export type DualAxisSeries = {
  color: string
  data: number[]
  name?: string
}

export type DualAxisBarLineChartProps = {
  /** 柱状序列，使用左侧 y 轴 */
  bar: DualAxisSeries
  /** 折线序列，使用右侧 y 轴（只画线，不画数据点） */
  line: DualAxisSeries
  categories: string[]
  height?: number
  /** 左轴刻度文案 */
  barFormatter?: (value: number) => string
  /** 右轴刻度文案 */
  lineFormatter?: (value: number) => string
  /** x 轴最多显示多少个文字标签（数据点多时自动抽稀） */
  maxCategoryLabels?: number
}

/**
 * 双 y 轴「柱 + 折线」组合图：基于 `react-native-gifted-charts` 的 `BarChart`
 * （`showLine` + `secondaryYAxis` + `lineConfig.isSecondary`）。
 *
 * 柱子读左轴，折线读右轴，两者量纲不同各用一根轴——对应电站清洗分析里
 * 「当日损失电费（元）柱状 + 电站污染度（%）曲线」。
 */
export function DualAxisBarLineChart({
  bar,
  line,
  categories,
  height = 300,
  barFormatter = (value) => String(Math.round(value)),
  lineFormatter = (value) => String(Math.round(value)),
  maxCategoryLabels = 12,
}: DualAxisBarLineChartProps) {
  const { width: containerW, onLayout } = useContainerWidth(0)
  const colors = useChartColors()
  const { isPhone } = useBreakpoints()

  const count = Math.max(categories.length, bar.data.length, line.data.length, 1)

  const { totalWidth: totalW, needsScroll } = chartCanvasWidth({
    containerWidth: containerW,
    pointCount: count,
    pointWidth: isPhone ? PHONE_POINT_WIDTH : DESKTOP_POINT_WIDTH,
    minWidth: isPhone ? 320 : MIN_CHART_WIDTH,
  })
  const chartW = Math.max(totalW - Y_AXIS_WIDTH * 2, 120)
  const xFontSize = isPhone ? 11 : 10
  const yFontSize = isPhone ? 10 : 9

  const labelStep = Math.max(1, Math.ceil(count / maxCategoryLabels))

  const { bars, lineData, barMax, lineMax, barWidth, spacing } = useMemo(() => {
    const geometry = barGeometry(chartW, count, 0.5, 18)
    return {
      bars: Array.from({ length: count }, (_, index) => {
        const label = index % labelStep === 0 ? visibleLabel(categories[index]) : ''
        return {
          label: '',
          labelComponent: label
            ? () => <ChartAxisLabel color={colors.label} text={label} />
            : undefined,
          value: Number(bar.data[index] ?? 0),
        }
      }),
      lineData: Array.from({ length: count }, (_, index) => ({
        value: Number(line.data[index] ?? 0),
      })),
      barMax: niceMax(Math.max(...bar.data, 0)),
      lineMax: niceMax(Math.max(...line.data, 0)),
      ...geometry,
    }
  }, [bar.data, categories, chartW, colors.label, count, labelStep, line.data])

  if (bar.data.length === 0 && line.data.length === 0) return null

  const chart = (
    <View style={{ width: totalW }}>
      <BarChart
        backgroundColor="transparent"
        barBorderRadius={2}
        barWidth={barWidth}
        data={bars}
        disableScroll
        endSpacing={0}
        formatYLabel={(label) => barFormatter(Number(label))}
        frontColor={bar.color}
        height={plotHeight(height)}
        initialSpacing={0}
        isAnimated={false}
        pointerConfig={{
          pointerStripColor: colors.grid,
          pointerStripWidth: 1,
          pointerColor: bar.color,
          radius: 4,
          pointerLabelWidth: 120,
          pointerLabelHeight: 48,
          autoAdjustPointerLabelPosition: true,
          pointerLabelComponent: (items: Array<{ value?: number }>) => (
            <ChartPointerLabel items={items} format={barFormatter} />
          ),
        }}
        lineConfig={{
          color: line.color,
          curved: false,
          dataPointsRadius: 0,
          hideDataPoints: true,
          isSecondary: true,
          thickness: 2,
        }}
        lineData={lineData}
        maxValue={barMax}
        noOfSections={TICK_COUNT}
        rulesColor={colors.grid}
        rulesType="solid"
        secondaryYAxis={{
          formatYLabel: (label) => lineFormatter(Number(label)),
          maxValue: lineMax,
          noOfSections: TICK_COUNT,
          yAxisLabelWidth: Y_AXIS_WIDTH,
          yAxisTextStyle: { color: line.color, fontSize: yFontSize },
        }}
        showLine
        showScrollIndicator={false}
        spacing={spacing}
        width={chartW}
        xAxisLabelTextStyle={{ color: colors.label, fontSize: xFontSize }}
        xAxisThickness={0}
        yAxisLabelWidth={Y_AXIS_WIDTH}
        yAxisTextStyle={{ color: colors.label, fontSize: yFontSize }}
        yAxisThickness={0}
      />
    </View>
  )

  return (
    <YStack gap="$3" overflow="hidden" width="100%" onLayout={onLayout}>
      <XStack gap="$4" flexWrap="wrap" items="center">
        <XStack items="center" gap="$2">
          <YStack width={10} height={10} rounded={2} bg={bar.color as never} />
          <Text fontSize={13} color="$gray10">
            {bar.name}
          </Text>
        </XStack>
        <XStack items="center" gap="$2">
          <YStack width={16} height={0} borderTopWidth={2} borderColor={line.color as never} />
          <Text fontSize={13} color="$gray10">
            {line.name}
          </Text>
        </XStack>
      </XStack>
      {containerW === 0 ? null : needsScroll ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={isPhone}>
          {chart}
        </ScrollView>
      ) : (
        chart
      )}
    </YStack>
  )
}
