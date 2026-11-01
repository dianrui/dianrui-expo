import { useThemeMode } from '@/context/ThemeContext'
import { gray } from '@/theme/colors'

/**
 * 卡片内图表的最小绘制宽度：容器比它更窄时横向滚动，
 * 避免柱子和刻度文字被压扁。
 */
export const MIN_CHART_WIDTH = 560

/**
 * gifted-charts 的 `height` 只表示绘图区高度，坐标轴标签会额外把组件撑高
 * （实测约 `1.05 × height + 13`）。这里反算绘图区高度，
 * 保证图表整体高度仍然等于调用方传入的 `height`。
 */
export function plotHeight(totalHeight: number) {
  return Math.max(60, Math.round((totalHeight - 13) / 1.05))
}

/** 跟随明暗主题的网格线 / 刻度文字 / 空轨道颜色。 */
export function useChartColors() {
  const { resolvedTheme } = useThemeMode()
  const dark = resolvedTheme === 'dark'
  return {
    dark,
    grid: dark ? gray[800] : gray[200],
    label: dark ? gray[400] : gray[500],
    track: dark ? gray[800] : gray[100],
  }
}

/** 把上限向上取到一个「整」刻度（同 ECharts 的 nice 轴），柱子不会贴着图框。 */
export function niceMax(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const normalized = value / magnitude
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  const step = steps.find((item) => item >= normalized) ?? 10
  return step * magnitude
}

/**
 * 等分绘图区，算出柱宽与柱间距：`count` 根柱子正好铺满 `plotWidth`。
 * `ratio` 是柱宽占单槽的比例，`maxWidth` 防止柱子过胖。
 */
export function barGeometry(
  plotWidth: number,
  count: number,
  ratio = 0.56,
  maxWidth = 46
) {
  const slot = Math.max(plotWidth, 40) / Math.max(count, 1)
  const barWidth = Math.max(3, Math.min(maxWidth, slot * ratio))
  return { barWidth, spacing: Math.max(2, slot - barWidth), slot }
}

/**
 * 调用方对密集时间轴用零宽字符占位（只显示一部分刻度），
 * 渲染前把占位字符剔掉。
 */
export function visibleLabel(label: string | undefined) {
  return (label ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '')
}
