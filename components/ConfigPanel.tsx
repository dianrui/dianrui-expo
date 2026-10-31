import { X } from 'lucide-react-native'
import { useWindowDimensions } from 'react-native'
import { ScrollView, Sheet, Text, XStack, YStack } from 'tamagui'

import { useConfigPanel } from '@/context/ConfigPanelContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { useThemeMode, type ColorMode } from '@/context/ThemeContext'
import { brandPresets, gray, type BrandPreset } from '@/theme/colors'

const WIDTH_OPTIONS = [
  { label: '1280', value: 1280 },
  { label: '1536', value: 1536 },
  { label: 'Full', value: 9999 },
] as const

function SectionTitle({ children }: { children: string }) {
  return (
    <Text fontSize={12} fontWeight="600" color="$gray10" letterSpacing={0.6} textTransform="uppercase">
      {children}
    </Text>
  )
}

function ChoiceChip({
  label,
  active,
  onPress,
  color,
}: {
  label: string
  active: boolean
  onPress: () => void
  color?: string
}) {
  return (
    <XStack
      px={12}
      py={8}
      rounded={8}
      borderWidth={1}
      borderColor={active ? ((color ?? '$blue10') as any) : '$borderColor'}
      bg={active ? '$blue3' : '$background'}
      items="center"
      gap="$2"
      cursor="pointer"
      pressStyle={{ opacity: 0.7 }}
      focusStyle={{ outlineWidth: 0 }}
      aria-pressed={active}
      onPress={onPress}
    >
      {color ? <YStack width={14} height={14} rounded={999} bg={color as any} /> : null}
      <Text fontSize={13} fontWeight="500" color={active ? '$color' : '$gray11'}>
        {label}
      </Text>
    </XStack>
  )
}

/**
 * Appearance drawer built on Tamagui `Sheet` (`Sheet.Overlay` / `Sheet.Frame`)
 * pinned to the right edge — the same primitive `AppDrawer` uses — so it no
 * longer needs an RN `Modal`, `Pressable` overlay or `position: fixed` hack.
 */
export function ConfigPanel() {
  const { isOpen, close } = useConfigPanel()
  const { width } = useWindowDimensions()
  const panelW = Math.min(360, width)
  const {
    config,
    brandColor,
    setBrandPreset,
    setDensity,
    setStickyHeader,
    updateConfig,
    resetConfig,
  } = useTemplateConfig()
  const { colorMode, setColorMode } = useThemeMode()

  return (
    <Sheet
      modal
      open={isOpen}
      onOpenChange={(next: boolean) => {
        if (!next) close()
      }}
      snapPoints={[100]}
      dismissOnOverlayPress
      zIndex={10000}
    >
      <Sheet.Overlay bg="rgba(0,0,0,.45)" />
      <Sheet.Frame
        disableHideBottomOverflow
        position="absolute"
        t={0}
        b={0}
        r={0}
        height="100%"
        maxH="100%"
        width={panelW}
        bg="$backgroundStrong"
        borderLeftWidth={1}
        borderColor="$borderColor"
        overflow="hidden"
        px="$5"
        py="$5"
      >
        <YStack flex={1} height="100%">
          <ScrollView showsVerticalScrollIndicator={false}>
            <YStack gap="$5" pb="$6">
              <XStack items="center" justify="space-between">
                <YStack gap={4} flex={1} minW={0}>
                  <Text fontSize={18} fontWeight="600" color="$color">
                    Appearance
                  </Text>
                  <Text fontSize={13} color="$gray10">
                    Preview brand, density, and layout options
                  </Text>
                </YStack>
                <XStack
                  width={36}
                  height={36}
                  rounded={8}
                  borderWidth={1}
                  borderColor="$borderColor"
                  items="center"
                  justify="center"
                  cursor="pointer"
                  hoverStyle={{ bg: '$backgroundHover' }}
                  aria-label="关闭"
                  onPress={close}
                >
                  <X size={16} color={gray[500]} strokeWidth={1.75} />
                </XStack>
              </XStack>

              <YStack gap="$3">
                <SectionTitle>Theme mode</SectionTitle>
                <XStack gap="$2" flexWrap="wrap">
                  {(['light', 'dark', 'system'] as ColorMode[]).map((mode) => (
                    <ChoiceChip
                      key={mode}
                      label={mode}
                      active={colorMode === mode}
                      onPress={() => setColorMode(mode)}
                    />
                  ))}
                </XStack>
              </YStack>

              <YStack gap="$3">
                <SectionTitle>Brand preset</SectionTitle>
                <XStack gap="$2" flexWrap="wrap">
                  {(Object.keys(brandPresets) as BrandPreset[]).map((preset) => (
                    <ChoiceChip
                      key={preset}
                      label={preset}
                      color={brandPresets[preset]}
                      active={config.brandPreset === preset}
                      onPress={() => setBrandPreset(preset)}
                    />
                  ))}
                </XStack>
                <XStack height={8} rounded={999} bg={brandColor as any} width="100%" />
              </YStack>

              <YStack gap="$3">
                <SectionTitle>Density</SectionTitle>
                <XStack gap="$2" flexWrap="wrap">
                  <ChoiceChip
                    label="Comfortable"
                    active={config.density === 'comfortable'}
                    onPress={() => setDensity('comfortable')}
                  />
                  <ChoiceChip
                    label="Compact"
                    active={config.density === 'compact'}
                    onPress={() => setDensity('compact')}
                  />
                </XStack>
              </YStack>

              <YStack gap="$3">
                <SectionTitle>Sticky header</SectionTitle>
                <XStack gap="$2" flexWrap="wrap">
                  <ChoiceChip
                    label="On"
                    active={config.stickyHeader}
                    onPress={() => setStickyHeader(true)}
                  />
                  <ChoiceChip
                    label="Off"
                    active={!config.stickyHeader}
                    onPress={() => setStickyHeader(false)}
                  />
                </XStack>
              </YStack>

              <YStack gap="$3">
                <SectionTitle>Content max width</SectionTitle>
                <XStack gap="$2" flexWrap="wrap">
                  {WIDTH_OPTIONS.map((opt) => (
                    <ChoiceChip
                      key={opt.label}
                      label={opt.label}
                      active={config.contentMaxWidth === opt.value}
                      onPress={() => updateConfig({ contentMaxWidth: opt.value })}
                    />
                  ))}
                </XStack>
              </YStack>

              <XStack
                mt="$2"
                height={44}
                rounded={8}
                borderWidth={1}
                borderColor="$borderColor"
                items="center"
                justify="center"
                cursor="pointer"
                hoverStyle={{ bg: '$backgroundHover' }}
                onPress={resetConfig}
              >
                <Text fontSize={14} fontWeight="500" color="$gray11">
                  Reset to defaults
                </Text>
              </XStack>
            </YStack>
          </ScrollView>
        </YStack>
      </Sheet.Frame>
    </Sheet>
  )
}
