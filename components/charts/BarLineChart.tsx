import { ScrollView } from 'react-native'
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg'
import { YStack } from 'tamagui'

import { useContainerWidth } from '@/components/useContainerWidth'
import { useThemeMode } from '@/context/ThemeContext'
import { gray } from '@/theme/colors'

const MIN_CHART_W = 460
const TICK_COUNT = 4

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

/** 把最大值向上取到一个「整」刻度，柱顶不会贴着图框（同 ECharts 的 nice 轴） */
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
 * 柱 + 折线组合图：Ant Design Vue 参考页里 ECharts 的「发电完成柱状 +
 * 发电目标虚线」图（`bar` + `line` 两组 series、无图例、柱顶带数值标签）。
 *
 * 用 `react-native-svg` 直接绘制，窄容器时横向滚动，不依赖 Web 图表库。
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
  const { resolvedTheme } = useThemeMode()
  const needsScroll = containerW > 0 && containerW < MIN_CHART_W
  const chartW = needsScroll || containerW === 0 ? MIN_CHART_W : containerW

  const padL = 38
  const padR = 10
  const padT = 18
  const padB = 26
  const innerH = Math.max(40, height - padT - padB)
  const plotW = Math.max(40, chartW - padL - padR)
  const count = Math.max(categories.length, bar.data.length, 1)
  const groupW = plotW / count
  const barW = Math.min(16, Math.max(6, groupW * 0.34))

  const maxValue = Math.max(
    ...bar.data,
    ...(line?.data ?? []),
    0
  )
  const max = niceMax(maxValue)

  const grid = resolvedTheme === 'dark' ? gray[800] : gray[200]
  const label = resolvedTheme === 'dark' ? gray[400] : gray[500]
  const barBack = resolvedTheme === 'dark' ? gray[800] : gray[100]

  const toY = (value: number) => padT + innerH - (Math.max(value, 0) / max) * innerH
  const centerX = (index: number) => padL + groupW * (index + 0.5)

  const linePoints = (line?.data ?? []).map((value, index) => ({
    x: centerX(index),
    y: toY(value),
  }))

  const svg = (
    <Svg width={chartW} height={height}>
      {/* 横向网格 + y 轴刻度 */}
      {Array.from({ length: TICK_COUNT + 1 }, (_, index) => {
        const tickValue = (max / TICK_COUNT) * index
        const y = toY(tickValue)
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
        const tickValue = (max / TICK_COUNT) * index
        return (
          <SvgText
            key={`tick-${index}`}
            x={padL - 6}
            y={toY(tickValue) + 3}
            fill={label}
            fontSize={9}
            textAnchor="end"
          >
            {yFormatter(tickValue)}
          </SvgText>
        )
      })}

      {/* 柱：背景轨 + 数值 + 柱体 */}
      {bar.data.map((value, index) => {
        const x = centerX(index) - barW / 2
        return (
          <Rect
            key={`bar-back-${index}`}
            x={x}
            y={padT}
            width={barW}
            height={innerH}
            rx={barW / 2}
            fill={barBack}
          />
        )
      })}
      {bar.data.map((value, index) => {
        const x = centerX(index) - barW / 2
        const y = toY(value)
        return (
          <Rect
            key={`bar-${index}`}
            x={x}
            y={y}
            width={barW}
            height={Math.max(padT + innerH - y, 2)}
            rx={barW / 2}
            fill={bar.color}
          />
        )
      })}

      {/* 折线：目标值 */}
      {linePoints.length > 1 ? (
        <Path
          d={linePath(linePoints)}
          stroke={line?.color ?? grid}
          strokeWidth={1.5}
          strokeDasharray="5 4"
          fill="none"
        />
      ) : null}
      {linePoints.map((point, index) => (
        <Circle
          key={`line-dot-${index}`}
          cx={point.x}
          cy={point.y}
          r={3}
          fill={resolvedTheme === 'dark' ? gray[900] : '#fff'}
          stroke={line?.color ?? grid}
          strokeWidth={1.5}
        />
      ))}

      {/* 柱顶数值画在折线之上，避免虚线穿过文字影响可读性 */}
      {bar.data.map((value, index) => (
        <SvgText
          key={`bar-label-${index}`}
          x={centerX(index)}
          y={toY(value) - 5}
          fill={label}
          fontSize={9}
          textAnchor="middle"
        >
          {valueFormatter(value)}
        </SvgText>
      ))}

      {/* x 轴刻度 */}
      {categories.map((category, index) => (
        <SvgText
          key={`x-${category}-${index}`}
          x={centerX(index)}
          y={height - 6}
          fill={label}
          fontSize={10}
          textAnchor="middle"
        >
          {category}
        </SvgText>
      ))}
    </Svg>
  )

  return (
    <YStack width="100%" onLayout={onLayout} overflow="hidden">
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
