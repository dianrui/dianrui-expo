import { useState } from 'react'
import { Tabs, Text } from 'tamagui'

type Tab = 'Monthly' | 'Quarterly' | 'Annually'

const TABS: Tab[] = ['Monthly', 'Quarterly', 'Annually']

/**
 * Segmented period switch built on Tamagui `Tabs` (`Tabs.List` / `Tabs.Tab`),
 * so it gets roving focus and keyboard/ARIA tab semantics for free.
 */
export function ChartTab({
  value,
  onChange,
}: {
  value?: Tab
  onChange?: (tab: Tab) => void
}) {
  const [internal, setInternal] = useState<Tab>('Monthly')
  const selected = value ?? internal

  const set = (tab: Tab) => {
    setInternal(tab)
    onChange?.(tab)
  }

  return (
    <Tabs value={selected} onValueChange={(next) => set(next as Tab)}>
      <Tabs.List
        bg="$gray3"
        rounded={8}
        p={2}
        gap={2}
        flexDirection="row"
        alignItems="center"
        borderWidth={0}
      >
        {TABS.map((tab) => {
          const active = selected === tab
          return (
            <Tabs.Tab
              key={tab}
              value={tab}
              px={12}
              py={8}
              rounded={6}
              borderWidth={0}
              bg={active ? '$backgroundStrong' : 'transparent'}
              hoverStyle={{ bg: active ? '$backgroundStrong' : '$backgroundHover' }}
              pressStyle={{ bg: '$backgroundHover' }}
              focusStyle={{ outlineWidth: 0 }}
            >
              <Text
                fontSize={14}
                fontWeight="500"
                color={active ? '$color' : '$gray10'}
              >
                {tab}
              </Text>
            </Tabs.Tab>
          )
        })}
      </Tabs.List>
    </Tabs>
  )
}
