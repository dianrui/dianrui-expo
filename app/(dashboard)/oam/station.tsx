import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Button, Spinner, Text, useTheme, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { Descriptions } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { ConfirmModal } from '@/components/kit/Modal'
import { FilterCard, FilterRow, TableCard, CardBox } from '@/components/kit/TableShell'
import { Tooltip } from '@/components/kit/Tooltip'
import { UiGlyph, type UiGlyphName } from '@/components/icons'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { error as errorPalette, gray } from '@/theme/colors'
import {
  deleteStation,
  getStationPage,
  syncStationDeviceSn,
  type StationRow,
} from '@/lib/api/station'

/**
 * 电站列表 —— 对照 aofeine-yz `oam/powerstation/station/index.vue`。
 *
 * 参考页是「筛选 + 卡片栅格 + 分页」，不是表格页：
 * Page(电站列表, extra=获取电站/新建电站) → 筛选卡（电站名称 + 查询/重置）
 * → Row/Col span=8 的三列 Card（title=电站名，Card actions 查看/编辑/同步/删除，
 * Descriptions 两列：负责人、电话、建设日期、装机容量、并网点电压、地址）
 * → 右对齐 Pagination（9 条/页，关闭 size changer）。
 * 参考页没有页签 / 表格 / 工具栏 / 批量操作，因此这里不引入 DataTable、TableTabs。
 */

/** 与源站一致：卡片栅格每页 9 条 */
const PAGE_SIZE = 9
/** 卡片栅格间距，用于按容器宽度均分三列（Row gutter 16） */
const GRID_GAP = 16

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 源站 Card actions：等宽图标按钮，带左侧分隔线 + Tooltip */
function CardAction({
  color,
  first,
  icon,
  label,
  onPress,
}: {
  color: string
  first?: boolean
  icon: UiGlyphName
  label: string
  onPress: () => void
}) {
  return (
    <Tooltip label={label}>
      <Button
        unstyled
        flex={1}
        height={44}
        items="center"
        justify="center"
        cursor="pointer"
        aria-label={label}
        borderLeftWidth={first ? 0 : 1}
        borderColor="$borderColor"
        hoverStyle={{ bg: '$backgroundHover' }}
        pressStyle={{ opacity: 0.6 }}
        onPress={onPress}
      >
        <UiGlyph name={icon} color={color} size={17} />
      </Button>
    </Tooltip>
  )
}

/** 源站 Card：标题 + Descriptions（column=2, small）+ 底部 action bar */
function StationCard({
  dangerColor,
  iconColor,
  onDelete,
  onEdit,
  onLook,
  onSync,
  row,
  width,
}: {
  dangerColor: string
  iconColor: string
  onDelete: () => void
  onEdit: () => void
  onLook: () => void
  onSync: () => void
  row: StationRow
  width: number | '100%'
}) {
  return (
    <CardBox width={width} overflow="hidden">
      <YStack px={24} py={16} borderBottomWidth={1} borderColor="$borderColor">
        <Text fontSize={16} fontWeight="600" color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      </YStack>

      <YStack px={24} py={20}>
        <Descriptions
          columns={2}
          size="sm"
          items={[
            { label: '负责人', value: display(row.chargeperson) },
            { label: '电话', value: display(row.phone) },
            { label: '建设日期', value: display(row.builddate) },
            { label: '装机容量', value: `${display(row.installcapacity)} kWp` },
            { label: '并网点电压', value: display(row.gridsupplypointvoltage) },
            { label: '地址', value: display(row.address), span: 2 },
          ]}
        />
      </YStack>

      <XStack borderTopWidth={1} borderColor="$borderColor" items="stretch">
        <CardAction first color={iconColor} icon="eye" label="查看" onPress={onLook} />
        <CardAction color={iconColor} icon="pencil" label="编辑" onPress={onEdit} />
        <CardAction
          color={iconColor}
          icon="refresh"
          label="同步设备名称与SN号"
          onPress={onSync}
        />
        <CardAction color={dangerColor} icon="trash" label="删除" onPress={onDelete} />
      </XStack>
    </CardBox>
  )
}

