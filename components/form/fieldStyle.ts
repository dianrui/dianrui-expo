import { Platform } from 'react-native'

/**
 * Chrome/Safari paint their native focus ring with `outline-style: auto`, which
 * ignores `outline-width: 0`. A styled field therefore showed a second, black
 * border inside its own border. Field components draw focus with `borderColor`
 * instead, so the UA ring has to be switched off explicitly on web.
 */
export const webFieldOutlineReset =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as const) : null
