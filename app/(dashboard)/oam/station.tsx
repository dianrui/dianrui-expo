import { useCallback, useEffect, useState } from 'react'
import { Alert, Platform, useWindowDimensions } from 'react-native'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { UiGlyph, type UiGlyphName } from '@/components/icons'
import {
  deleteStation,
  getStationPage,
  syncStationDeviceSn,
  type StationRow,
} from '@/lib/api/station'

/** 与源站一致：卡片栅格每页 9 条 */
const PAGE_SIZE = 9
/** 卡片栅格间距，用于按容器宽度均分三列 */
const GRID_GAP = 16

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

async function confirmAction(title: string, message: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.confirm(`${title}\n\n${message}`)
  }
  return new Promise<boolean>((resolve) => {
    Alert.alert(title, message, [
      { text: '取消', style: 'cancel', onPress: () => resolve(false) },
      { text: '确定', style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}

/** 源站 Descriptions（两列）的单项：标签左、值右 */
function DescriptionItem({
  full,
  label,
  stacked,
  value,
}: {
  full?: boolean
  label: string
  stacked?: boolean
  value: string
}) {
  return (
    <XStack width={stacked || full ? '100%' : '50%'} gap={8} py={4} pr={8}>
      <Text width={76} shrink={0} fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text flex={1} minW={0} fontSize={12} color="$color" numberOfLines={2}>
        {value}
      </Text>
    </XStack>
  )
}

/** 源站 Card actions：四个等宽图标按钮，带左侧分隔线 */
function CardAction({
  danger,
  first,
  icon,
  label,
  onPress,
}: {
  danger?: boolean
  first?: boolean
  icon: UiGlyphName
  label: string
  onPress: () => void
}) {
  return (
    <XStack
      accessibilityLabel={label}
      accessibilityRole="button"
      cursor="pointer"
      flex={1}
      items="center"
      justify="center"
      py={11}
      borderLeftWidth={first ? 0 : 1}
      borderColor="$borderColor"
      hoverStyle={{ bg: '$backgroundHover' }}
      pressStyle={{ opacity: 0.6 }}
      onPress={onPress}
    >
      <UiGlyph name={icon} color={danger ? '#f04438' : '#667085'} size={17} />
    </XStack>
  )
}

function StationCard({
  onDelete,
  onEdit,
  onLook,
  onSync,
  row,
  stacked,
  width,
}: {
  onDelete: () => void
  onEdit: () => void
  onLook: () => void
  onSync: () => void
  row: StationRow
  stacked?: boolean
  width: number | string
}) {
  return (
    <YStack
      width={width as any}
      rounded={12}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      overflow="hidden"
    >
      <YStack flex={1}>
        <Text
          px={20}
          py={14}
          fontSize={16}
          fontWeight="600"
          color="$color"
          numberOfLines={2}
          borderBottomWidth={1}
          borderColor="$borderColor"
        >
          {display(row.name)}
        </Text>
        <YStack px={20} pt={10} pb={12}>
          <XStack flexWrap="wrap">
            <DescriptionItem stacked={stacked} label="负责人" value={display(row.chargeperson)} />
            <DescriptionItem stacked={stacked} label="电话" value={display(row.phone)} />
            <DescriptionItem stacked={stacked} label="建站日期" value={display(row.builddate)} />
            <DescriptionItem
              stacked={stacked}
              label="装机容量"
              value={`${display(row.installcapacity)} kWp`}
            />
            <DescriptionItem
              stacked={stacked}
              label="并网点电压"
              value={display(row.gridsupplypointvoltage)}
            />
            <DescriptionItem full label="地址" value={display(row.address)} />
          </XStack>
        </YStack>
      </YStack>

      <XStack borderTopWidth={1} borderColor="$borderColor">
        <CardAction first icon="eye" label="查看" onPress={onLook} />
        <CardAction icon="pencil" label="编辑" onPress={onEdit} />
        <CardAction icon="refresh" label="同步设备名称与SN号" onPress={onSync} />
        <CardAction danger icon="trash" label="删除" onPress={onDelete} />
      </XStack>
    </YStack>
  )
}

function PagerCell({
  active,
  disabled,
  icon,
  label,
  onPress,
}: {
  active?: boolean
  disabled?: boolean
  icon?: UiGlyphName
  label: string
  onPress: () => void
}) {
  return (
    <YStack
      accessibilityLabel={label}
      accessibilityRole="button"
      cursor={disabled ? 'default' : 'pointer'}
      height={32}
      minW={32}
      px={8}
      items="center"
      justify="center"
      rounded={6}
      borderWidth={1}
      borderColor={(active ? '$gray6' : 'transparent') as any}
      opacity={disabled ? 0.4 : 1}
      hoverStyle={disabled ? undefined : { bg: '$backgroundHover' }}
      pressStyle={disabled ? undefined : { opacity: 0.6 }}
      onPress={disabled ? undefined : onPress}
    >
      {icon ? (
        <UiGlyph name={icon} color="#667085" size={14} />
      ) : (
        <Text fontSize={13} color={(active ? '$gray12' : '$gray10') as any}>
          {label}
        </Text>
      )}
    </YStack>
  )
}

/** 源站 Pagination：始终显示首尾页，当前页附近展开 */
function pagerItems(page: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1)
  const items: (number | '…')[] = [1]
  const start = Math.max(2, page - 1)
  const end = Math.min(pages - 1, page + 1)
  if (start > 2) items.push('…')
  for (let current = start; current <= end; current += 1) items.push(current)
  if (end < pages - 1) items.push('…')
  items.push(pages)
  return items
}

export default function StationListPage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  /** 栅格容器实测宽度：源站三列（Col span=8），窄屏退化为两列 / 单列 */
  const [gridWidth, setGridWidth] = useState(0)
  const [rows, setRows] = useState<StationRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const load = useCallback(async (nextPage: number, name: string) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getStationPage({
        current: nextPage,
        name: name.trim() || undefined,
        pageSize: PAGE_SIZE,
      })
      setRows(body.data ?? [])
      setTotal(body.total ?? 0)
      setPage(nextPage)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const columns = gridWidth >= 1000 ? 3 : gridWidth >= 620 ? 2 : 1
  const cardWidth =
    gridWidth > 0 ? (gridWidth - GRID_GAP * (columns - 1)) / columns : '100%'
  /** 卡片过窄时描述改为单列，避免标签挤压取值 */
  const stacked = typeof cardWidth === 'number' && cardWidth < 300

  const handleSearch = () => {
    void load(1, keyword)
  }

  const handleReset = () => {
    setKeyword('')
    void load(1, '')
  }

  const handleSync = async (row: StationRow) => {
    const confirmed = await confirmAction(
      '同步设备名称与SN号',
      '确定要同步该电站的设备名称与SN号吗？'
    )
    if (!confirmed) return
    setNotice(null)
    try {
      const result = await syncStationDeviceSn({ siteUuid: row.uuid })
      setNotice(
        result.code === 200 && result.msg === 'ok'
          ? `同步成功：${row.name}`
          : `同步失败：${result.msg ?? ''}`
      )
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const handleDelete = async (row: StationRow) => {
    const confirmed = await confirmAction('删除', '请确认是否删除该电站！')
    if (!confirmed) return
    setNotice(null)
    try {
      const result = await deleteStation(row.id)
      if (result.code !== 200) {
        setError(result.msg || '删除失败')
        return
      }
      setNotice(`删除成功：${row.name}`)
      if (rows.length === 1 && page > 1) await load(page - 1, keyword)
      else await load(page, keyword)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="电站列表" hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <Text flex={1} minW={0} fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          电站列表
        </Text>
        <XStack gap={8} flexWrap="wrap">
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => router.push('/oam/huawei/powerstation' as any)}
          >
            获取电站
          </AppButton>
          <AppButton
            size="sm"
            onPress={() => router.push('/oam/station-edit?id=0' as any)}
          >
            新建电站
          </AppButton>
        </XStack>
      </XStack>

      <YStack
        rounded={12}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={16}
      >
        <XStack gap={12} flexWrap="wrap" items="center">
          <YStack width={width >= 640 ? 256 : '100%'}>
            <AppInput
              value={keyword}
              onChangeText={setKeyword}
              onSubmitEditing={handleSearch}
              placeholder="电站名称"
            />
          </YStack>
          <AppButton size="sm" disabled={loading} onPress={handleSearch}>
            查询
          </AppButton>
          <AppButton size="sm" variant="outline" onPress={handleReset}>
            重置
          </AppButton>
        </XStack>
      </YStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {notice ? (
        <YStack rounded={10} borderWidth={1} borderColor="$green7" bg="$green2" px={14} py={10}>
          <Text fontSize={13} color="$green10">
            {notice}
          </Text>
        </YStack>
      ) : null}

      <YStack
        width="100%"
        onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
      >
        {loading && rows.length === 0 ? (
          <Text fontSize={13} color="$gray10">
            加载中…
          </Text>
        ) : rows.length === 0 ? (
          <YStack
            rounded={12}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={28}
            items="center"
          >
            <Text fontSize={14} color="$gray10">
              没有匹配的电站
            </Text>
          </YStack>
        ) : (
          <XStack items="stretch" flexWrap="wrap" gap={GRID_GAP} width="100%">
            {rows.map((row, index) => (
              <StationCard
                key={`${row.id}-${index}`}
                row={row}
                width={cardWidth}
                stacked={stacked}
                onLook={() =>
                  router.push(`/oam/station-edit?id=${row.id}&mode=look` as any)
                }
                onEdit={() => router.push(`/oam/station-edit?id=${row.id}` as any)}
                onSync={() => void handleSync(row)}
                onDelete={() => void handleDelete(row)}
              />
            ))}
          </XStack>
        )}
      </YStack>

      <XStack justify="flex-end" items="center" gap={8} flexWrap="wrap">
        <Text fontSize={12} color="$gray10">
          共 {total} 条
        </Text>
        <XStack items="center" gap={4}>
          <PagerCell
            disabled={loading || page <= 1}
            icon="chevron-left"
            label="上一页"
            onPress={() => void load(page - 1, keyword)}
          />
          {pagerItems(page, pages).map((item, index) =>
            item === '…' ? (
              <Text key={`gap-${index}`} px={4} fontSize={12} color="$gray10">
                …
              </Text>
            ) : (
              <PagerCell
                key={item}
                active={item === page}
                disabled={loading}
                label={`第 ${item} 页`}
                onPress={() => void load(item, keyword)}
              />
            )
          )}
          <PagerCell
            disabled={loading || page >= pages}
            icon="chevron-right"
            label="下一页"
            onPress={() => void load(page + 1, keyword)}
          />
        </XStack>
      </XStack>
    </YStack>
  )
}