export default function StationListPage() {
  const router = useRouter()
  const theme = useTheme()
  const iconColor = theme.gray9?.get?.() ?? gray[700]
  const dangerColor = theme.red9?.get?.() ?? errorPalette[500]

  /** 栅格容器实测宽度：源站三列（Col span=8），窄屏退化为两列 / 单列 */
  const [gridWidth, setGridWidth] = useState(0)
  const [rows, setRows] = useState<StationRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | { message: string; title: string }>(null)
  const [notice, setNotice] = useState<null | string>(null)
  /** 同步 / 删除二次确认（参考页 Popconfirm） */
  const [syncTarget, setSyncTarget] = useState<null | StationRow>(null)
  const [deleteTarget, setDeleteTarget] = useState<null | StationRow>(null)

  const load = useCallback(async (nextPage: number, name: string, options?: { append?: boolean }) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getStationPage({
        current: nextPage,
        name: name.trim() || undefined,
        pageSize: PAGE_SIZE,
      })
      const list = body.data ?? []
    if (options?.append) setRows((prev) => [...prev, ...list])
    else setRows(list)
      setTotal(body.total ?? 0)
      setPage(nextPage)
    } catch (err) {
      setError({ title: '加载失败', message: errorMessage(err) })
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

  const handleSearch = () => {
    setNotice(null)
    void load(1, keyword)
  }

  const handleReset = () => {
    setNotice(null)
    setKeyword('')
    void load(1, '')
  }

  const handleGet = () => {
    router.push('/oam/huawei/powerstation' as any)
  }

  const handleNew = () => {
    router.push('/oam/station-edit?id=0' as any)
  }

  const handleSync = async () => {
    const target = syncTarget
    setSyncTarget(null)
    if (!target) return
    setError(null)
    setNotice(null)
    try {
      const result = await syncStationDeviceSn({ siteUuid: target.uuid })
      if (result.code === 200 && result.msg === 'ok') {
        setNotice('同步成功')
      } else {
        setError({ title: '同步失败', message: result.msg || '同步失败' })
      }
    } catch (err) {
      setError({ title: '同步失败', message: errorMessage(err) })
    }
  }

  const handleDelete = async () => {
    const target = deleteTarget
    setDeleteTarget(null)
    if (!target) return
    setError(null)
    setNotice(null)
    try {
      const result = await deleteStation(target.id)
      if (result.code !== 200) {
        setError({ title: '删除失败', message: result.msg || '删除失败！' })
        return
      }
      setNotice('删除成功！')
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load(nextPage, keyword)
    } catch (err) {
      setError({ title: '删除失败', message: errorMessage(err) })
    }
  }

  return (
    <PageShell
      title="电站列表"
      extra={
        <>
          <AppButton variant="default" onPress={handleGet}>
            获取电站
          </AppButton>
          <AppButton variant="primary" onPress={handleNew}>
            新建电站
          </AppButton>
        </>
      }
    >
      <FilterCard
        actions={
          <>
            <AppButton variant="primary" disabled={loading} onPress={handleSearch}>
              查询
            </AppButton>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
          </>
        }
      >
        <FilterRow>
          <AppInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="电站名称"
            allowClear
            onSubmitEditing={handleSearch}
          />
        </FilterRow>
      </FilterCard>

      <TableCard>
        {error ? (
          <YStack mb={12}>
            <ErrorState title={error.title} message={error.message} onRetry={() => void load(page, keyword)} />
          </YStack>
        ) : null}

        {notice ? (
          <Text fontSize={12} color="$green10" mb={8}>
            {notice}
          </Text>
        ) : null}

        <YStack
          width="100%"
          onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
        >
          {loading && rows.length === 0 ? (
            <XStack width="100%" items="center" justify="center" py={48}>
              <Spinner size="large" color="$color" />
            </XStack>
          ) : rows.length === 0 ? (
            <EmptyState />
          ) : (
            <XStack width="100%" items="stretch" flexWrap="wrap" gap={GRID_GAP}>
              {rows.map((row, index) => (
                <StationCard
                  key={`${row.id}-${index}`}
                  row={row}
                  width={cardWidth}
                  iconColor={iconColor as string}
                  dangerColor={dangerColor as string}
                  onLook={() =>
                    router.push(`/oam/station-edit?id=${row.id}&mode=look` as any)
                  }
                  onEdit={() => router.push(`/oam/station-edit?id=${row.id}` as any)}
                  onSync={() => {
                    setNotice(null)
                    setSyncTarget(row)
                  }}
                  onDelete={() => {
                    setNotice(null)
                    setDeleteTarget(row)
                  }}
                />
              ))}
            </XStack>
          )}
        </YStack>

        <TablePager
          page={page}
          pageSize={PAGE_SIZE}
          pages={pages}
          total={total}
          loading={loading}
          showSizeChanger={false}
          loadedCount={rows.length}
          onLoadMore={() => {
            setNotice(null)
            void load(page + 1, keyword, { append: true })
          }}
          onPageChange={(next) => {
            setNotice(null)
            void load(next, keyword)
          }}
        />
      </TableCard>

      {/* 同步设备名称与SN号（参考页 Popconfirm） */}
      <ConfirmModal
        open={syncTarget !== null}
        title="同步设备名称与SN号"
        message="确定要同步该电站的设备名称与SN号吗？"
        confirmText="确认"
        cancelText="取消"
        onConfirm={() => void handleSync()}
        onCancel={() => setSyncTarget(null)}
      />

      {/* 删除（参考页 Popconfirm，danger） */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除"
        message="请确认是否删除该电站！"
        confirmText="确认"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </PageShell>
  )
}
