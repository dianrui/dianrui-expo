import { useMemo } from 'react'
import { ScrollView, Text as RNText, View } from 'react-native'
import { BarChart } from 'react-native-gifted-charts'
import { YStack } from 'tamagui'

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

/** 左侧刻度留白，和旧的 SVG 版 `padL` 对齐 */
const Y_AXIS_WIDTH = 38
const TICK_COUNT = 4
/** 柱顶数值的容器宽度：比柱子宽，`188.0` 这类文案才不会被截断 */
const TOP_LABEL_WIDTH = 56

export type BarLineSeries = {
  color: string
  data: number[]
  name?: string
}

export type BarLineChartProps = {
  /** 柱状序列（参考页的「发电完成」） */
  bar: BarLineSeries
  /** 折线序列（参考页的「发电目标」，虚线） */
  line?: BarLineSeries
  /** x 轴刻度（如 1月 / 2月 …） */
  categories: string[]
  height?: number
  /** 柱顶数值文案 */
  valueFormatter?: (value: number) => string
  /** y 轴刻度文案 */
  yFormatter?: (value: number) => string
}

/**
 * 柱 + 折线组合图：基于 `react-native-gifted-charts` 的 `BarChart`
 * （`showLine` + `lineConfig`）。
 *
 * 柱子带柱顶数值，折线用虚线画目标值，y 轴刻度由 `formatYLabel` 统一格式化，
 * 与 Ant Design Vue 参考页里 ECharts 的「发电完成 + 发电目标」图对应。
 */
export function BarLineChart({
  bar,
  line,
  categories,
  height = 200,
  valueFormatter = (value) => String(Math.round(value * 10) / 10),
  yFormatter = (value) => String(Math.round(value)),
}: BarLineChartProps) {
  const { width: containerW, onLayout } = useContainerWidth(0)
  const colors = useChartColors()
  const { isPhone } = useBreakpoints()
  const count = Math.max(categories.length, bar.data.length, line?.data.length ?? 0, 1)

  // 手机端按「点数 × 30px」抬高画布并横向滚动，刻度才不会叠在一起。
  const { totalWidth: totalW, needsScroll } = chartCanvasWidth({
    containerWidth: containerW,
    pointCount: count,
    pointWidth: isPhone ? PHONE_POINT_WIDTH : DESKTOP_POINT_WIDTH,
    minWidth: isPhone ? 320 : MIN_CHART_WIDTH,
  })
  const chartW = Math.max(totalW - Y_AXIS_WIDTH, 120)
  const xFontSize = isPhone ? 11 : 10
  const yFontSize = isPhone ? 10 : 9

  const { bars, lineData, max, barWidth, spacing } = useMemo(() => {
    const geometry = barGeometry(chartW, count, 0.34, 16)
    return {
      bars: Array.from({ length: count }, (_, index) => {
        const value = Number(bar.data[index] ?? 0)
        const label = visibleLabel(categories[index])
        return {
          label: '',
          labelComponent: label
            ? () => <ChartAxisLabel color={colors.label} text={label} />
            : undefined,
          topLabelComponent: () => (
            <RNText numberOfLines={1} style={{ color: colors.label, fontSize: 9 }}>
              {valueFormatter(value)}
            </RNText>
          ),
          // 柱顶容器默认只有柱宽，数值会被截断；加宽、居中并上抬，避免压住折线
          topLabelContainerStyle: {
            left: (geometry.barWidth - TOP_LABEL_WIDTH) / 2,
            transform: [{ translateY: -6 }],
            width: TOP_LABEL_WIDTH,
          },
          value,
        }
      }),
      lineData: Array.from({ length: count }, (_, index) => ({
        value: Number(line?.data[index] ?? 0),
      })),
      max: niceMax(Math.max(...bar.data, ...(line?.data ?? []), 0)),
      ...geometry,
    }
  }, [bar.data, categories, chartW, colors.label, count, line?.data, valueFormatter])

  if (bar.data.length === 0) return null

  const showLine = Boolean(line && line.data.length > 1)

  const chart = (
    <View style={{ width: totalW }}>
      <BarChart
        backgroundColor="transparent"
        barBorderRadius={barWidth / 2}
        barWidth={barWidth}
        data={bars}
        disableScroll
        endSpacing={0}
        formatYLabel={(label) => yFormatter(Number(label))}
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
            <ChartPointerLabel items={items} format={valueFormatter} />
          ),
        }}
        lineConfig={{
          color: line?.color,
          curved: false,
          dataPointsColor: line?.color,
          dataPointsRadius: 2.5,
          hideDataPoints: false,
          strokeDashArray: [5, 4],
          thickness: 1.5,
        }}
        lineData={showLine ? lineData : undefined}
        maxValue={max}
        noOfSections={TICK_COUNT}
        rulesColor={colors.grid}
        rulesType="solid"
        showLine={showLine}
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
    <YStack overflow="hidden" width="100%" onLayout={onLayout}>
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
