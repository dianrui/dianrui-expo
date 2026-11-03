import type { ReactNode } from 'react'
import { Text, Tooltip as TTooltip, TooltipGroup } from 'tamagui'

export type TooltipProviderProps = {
  children: ReactNode
  /** delay in ms before opening (default 300) */
  delay?: number
}

/**
 * Shared delay group for every tooltip below it. Tamagui v2 replaced the old
 * `TooltipProvider` with `TooltipGroup`, so this component keeps the documented
 * `TooltipProvider` name for app code.
 */
export function TooltipProvider({ children, delay = 300 }: TooltipProviderProps) {
  return <TooltipGroup delay={{ open: delay, close: 100 }}>{children}</TooltipGroup>
}

export type TooltipProps = {
  label: ReactNode
  children: ReactNode
}

/**
 * Ant Design `a-tooltip` equivalent using Tamagui `Tooltip`
 * (`Tooltip.Trigger` / `Tooltip.Content`). Works standalone, but wrap the app
 * (or a subtree) in `TooltipProvider` to share the open delay between tooltips.
 */
export function Tooltip({ label, children }: TooltipProps) {
  return (
    <TTooltip delay={{ open: 300, close: 100 }} zIndex={100000}>
      <TTooltip.Trigger asChild>{children as never}</TTooltip.Trigger>
      <TTooltip.Content
        bg="$backgroundStrong"
        borderWidth={1}
        borderColor="$borderColor"
        rounded={6}
        px={8}
        py={4}
        z={100000}
      >
        {/* Tooltip 门户会自动套一层 `Tooltip` 子主题，那里的 $color 是白色，
            白底白字会看不见，所以文字固定用 gray12（深浅色主题都可读）。 */}
        <Text fontSize={12} color="$gray12">
          {label}
        </Text>
      </TTooltip.Content>
    </TTooltip>
  )
}
