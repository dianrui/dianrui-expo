import { useState } from 'react'
import { useRouter } from 'expo-router'
import { ChevronDown } from 'lucide-react-native'
import { Text, XStack } from 'tamagui'

import { StationSelectModal, type StationChoice } from '@/components/StationSelectModal'
import { Tag } from '@/components/kit/Tag'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useStationSelect } from '@/context/StationSelectContext'
import { gray } from '@/theme/colors'

/**
 * 电站多选字段（发电量统计等筛选栏）。
 *
 * 字段里展示已选电站标签，点击打开统一的「选择电站」弹窗（多选版：
 * 搜索 + 电站表格 + 整页勾选 + 分页）。用法与受控输入一致（`value` + `onChange`）。
 */

export type StationOption = StationChoice

type StationPickerProps = {
  disabled?: boolean
  /** 候选列表加载失败提示 */
  error?: null | string
  loading?: boolean
  /** 最多可同时选中的电站数（后端 uuid 走查询串，过多会 414） */
  max?: number
  onChange: (value: StationOption[]) => void
  /** 全部候选电站（页面级一次加载，顺序与原站一致） */
  stations?: StationOption[]
  value: StationOption[]
}

export function StationPicker({
  disabled,
  error = null,
  loading = false,
  max = 10,
  onChange,
  stations = [],
  value,
}: StationPickerProps) {
  const [open, setOpen] = useState(false)
  const { isPhone } = useBreakpoints()
  const router = useRouter()
  const stationSelect = useStationSelect()
  // 手机端：走 /select-station 次级页（多选）
  const openPicker = () => {
    if (isPhone && stationSelect) {
      stationSelect.setSession({
        stations,
        loading,
        error,
        value,
        multiple: true,
        max,
        onConfirm: onChange,
      })
      router.push('/select-station' as never)
      return
    }
    setOpen(true)
  }

  const tags = value.slice(0, 2)
  const rest = value.length - tags.length

  return (
    <>
      <XStack
        width="100%"
        height={32}
        rounded={6}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        pl={8}
        pr={8}
        items="center"
        justify="space-between"
        gap={6}
        cursor={disabled ? 'not-allowed' : 'pointer'}
        opacity={disabled ? 0.55 : 1}
        hoverStyle={{ borderColor: '$borderColorHover' }}
        focusStyle={{ outlineWidth: 0 }}
        onPress={disabled ? undefined : openPicker}
        aria-label={value.length > 0 ? `已选择 ${value.length} 个电站` : '请选择电站'}
      >
        <XStack flex={1} minW={0} gap={4} items="center" overflow="hidden">
          {tags.length === 0 ? (
            <Text fontSize={14} color="$placeholderColor" numberOfLines={1}>
              请选择电站（最多 {max} 个）
            </Text>
          ) : (
            <>
              {tags.map((option) => (
                <XStack key={option.uuid} maxW={140} shrink={1} minW={0} overflow="hidden">
                  <Tag size="sm" variant="processing">
                    {option.name || option.uuid}
                  </Tag>
                </XStack>
              ))}
              {rest > 0 ? (
                <Text fontSize={12} color="$gray10">
                  +{rest}
                </Text>
              ) : null}
            </>
          )}
        </XStack>
        <ChevronDown size={14} color={gray[500]} strokeWidth={1.75} />
      </XStack>

      <StationSelectModal
        multiple
        max={max}
        open={open}
        stations={stations}
        loading={loading}
        error={error}
        value={value}
        onClose={() => setOpen(false)}
        onConfirm={(next) => {
          onChange(next)
          setOpen(false)
        }}
      />
    </>
  )
}
