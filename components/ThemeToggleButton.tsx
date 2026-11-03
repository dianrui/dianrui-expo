import { Button } from 'tamagui'

import { MoonIcon, SunIcon } from '@/components/icons'
import { useThemeMode } from '@/context/ThemeContext'
import { gray } from '@/theme/colors'
import { TOUCH_MIN } from '@/theme/layout'

export function ThemeToggleButton() {
  const { resolvedTheme, toggleTheme } = useThemeMode()
  // 暗色下用更亮的灰，写死颜色在深色背景上看不清
  const iconColor = resolvedTheme === 'dark' ? gray[400] : gray[600]

  return (
    <Button
      circular
      chromeless
      width={TOUCH_MIN}
      height={TOUCH_MIN}
      minH={TOUCH_MIN}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      onPress={toggleTheme}
      aria-label="切换主题"
      hoverStyle={{ bg: '$backgroundHover' }}
      pressStyle={{ opacity: 0.85 }}
      icon={
        resolvedTheme === 'dark' ? (
          <SunIcon color={iconColor} />
        ) : (
          <MoonIcon color={iconColor} />
        )
      }
    />
  )
}
