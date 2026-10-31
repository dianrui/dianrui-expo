import { ScrollView, Tabs, Text } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

export type TableTab = {
  value: string
  label: string
}

export type TableTabsProps = {
  tabs: TableTab[]
  value: string
  onChange: (value: string) => void
}

/**
 * Underline tabs without an outer border (Ant Design `a-tabs` in the reference
 * list pages). Horizontally scrollable on narrow screens.
 */
export function TableTabs({ tabs, value, onChange }: TableTabsProps) {
  const { brandColor } = useTemplateConfig()

  return (
    <Tabs value={value} onValueChange={onChange}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Tabs.List bg="transparent" borderWidth={0} rounded={0} p={0} gap={4}>
          {tabs.map((tab) => {
            const active = tab.value === value
            return (
              <Tabs.Trigger
                key={tab.value}
                value={tab.value}
                px={12}
                py={10}
                borderBottomWidth={2}
                borderColor={(active ? brandColor : 'transparent') as any}
                bg="transparent"
                hoverStyle={{ bg: '$backgroundHover' }}
                pressStyle={{ bg: '$backgroundPress' }}
              >
                <Text
                  fontSize={14}
                  fontWeight={active ? '600' : '500'}
                  color={active ? '$color' : '$gray9'}
                >
                  {tab.label}
                </Text>
              </Tabs.Trigger>
            )
          })}
        </Tabs.List>
      </ScrollView>
    </Tabs>
  )
}
