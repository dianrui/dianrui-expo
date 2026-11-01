import { ScrollView } from 'react-native'
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg'
import { Text, XStack, YStack } from 'tamagui'

import { useContainerWidth } from '@/components/useContainerWidth'
import { useThemeMode } from '@/context/ThemeContext'
import { gray } from '@/theme/colors'

const MIN_CHART_W = 640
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

/** 把最大值向上取到一个「整」刻度，柱子/折线不会贴着图框（同 ECharts 的 nice 轴） */
function niceMax(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const normalized = value / magnitude
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  const step = steps.find((item) => item >= normalized) ?? 10
  return step * magnitude
}

function linePath(points: Array<{ x: number; y: number }>) {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
}

/**
 * 双 y 轴「柱 + 折线」组合图：柱子读左轴，折线读右轴，折线只画线不画点。
 *
 * 用于电站清洗分析的曲线页签——当日损失电费（元）柱状、电站污染度（%）
 * 曲线放在同一张图里，两者量纲不同，所以各自使用一根 y 轴。
 *
 * 用 `react-native-svg` 直接绘制，窄容器时横向滚动，不依赖 Web 图表库。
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
  const { resolvedTheme } = useThemeMode()
  const needsScroll = containerW > 0 && containerW < MIN_CHART_W
  const chartW = needsScroll || containerW === 0 ? MIN_CHART_W : containerW

  const padL = 46
  const padR = 46
  const padT = 16
  const padB = 28
  const innerH = Math.max(60, height - padT - padB)
  const plotW = Math.max(40, chartW - padL - padR)
  const count = Math.max(categories.length, bar.data.length, line.data.length, 1)
  const groupW = plotW / count
  const barW = Math.min(18, Math.max(3, groupW * 0.5))

  const barMax = niceMax(Math.max(...bar.data, 0))
  const lineMax = niceMax(Math.max(...line.data, 0))

  const grid = resolvedTheme === 'dark' ? gray[800] : gray[200]
  const label = resolvedTheme === 'dark' ? gray[400] : gray[500]

  const toBarY = (value: number) =>
    padT + innerH - (Math.max(value, 0) / barMax) * innerH
  const toLineY = (value: number) =>
    padT + innerH - (Math.max(value, 0) / lineMax) * innerH
  const centerX = (index: number) => padL + groupW * (index + 0.5)

  const linePoints = line.data.map((value, index) => ({
    x: centerX(index),
    y: toLineY(value),
  }))

  const labelStep = Math.max(1, Math.ceil(count / maxCategoryLabels))

  const svg = (
    <Svg width={chartW} height={height}>
      {/* 横向网格 + 左右两侧刻度（同一批网格线对应两根轴的值） */}
      {Array.from({ length: TICK_COUNT + 1 }, (_, index) => {
        const ratio = index / TICK_COUNT
        const y = padT + innerH * (1 - ratio)
        return (
          <Line
            key={`grid-${index}`}
            x1={padL}
            x2={chartW - padR}
            y1={y}
            y2={y}
            stroke={grid}
            strokeWidth={1}
          />
        )
      })}
      {Array.from({ length: TICK_COUNT + 1 }, (_, index) => {
        const ratio = index / TICK_COUNT
        const y = padT + innerH * (1 - ratio)
        return (
          <SvgText
            key={`bar-tick-${index}`}
            x={padL - 8}
            y={y + 3}
            fill={label}
            fontSize={9}
            textAnchor="end"
          >
            {barFormatter(barMax * ratio)}
          </SvgText>
        )
      })}
      {Array.from({ length: TICK_COUNT + 1 }, (_, index) => {
        const ratio = index / TICK_COUNT
        const y = padT + innerH * (1 - ratio)
        return (
          <SvgText
            key={`line-tick-${index}`}
            x={chartW - padR + 8}
            y={y + 3}
            fill={line.color}
            fontSize={9}
            textAnchor="start"
          >
            {lineFormatter(lineMax * ratio)}
          </SvgText>
        )
      })}

      {/* 柱：当日指标（左轴） */}
      {bar.data.map((value, index) => {
        const y = toBarY(value)
        return (
          <Rect
            key={`bar-${index}`}
            x={centerX(index) - barW / 2}
            y={y}
            width={barW}
            height={Math.max(padT + innerH - y, 2)}
            rx={Math.min(barW / 2, 3)}
            fill={bar.color}
          />
        )
      })}

      {/* 折线：污染度（右轴），不画数据点 */}
      {linePoints.length > 1 ? (
        <Path
          d={linePath(linePoints)}
          stroke={line.color}
          strokeWidth={2}
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : null}

      {/* x 轴刻度 */}
      {categories.map((category, index) =>
        index % labelStep === 0 ? (
          <SvgText
            key={`x-${category}-${index}`}
            x={centerX(index)}
            y={height - 8}
            fill={label}
            fontSize={10}
            textAnchor="middle"
          >
            {category}
          </SvgText>
        ) : null
      )}
    </Svg>
  )

  return (
    <YStack gap="$3" width="100%" onLayout={onLayout} overflow="hidden">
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
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {svg}
        </ScrollView>
      ) : (
        svg
      )}
    </YStack>
  )
}
