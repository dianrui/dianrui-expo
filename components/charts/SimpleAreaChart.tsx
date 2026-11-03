import { useMemo } from 'react'
import { ScrollView, View } from 'react-native'
import { LineChart } from 'react-native-gifted-charts'
import { Text, XStack, YStack } from 'tamagui'

import {
  chartCanvasWidth,
  DESKTOP_POINT_WIDTH,
  MIN_CHART_WIDTH,
  PHONE_POINT_WIDTH,
  plotHeight,
  useChartColors,
  visibleLabel,
} from '@/components/charts/chartKit'
import { ChartAxisLabel } from '@/components/charts/ChartAxisLabel'
import { ChartPointerLabel } from '@/components/charts/ChartPointerLabel'
import { useContainerWidth } from '@/components/useContainerWidth'
import { useBreakpoints } from '@/context/BreakpointsContext'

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

/** 左侧留白，和旧的 SVG 版 `padL` 对齐 */
const Y_AXIS_WIDTH = 40
/** 刻度文字容器宽度：比刻度间距宽，文字才能完整居中显示 */
const LABEL_BOX_WIDTH = 64
/** 首尾刻度的半宽留白，否则第一个 / 最后一个刻度会被滚动容器裁掉 */
const SIDE_GUTTER = LABEL_BOX_WIDTH / 2

type Series = { name: string; data: number[]; color: string }

type SimpleAreaChartProps = {
  series: Series[]
  height?: number
  categories?: string[]
}

/**
 * 多序列面积图：基于 `react-native-gifted-charts` 的 `LineChart`（`dataSet`）。
 *
 * 曲线用渐隐填充（同旧的 `react-native-svg` 版），不画数据点；
 * 密集时间轴由调用方用零宽字符占位，这里剔除占位后只渲染真实刻度。
 */
export function SimpleAreaChart({
  series,
  height = 310,
  categories = MONTHS,
}: SimpleAreaChartProps) {
  const { width: containerW, onLayout } = useContainerWidth(0)
  const colors = useChartColors()
  const { isPhone } = useBreakpoints()

  const pointCount = Math.max(categories.length, ...series.map((item) => item.data.length), 0)

  const { totalWidth: totalW, needsScroll } = chartCanvasWidth({
    containerWidth: containerW,
    pointCount,
    pointWidth: isPhone ? PHONE_POINT_WIDTH : DESKTOP_POINT_WIDTH,
    minWidth: isPhone ? 320 : MIN_CHART_WIDTH,
  })
  const chartW = Math.max(totalW - Y_AXIS_WIDTH, 120)
  const spacing = (chartW - SIDE_GUTTER * 2) / Math.max(pointCount - 1, 1)

  const dataSet = useMemo(() => {
    const makeLabel = (index: number) => {
      const text = visibleLabel(categories[index])
      if (!text) return undefined
      return () => (
        <ChartAxisLabel color={colors.label} text={text} width={LABEL_BOX_WIDTH} />
      )
    }

    // 刻度只由第一组数据的 labelComponent 渲染（gifted-charts 的约定）
    return series.map((item, seriesIndex) => ({
      areaChart: true,
      color: item.color,
      curved: false,
      data: Array.from({ length: pointCount }, (_, index) => ({
        label: '',
        labelComponent: seriesIndex === 0 ? makeLabel(index) : undefined,
        value: Number.isFinite(item.data[index]) ? Number(item.data[index]) : 0,
      })),
      dataPointsRadius: 0,
      endFillColor: item.color,
      endOpacity: 0.02,
      hideDataPoints: true,
      startFillColor: item.color,
      startOpacity: 0.45,
      thickness: 2,
    }))
  }, [categories, colors.label, pointCount, series])

  if (pointCount === 0 || series.length === 0) return null

  const chart = (
    <View style={{ width: totalW }}>
      <LineChart
        backgroundColor="transparent"
        dataSet={dataSet}
        disableScroll
        endSpacing={SIDE_GUTTER}
        height={plotHeight(height)}
        hideYAxisText
        initialSpacing={SIDE_GUTTER}
        isAnimated={false}
        pointerConfig={{
          pointerStripColor: colors.grid,
          pointerStripWidth: 1,
          pointerColor: series[0]?.color,
          radius: 4,
          pointerLabelWidth: 120,
          pointerLabelHeight: 48,
          autoAdjustPointerLabelPosition: true,
          pointerLabelComponent: (items: Array<{ value?: number }>) => (
            <ChartPointerLabel items={items} />
          ),
        }}
        noOfSections={4}
        rulesColor={colors.grid}
        rulesType="solid"
        showScrollIndicator={false}
        spacing={spacing}
        width={chartW}
        xAxisThickness={0}
        xAxisTextNumberOfLines={1}
        yAxisLabelWidth={Y_AXIS_WIDTH}
        yAxisThickness={0}
      />
    </View>
  )

  return (
    <YStack gap="$3" overflow="hidden" width="100%" onLayout={onLayout}>
      <XStack gap="$4" flexWrap="wrap">
        {series.map((item) => (
          <XStack key={item.name} items="center" gap="$2">
            <YStack width={10} height={10} rounded={999} bg={item.color as never} />
            <Text fontSize={13} color="$gray10">
              {item.name}
            </Text>
          </XStack>
        ))}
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
