import type { ReactNode } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { Label } from '@/components/form/Label'

type FormItemProps = {
  label?: ReactNode
  required?: boolean
  /** Red 12px validation message under the control. */
  error?: string
  /** Gray 12px helper text under the control. */
  hint?: string
  children: ReactNode
  /** AntD `layout="horizontal"`: fixed label column + flexible control column. */
  horizontal?: boolean
  /** Label column width in px, AntD `label-col 92px` by default. */
  labelWidth?: number
  htmlFor?: string
}

/**
 * AntD `a-form-item` equivalent used by the edit/detail skeletons:
 * `label (+ required *) + control + error + hint`.
 */
export function FormItem({
  label,
  required,
  error,
  hint,
  children,
  horizontal,
  labelWidth = 92,
  htmlFor,
}: FormItemProps) {
  const labelNode = label ? (
    <Label htmlFor={htmlFor} required={required} mb={0}>
      {label}
    </Label>
  ) : null

  const feedback =
    error || hint ? (
      <YStack gap={2} width="100%">
        {error ? (
          <Text fontSize={12} lineHeight={18} color="$red9">
            {error}
          </Text>
        ) : null}
        {hint ? (
          <Text fontSize={12} lineHeight={18} color="$gray10">
            {hint}
          </Text>
        ) : null}
      </YStack>
    ) : null

  if (horizontal) {
    return (
      <XStack width="100%" gap={12} items="flex-start">
        {labelNode ? (
          <XStack width={labelWidth} shrink={0} pt={5}>
            {labelNode}
          </XStack>
        ) : null}
        <YStack flex={1} minW={0} gap={4}>
          {children}
          {feedback}
        </YStack>
      </XStack>
    )
  }

  return (
    <YStack width="100%" gap={8}>
      {labelNode}
      <YStack width="100%" gap={4}>
        {children}
        {feedback}
      </YStack>
    </YStack>
  )
}
