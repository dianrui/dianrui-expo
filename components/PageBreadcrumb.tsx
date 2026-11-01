import { usePathname } from 'expo-router'
import { Text, XStack } from 'tamagui'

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

export function PageBreadcrumb({
  pageTitle,
  hideTitle = false,
  items,
}: {
  pageTitle: string
  /** Set when the page renders its own H1 below, to avoid a duplicate title. */
  hideTitle?: boolean
  items?: Crumb[]
}) {
  return (
    <XStack items="center" justify="space-between" flexWrap="wrap" gap="$3" mb="$3" width="100%">
      {hideTitle ? (
        <XStack flex={1} />
      ) : (
        <Text
          flex={1}
          minW={0}
          fontSize={24}
          fontWeight="600"
          color="$color"
          letterSpacing={-0.3}
          numberOfLines={1}
        >
          {pageTitle}
        </Text>
      )}
      <BreadcrumbTrail items={items} title={pageTitle} />
    </XStack>
  )
}
