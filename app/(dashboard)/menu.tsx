import AsyncStorage from '@react-native-async-storage/async-storage'
import { useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { AppInput } from '@/components/form/Input'
import { NavIcon } from '@/components/icons'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppButton } from '@/components/ui/Button'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { useAuth } from '@/context/AuthContext'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useThemeMode } from '@/context/ThemeContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { chargingNav, mainNav, type NavItem } from '@/navigation/navItems'
import { gray } from '@/theme/colors'

const GAP = 10
const RECENT_KEY = 'nav.recent'
const RECENT_LIMIT = 6

type RecentItem = { href: string; name: string }

/**
 * 手机端「全部功能」：把侧边栏那套一/二级菜单摊成九宫格，
 * 底部导航只放 4 个高频入口，其余路由在这里一次看完。
 *
 * 50+ 个页面靠翻太慢，所以补了搜索框和「最近访问」。
 */
export default function AllFeaturesScreen() {
  const router = useRouter()
  const { platform } = useAuth()
  const { isPhone, isTablet } = useBreakpoints()
  const { resolvedTheme } = useThemeMode()
  const { brandColor } = useTemplateConfig()
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState<RecentItem[]>([])

  useEffect(() => {
    let cancelled = false
    void AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => {
        if (cancelled || !raw) return
        const parsed = JSON.parse(raw) as RecentItem[]
        if (Array.isArray(parsed)) setRecent(parsed.slice(0, RECENT_LIMIT))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const groups = useMemo(() => {
    const all: NavItem[] = [...mainNav, ...chargingNav]
    return all
      .filter((item) => !item.platform || item.platform === platform)
      .map((item) => ({ ...item, href: item.href }))
  }, [platform])

  const keyword = query.trim()

  const filteredGroups = useMemo(() => {
    if (!keyword) return groups
    return groups
      .map((group) => {
        const matchedItems = (group.subItems ?? []).filter((sub) => sub.name.includes(keyword))
        const groupMatched = group.name.includes(keyword)
        return { ...group, subItems: groupMatched ? group.subItems : matchedItems }
      })
      .filter((group) => (group.subItems?.length ?? 0) > 0 || (group.href && group.name.includes(keyword)))
  }, [groups, keyword])

  const openPage = (href: string, name: string, params?: Record<string, string>) => {
    const next: RecentItem[] = [
      { href, name },
      ...recent.filter((item) => item.href !== href),
    ].slice(0, RECENT_LIMIT)
    setRecent(next)
    void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => undefined)
    router.push({ pathname: href, params } as never)
  }

  // 用百分比而不是实测宽度：首帧 width=0 时不会退化成单列。
  const cellWidth = isPhone ? '48%' : isTablet ? '31.5%' : '23.5%'

  const inactiveIcon = resolvedTheme === 'dark' ? gray[400] : gray[600]

  const renderTile = (
    key: string,
    name: string,
    onPress: () => void
  ) => (
    <YStack
      key={key}
      width={cellWidth}
      minH={56}
      px={12}
      py={12}
      rounded={10}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$background"
      justify="center"
      gap={4}
      cursor="pointer"
      pressStyle={{ opacity: 0.6 }}
      hoverStyle={{ bg: '$backgroundHover' }}
      onPress={onPress}
    >
      <Text fontSize={14} fontWeight="500" color="$color" numberOfLines={1}>
        {name}
      </Text>
    </YStack>
  )

  return (
    <PageShell title="全部功能" description="按菜单分组列出当前平台的页面，点按进入">
      <YStack width="100%" gap={16}>
        <AppInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜索页面，如「工单」「结算」"
          allowClear
        />

        {keyword ? null : recent.length > 0 ? (
          <CardBox p={16}>
            <YStack width="100%" gap={12}>
              <XStack items="center" gap={8}>
                <Text fontSize={15} fontWeight="600" color="$color">
                  最近访问
                </Text>
              </XStack>
              <XStack width="100%" flexWrap="wrap" gap={GAP}>
                {recent.map((item) =>
                  renderTile(`recent-${item.href}`, item.name, () => openPage(item.href, item.name))
                )}
              </XStack>
            </YStack>
          </CardBox>
        ) : null}

        {filteredGroups.length === 0 ? (
          <EmptyState
            compact
            title="没有找到相关页面"
            text={`试试「工单」「结算」「报表」等关键词`}
            action={
              <AppButton size="sm" variant="default" onPress={() => setQuery('')}>
                清空搜索
              </AppButton>
            }
          />
        ) : null}

        {filteredGroups.map((group) => (
          <CardBox key={group.name} p={16}>
            <YStack width="100%" gap={12}>
              <XStack items="center" gap={8}>
                <NavIcon name={group.icon} color={brandColor} size={18} />
                <Text fontSize={15} fontWeight="600" color="$color">
                  {group.name}
                </Text>
              </XStack>

              <XStack width="100%" flexWrap="wrap" gap={GAP}>
                {group.subItems?.map((sub) =>
                  renderTile(`${group.name}-${sub.name}-${sub.href}`, sub.name, () =>
                    openPage(sub.href, sub.name, sub.params)
                  )
                )}

                {group.href && (!keyword || group.name.includes(keyword))
                  ? renderTile(`${group.name}-${group.href}`, group.name, () =>
                      openPage(group.href as string, group.name)
                    )
                  : null}
              </XStack>
            </YStack>
          </CardBox>
        ))}

        <Text fontSize={12} color={inactiveIcon as never} text="center">
          仅显示当前登录平台（{platform === 'charging' ? '光伏营账' : '光伏运维'}）可见的页面
        </Text>
      </YStack>
    </PageShell>
  )
}
