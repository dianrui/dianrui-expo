import { Text, XStack } from 'tamagui'

export function PageBreadcrumb({
  pageTitle,
  hideTitle = false,
  items,
}: {
  pageTitle: string
  /** Set when the page renders its own H1 below, to avoid a duplicate title. */
  hideTitle?: boolean
  items?: { label: string }[]
}) {
  const trail = items ?? [{ label: pageTitle }]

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
      <XStack items="center" gap="$2">
        <Text fontSize={12} color="$gray9">
          Home
        </Text>
        {trail.map((item) => (
          <XStack key={item.label} items="center" gap="$2">
            <Text fontSize={12} color="$gray8">
              /
            </Text>
            <Text fontSize={12} color="$gray9" numberOfLines={1}>
              {item.label}
            </Text>
          </XStack>
        ))}
      </XStack>
    </XStack>
  )
}
