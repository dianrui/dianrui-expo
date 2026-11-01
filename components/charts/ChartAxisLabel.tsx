import { Text as RNText } from 'react-native'

export type ChartAxisLabelProps = {
  text: string
  color: string
  /** 标签容器宽度：比刻度间距宽，文字才能完整居中显示（默认 64） */
  width?: number
}

/**
 * 图表 x 轴刻度文字。
 *
 * gifted-charts 给每个刻度留的宽度只有刻度间距，长刻度（`00:00`、`01-01`）
 * 会被裁成 `00…`；这里用固定宽度 + 居中，溢出部分由图表容器自己处理。
 * `maxWidth` 必须显式给 —— react-native-web 的单行 `Text` 默认 `maxWidth: 100%`。
 */
export function ChartAxisLabel({ text, color, width = 64 }: ChartAxisLabelProps) {
  return (
    <RNText
      numberOfLines={1}
      style={{
        alignSelf: 'center',
        color,
        fontSize: 10,
        maxWidth: width,
        textAlign: 'center',
        width,
      }}
    >
      {text}
    </RNText>
  )
}
