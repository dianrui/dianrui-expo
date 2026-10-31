import { Switch, Text, XStack, YStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

export type SettingRowProps = {
  label: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}

/**
 * 参考页 `notification-setting.vue` / `security-setting.vue` 的单行设置项：
 * 左侧标题 + 说明，右侧 Tamagui `Switch`（圆角边框行，p-4）。
 */
export function SettingRow({ label, description, checked, onChange }: SettingRowProps) {
  const { brandColor } = useTemplateConfig()

  return (
    <XStack
      width="100%"
      items="center"
      justify="space-between"
      gap={16}
      p={16}
      borderWidth={1}
      borderColor="$borderColor"
      rounded={8}
      flexWrap="wrap"
    >
      <YStack flex={1} minW={200} gap={2}>
        <Text fontSize={16} lineHeight={24} fontWeight="600" color="$color">
          {label}
        </Text>
        <Text fontSize={13} lineHeight={20} color="$gray10">
          {description}
        </Text>
      </YStack>

      <Switch
        checked={checked}
        onCheckedChange={onChange}
        width={44}
        height={24}
        minH={24}
        rounded={999}
        p={2}
        bg={(checked ? brandColor : '$gray5') as never}
        focusStyle={{ outlineWidth: 0 }}
      >
        <Switch.Thumb width={20} height={20} rounded={999} bg="$backgroundStrong" elevation={1} />
      </Switch>
    </XStack>
  )
}
