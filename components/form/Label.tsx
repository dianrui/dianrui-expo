import type { ReactNode } from 'react'
import { Label as TLabel, Text } from 'tamagui'

type AppLabelProps = {
  children: ReactNode
  /** Renders the AntD required asterisk after the text. */
  required?: boolean
  htmlFor?: string
  mb?: number
  disabled?: boolean
}

export function Label({
  children,
  required,
  htmlFor,
  mb = 6,
  disabled,
}: AppLabelProps) {
  return (
    <TLabel
      unstyled
      htmlFor={htmlFor}
      mb={mb}
      fontSize={14}
      lineHeight={22}
      fontWeight="500"
      color="$color"
      display="flex"
      opacity={disabled ? 0.55 : 1}
    >
      {children}
      {required ? (
        <Text fontSize={14} lineHeight={22} color="$red9">
          {' *'}
        </Text>
      ) : null}
    </TLabel>
  )
}
