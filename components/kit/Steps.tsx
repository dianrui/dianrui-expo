import { Text, XStack, YStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

/**
 * Ant Design `Steps` 的横排展示（纯展示，无交互）。
 *
 * 参考页 `a-steps`：序号圆点 + 标题 + 连接线；当前步骤实心品牌色，已完成步骤
 * 显示对勾，未到的步骤灰色描边。四项等宽分配，标题允许省略，
 * 避免长文案（如「节能量确认」）把最后一步挤出容器。
 */

export type StepsItem = { title: string }

export type StepsProps = {
  items: StepsItem[]
  /** 当前步骤下标（0 起） */
  current: number
  compact?: boolean
}

/** 品牌色底上的前景色（与参考页白字一致） */
const ON_BRAND = '#ffffff'

export function Steps({ items, current, compact = false }: StepsProps) {
  const { brandColor } = useTemplateConfig()
  const iconSize = compact ? 24 : 28

  return (
    <XStack width="100%" items="center" gap={compact ? 4 : 8}>
      {items.map((item, index) => {
        const done = index < current
        const active = index === current
        const highlighted = done || active
        const last = index === items.length - 1

        return (
          <XStack
            key={item.title}
            flex={1}
            minW={0}
            items="center"
            gap={compact ? 4 : 8}
          >
            <YStack
              width={iconSize}
              height={iconSize}
              shrink={0}
              rounded={999}
              items="center"
              justify="center"
              borderWidth={1}
              borderColor={(highlighted ? brandColor : '$borderColor') as never}
              bg={(done || active ? brandColor : 'transparent') as never}
            >
              <Text
                fontSize={compact ? 11 : 13}
                fontWeight="600"
                color={(done || active ? ON_BRAND : '$gray10') as never}
              >
                {done ? '✓' : index + 1}
              </Text>
            </YStack>

            <Text
              // 紧凑模式不参与 flex 分配：`flex={0}` 在 Yoga 里等于 basis 0，
              // 会让标题宽度直接变 0（手机上只剩圆圈不见文字）。
              flex={compact ? undefined : 1}
              minW={0}
              shrink={compact ? 1 : 0}
              fontSize={compact ? 12 : 14}
              fontWeight={highlighted ? '600' : '400'}
              color={(highlighted ? '$color' : '$gray10') as never}
              numberOfLines={1}
            >
              {item.title}
            </Text>

            {!last && !compact ? (
              <YStack
                flex={1}
                minW={8}
                height={1}
                bg={(done ? brandColor : '$borderColor') as never}
              />
            ) : null}
          </XStack>
        )
      })}
    </XStack>
  )
}
