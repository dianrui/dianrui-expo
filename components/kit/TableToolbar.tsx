import type { ReactNode } from 'react'
import { Text, XStack } from 'tamagui'

import { AppButton, type ButtonVariant } from '@/components/ui/Button'
import { ToolbarIcons } from '@/components/kit/ToolbarIcons'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { usePageRefresh } from '@/context/PageRefreshContext'

/**
 * Table toolbar: batch actions on the left, icon group on the right —
 * port of `aofeine-yz/src/components/oam/table-toolbar/index.vue`.
 */

export type TableToolbarActionVariant = 'primary' | 'default' | 'text' | 'link' | 'danger'

export type TableToolbarAction = {
  key: string
  label: string
  variant?: TableToolbarActionVariant
  disabled?: boolean
}

export type TableToolbarProps = {
  actions?: TableToolbarAction[]
  onAction?: (key: string) => void
  /** Preferred over `actions` when provided (custom buttons). */
  children?: ReactNode
  onExport?: () => void
  onRefresh?: () => void
  onToggleDensity?: () => void
  onColumnSetting?: () => void
  showExport?: boolean
  showDensity?: boolean
  showColumnSetting?: boolean
  /** Current table density, used for the density tooltip copy. */
  size?: 'small' | 'middle'
  selectedCount?: number
  selectedText?: string
}

const MOBILE_BREAKPOINT = 640

function variantFor(action: TableToolbarAction): ButtonVariant {
  return action.variant ?? 'default'
}

export function TableToolbar({
  actions = [],
  onAction,
  children,
  onExport,
  onRefresh,
  onToggleDensity,
  onColumnSetting,
  showExport = true,
  showDensity = true,
  showColumnSetting = true,
  size = 'middle',
  selectedCount,
  selectedText,
}: TableToolbarProps) {
  const { isPhone } = useBreakpoints()
  const mobile = isPhone

  // 工具栏自带「刷新」，顺手把它注册成页面下拉刷新：40 多个列表页
  // 不用逐页改代码就获得了下拉刷新能力。
  usePageRefresh(onRefresh)

  const showExportIcon = showExport && Boolean(onExport)
  const showDensityIcon = showDensity && Boolean(onToggleDensity)
  const showColumnSettingIcon = showColumnSetting && Boolean(onColumnSetting)
  const hasIcons =
    showExportIcon || Boolean(onRefresh) || showDensityIcon || showColumnSettingIcon

  const left: ReactNode = children ? (
    children
  ) : (
    actions.map((action) => (
      <AppButton
        key={action.key}
        size="sm"
        variant={variantFor(action)}
        disabled={action.disabled}
        onPress={() => onAction?.(action.key)}
      >
        {action.label}
      </AppButton>
    ))
  )

  return (
    <XStack width="100%" items="center" gap={12} flexWrap="wrap">
      <XStack
        flex={1}
        minW={0}
        items="center"
        gap={8}
        flexWrap="wrap"
        width={mobile ? '100%' : undefined}
      >
        {left}
        {selectedCount != null && selectedCount > 0 ? (
          <Text fontSize={14} color="$gray10">
            {selectedText ?? `已选择 ${selectedCount} 项`}
          </Text>
        ) : null}
      </XStack>

      {hasIcons ? (
        <XStack items="center" ml="auto">
          <ToolbarIcons
            onExport={showExportIcon ? onExport : undefined}
            onRefresh={onRefresh}
            onDensity={showDensityIcon ? onToggleDensity : undefined}
            onSettings={showColumnSettingIcon ? onColumnSetting : undefined}
            densityLabel={size === 'small' ? '标准密度' : '紧凑密度'}
          />
        </XStack>
      ) : null}
    </XStack>
  )
}
