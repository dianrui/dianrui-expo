import Svg, {
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from 'react-native-svg'

export type FunnelItem = {
  color: string
  name: string
  proportion: number
  value: number
}

/** 与原站 funnel-chart.vue 保持同一套几何参数，保证 5 层圆锥在图表区内居中 */
const CENTER_X = 62
const TOP_Y = 14
const ROW_HEIGHT = 22
const TOP_HALF_WIDTH = 50
const BOTTOM_HALF_WIDTH = 18
/** 文字基线偏移：字号 11 时 +3 才能让数字落在每层的垂直中心 */
const TEXT_BASELINE = 3

function shade(color: string, amount: number) {
  const value = color.replace('#', '')
  const red = Math.max(0, Number.parseInt(value.slice(0, 2), 16) - amount)
  const green = Math.max(0, Number.parseInt(value.slice(2, 4), 16) - amount)
  const blue = Math.max(0, Number.parseInt(value.slice(4, 6), 16) - amount)
  return `rgb(${red}, ${green}, ${blue})`
}

export function FunnelChart({ items }: { items: FunnelItem[] }) {
  const segments = items.map((item, index) => {
    const y0 = TOP_Y + index * ROW_HEIGHT
    const y1 = y0 + ROW_HEIGHT
    const w0 = TOP_HALF_WIDTH - ((TOP_HALF_WIDTH - BOTTOM_HALF_WIDTH) * index) / items.length
    const w1 =
      TOP_HALF_WIDTH - ((TOP_HALF_WIDTH - BOTTOM_HALF_WIDTH) * (index + 1)) / items.length
    return {
      ...item,
      centerY: y0 + ROW_HEIGHT / 2,
      label: `${'-'.repeat(index + 1)}${item.name} ${item.value}串`,
      path: `M ${CENTER_X - w0} ${y0} L ${CENTER_X + w0} ${y0} L ${CENTER_X + w1} ${y1} L ${CENTER_X - w1} ${y1} Z`,
      percent: `${Math.round(item.proportion * 10) / 10}%`,
      shine: `M ${CENTER_X + TOP_HALF_WIDTH - 8} ${y0} L ${CENTER_X + TOP_HALF_WIDTH} ${y0} L ${CENTER_X + TOP_HALF_WIDTH - 29} ${y1} L ${CENTER_X + TOP_HALF_WIDTH - 37} ${y1} Z`,
      y0,
    }
  })

  return (
    <Svg width="100%" height={160} viewBox="0 0 230 140">
      <Defs>
        {segments.map((segment, index) => (
          <LinearGradient
            key={`gradient-${index}`}
            id={`funnel-gradient-${index}`}
            x1="0"
            x2="1"
            y1="0"
            y2="0"
          >
            <Stop offset="0%" stopColor={shade(segment.color, 18)} />
            <Stop offset="55%" stopColor={segment.color} />
            <Stop offset="100%" stopColor={shade(segment.color, 28)} />
          </LinearGradient>
        ))}
        <LinearGradient id="funnel-top" x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0%" stopColor="#7ce0c0" />
          <Stop offset="55%" stopColor="#60D8AA" />
          <Stop offset="100%" stopColor="#43c69a" />
        </LinearGradient>
      </Defs>

      <G transform="translate(0, 8)">
        <Ellipse
          cx={CENTER_X}
          cy={TOP_Y}
          rx={TOP_HALF_WIDTH}
          ry={8}
          fill="url(#funnel-top)"
        />

        {segments.map((segment, index) => (
          <G key={segment.name}>
            <Path d={segment.path} fill={`url(#funnel-gradient-${index})`} />
            <Path d={segment.shine} fill="#ffffff" opacity={0.13} />
            <SvgText
              x={CENTER_X}
              y={segment.centerY + TEXT_BASELINE}
              fontSize={11}
              fontWeight={600}
              fill="#ffffff"
              textAnchor="middle"
            >
              {segment.percent}
            </SvgText>
            <SvgText
              x={CENTER_X + TOP_HALF_WIDTH + 14}
              y={segment.centerY + TEXT_BASELINE}
              fontSize={11}
              fill="#424242"
            >
              {segment.label}
            </SvgText>
          </G>
        ))}
      </G>
    </Svg>
  )
}
