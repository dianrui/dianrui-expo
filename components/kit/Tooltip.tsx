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
        <Text fontSize={12} color="$color">
          {label}
        </Text>
      </TTooltip.Content>
    </TTooltip>
  )
}
