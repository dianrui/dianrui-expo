import { usePathname } from 'expo-router'
import { Text, XStack } from 'tamagui'

import { useIsPhone } from '@/context/BreakpointsContext'
import { breadcrumbGroup } from '@/navigation/breadcrumb'

type Crumb = { label: string }

export type BreadcrumbTrailProps = {
  /** 末级文案，通常等于页面标题 */
  title?: string
  /** 覆盖页面层级（详情页常用，如「工单列表 / 巡检单查看」） */
  items?: Crumb[]
}

/**
 * 面包屑层级：菜单分组 + 页面层级，例如「电站管理 / 国内首页」。
 *
 * 分组由当前路径匹配 `navigation/breadcrumb`（与侧边栏菜单同源），
 * 详情页 / 编辑页可以传 `items` 覆盖页面层级。
 */
export function BreadcrumbTrail({ title, items }: BreadcrumbTrailProps) {
  const pathname = usePathname()
  const group = breadcrumbGroup(pathname)
  const trail = items ?? (title ? [{ label: title }] : [])
  const labels = [...(group ? [group] : []), ...trail.map((item) => item.label)].filter(
    (label, index, all) => label && label !== all[index - 1]
  )

  return (
    <XStack items="center" gap="$2" flexWrap="wrap">
      {labels.map((label, index) => (
        <XStack key={`${index}-${label}`} items="center" gap="$2">
          {index > 0 ? (
            <Text fontSize={12} color="$gray8">
              /
            </Text>
          ) : null}
          <Text
            fontSize={12}
            color={index === labels.length - 1 ? '$gray10' : '$gray9'}
            numberOfLines={1}
          >
            {label}
          </Text>
        </XStack>
      ))}
    </XStack>
  )
}

/**
 * 页头面包屑：桌面端面包屑本身就贴在页面左上角，末级文案即当前页面标题。
 *
 * 手机端不显示面包屑（和 `PageShell` 一致），改为把页面标题渲染成 H1，
 * 避免「只有一行 12px 小字、找不到当前页面叫什么」。
 */
export function PageBreadcrumb({ pageTitle, items }: { pageTitle?: string; items?: Crumb[] }) {
  const isPhone = useIsPhone()
  const heading = pageTitle ?? items?.[items.length - 1]?.label

  if (isPhone) {
    return (
      <XStack width="100%" minW={0} mb="$3">
        <Text fontSize={20} fontWeight="600" color="$color" letterSpacing={-0.3} numberOfLines={2}>
          {heading ?? ''}
        </Text>
      </XStack>
    )
  }

  return (
    <XStack width="100%" minW={0} mb="$3">
      <BreadcrumbTrail items={items} title={pageTitle} />
    </XStack>
  )
}
