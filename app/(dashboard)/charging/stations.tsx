import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Button, Spinner, Text, useTheme, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { CardBox, FilterCard, FilterRow } from '@/components/kit/TableShell'
import { Tooltip } from '@/components/kit/Tooltip'
import { UiGlyph, type UiGlyphName } from '@/components/icons'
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
 * 营账 · 电站列表 —— 对照 aofeine-yz `power-station/list/index.vue` +
 * `station-tile.vue`。
 *
 * 参考页不是表格页（§0.1）：Page(电站列表, extra=新建电站)
 * → 筛选卡（电站名称 + 重置/查询）
 * → Row gutter=16 的卡片栅格（xs/sm=24、md=12、xl=8 → 1/2/3 列），每张卡 =
 *   Card(title=电站名) + Descriptions(column=2)：负责人、手机号码、建站时间、
 *   装机容量、并网点电压、详细地址 + Card actions：查看/编辑/同步设备名称与SN号/删除
 * → 右对齐 Pagination（9/18/27 条每页，show-size-changer、show-total）
 * → 查看弹窗（基本信息 Descriptions，bordered，2 列）。
 *
 * 参考页没有页签 / 表格 / 工具栏 / 批量操作 / 指标卡，因此这里不引入
 * DataTable、TableTabs、TableToolbar。
 */

/** 参考页 PAGE_SIZE = 9，pageSizeOptions = ['9','18','27'] */
const DEFAULT_PAGE_SIZE = 9
const PAGE_SIZE_OPTIONS = [9, 18, 27]
/** 参考页 Row :gutter="[16, 16]" */
const GRID_GAP = 16

/** 参考页发电模式枚举 → 中文（`list/api.ts` 的映射表） */
const GENERATION_MODE_LABELS: Record<string, string> = {
  AllInternet: '全额上网',
  SelfUse: '自发自用',
  UserInternet: '自发自用&余电上网',
  // 本项目既有电站编辑页使用的枚举别名
  Internet: '全额上网',
  Use: '自用',
}

/** 参考页电站类型枚举 → 中文（`list/api.ts` 的映射表） */
const STATION_TYPE_LABELS: Record<string, string> = {
  Centralization: '集中式',
  Centralized: '集中式',
  Distributed: '分布式',
  分布式光伏: '分布式',
  集中式光伏: '集中式',
}

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 参考页 `station-tile.vue` 装机容量固定带 kWp */
function capacityText(value: unknown) {
  return `${display(value, '0')} kWp`
}

/** 源站并网点电压存在 `_380V` 脏数据，参考页统一去前缀 */
function normalizeVoltage(value: unknown) {
  const text = display(value, '')
  return text.replace(/^_+/, '')
}

/** 参考页所在地区 `region.split('/').join(' / ')` */
function regionText(value: unknown) {
  const text = display(value, '')
  return text ? text.split('/').join(' / ') : '-'
}

function stationTypeText(value: unknown) {
  const text = display(value, '')
  if (!text) return '-'
  return STATION_TYPE_LABELS[text] ?? text
}

function generationModeText(value: unknown) {
  const text = display(value, '')
  if (!text) return '-'
  return GENERATION_MODE_LABELS[text] ?? text
}

/** 参考页 Card actions：等宽图标按钮 + 左侧分隔线 + Tooltip */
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
        height={42}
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

/** 参考页 `station-tile.vue`：Card 标题 + 两列 Descriptions + 底部 action 条 */
function StationTile({
  dangerColor,
  iconColor,
  onDelete,
  onEdit,
  onSync,
  onView,
  row,
  width,
}: {
  dangerColor: string
  iconColor: string
  onDelete: () => void
  onEdit: () => void
  onSync: () => void
  onView: () => void
  row: StationRow
  width: number | '100%'
}) {
  const address = display(row.address, '未填写')

  const items: DescriptionItem[] = [
    { label: '负责人', value: display(row.chargeperson) },
    { label: '手机号码', value: display(row.phone) },
    { label: '建站时间', value: display(row.builddate) },
    { label: '装机容量', value: capacityText(row.installcapacity) },
    { label: '并网点电压', value: display(normalizeVoltage(row.gridsupplypointvoltage)) },
    {
      label: '详细地址',
      value: (
        <Tooltip label={address}>
          <XStack width="100%" minW={0}>
            <Text fontSize={13} color="$color" numberOfLines={1}>
              {address}
            </Text>
          </XStack>
        </Tooltip>
      ),
    },
  ]

  return (
    <CardBox width={width} overflow="hidden">
      <YStack
        minH={48}
        px={20}
        py={12}
        justify="center"
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <Text fontSize={15} lineHeight={24} fontWeight="600" color="$color" numberOfLines={1}>
          {display(row.name)}
        </Text>
      </YStack>

      <YStack px={20} pt={12} pb={4}>
        <Descriptions columns={2} size="sm" items={items} />
      </YStack>

      <XStack borderTopWidth={1} borderColor="$borderColor" items="stretch">
        <CardAction first color={iconColor} icon="eye" label="查看" onPress={onView} />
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

function ChargingStationListView() {
  const router = useRouter()
  const theme = useTheme()
  const iconColor = (theme.gray9?.get?.() ?? gray[700]) as string
  const dangerColor = (theme.red9?.get?.() ?? errorPalette[500]) as string

  const [rows, setRows] = useState<StationRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [keyword, setKeyword] = useState('')
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | { message: string; title: string }>(null)
  const [notice, setNotice] = useState<null | string>(null)

  /** 查看弹窗（参考页 detailOpen / detailStation） */
  const [detailRow, setDetailRow] = useState<null | StationRow>(null)
  /** 同步 / 删除二次确认（参考页 Popconfirm） */
  const [syncTarget, setSyncTarget] = useState<null | StationRow>(null)
  const [deleteTarget, setDeleteTarget] = useState<null | StationRow>(null)

  /** 栅格容器实测宽度：参考页 Col span=8 → 3 列，md=12 → 2 列，xs/sm → 1 列 */
  const [gridWidth, setGridWidth] = useState(0)

  const load = useCallback(async (nextPage: number, nextSize: number, name: string) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getStationPage({
        current: nextPage,
        name: name.trim() || undefined,
        pageSize: nextSize,
      })
      setRows(body.data ?? [])
      setTotal(body.total ?? 0)
      setPage(nextPage)
    } catch (err) {
      setError({ title: '加载失败', message: errorMessage(err) })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, DEFAULT_PAGE_SIZE, '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))
  const columns = gridWidth >= 1000 ? 3 : gridWidth >= 620 ? 2 : 1
  const cardWidth =
    gridWidth > 0 ? (gridWidth - GRID_GAP * (columns - 1)) / columns : '100%'

  const handleSearch = () => {
    const next = keyword.trim()
    setAppliedKeyword(next)
    setNotice(null)
    void load(1, pageSize, next)
  }

  const handleReset = () => {
    setKeyword('')
    setAppliedKeyword('')
    setNotice(null)
    void load(1, pageSize, '')
  }

  const handleNew = () => {
    router.push('/oam/station-edit?id=0' as never)
  }

  const handleEdit = (row: StationRow) => {
    router.push(`/oam/station-edit?id=${row.id}` as never)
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
        setNotice(`已同步【${display(target.name, '')}】设备名称与SN号`)
      } else {
        setError({ title: '同步失败', message: result.msg || `同步【${display(target.name, '')}】失败` })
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
      setNotice('删除成功')
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load(nextPage, pageSize, appliedKeyword)
    } catch (err) {
      setError({ title: '删除失败', message: errorMessage(err) })
    }
  }

  const detailItems: DescriptionItem[] = detailRow
    ? [
        { label: '能源公司', value: display(detailRow.settlementorganizationname), span: 2 },
        { label: '电站编号', value: display(detailRow.siteno) },
        { label: '电站类型', value: stationTypeText(detailRow.powerstationtype) },
        { label: '所在地区', value: regionText(detailRow.provincecitydistrict), span: 2 },
        { label: '负责人', value: display(detailRow.chargeperson) },
        { label: '手机号码', value: display(detailRow.phone) },
        { label: '装机容量', value: capacityText(detailRow.installcapacity) },
        { label: '投资总额', value: `${display(detailRow.investmentTotal, '0')} 元` },
        { label: '建站时间', value: display(detailRow.builddate) },
        { label: '发电模式', value: generationModeText(detailRow.powergenerationmode) },
        {
          label: '电站类别',
          value: display(detailRow.powerStationCategoryName ?? detailRow.powerstationcategory),
        },
        { label: '并网点电压', value: display(normalizeVoltage(detailRow.gridsupplypointvoltage)) },
        { label: '详细地址', value: display(detailRow.address), span: 2 },
        { label: '经度', value: display(detailRow.longitude) },
        { label: '纬度', value: display(detailRow.latitude) },
      ]
    : []

  return (
    <PageShell
      title="电站列表"
      extra={
        <AppButton variant="primary" onPress={handleNew}>
          新建电站
        </AppButton>
      }
    >
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" disabled={loading} onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterRow label="电站名称">
          <AppInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="请输入"
            allowClear
            onSubmitEditing={handleSearch}
          />
        </FilterRow>
      </FilterCard>

      <YStack width="100%" gap={16}>
        {error ? <Alert variant="error" title={error.title} message={error.message} /> : null}

        {notice ? (
          <Text fontSize={12} color="$green10">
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
            <YStack width="100%" minH={240} justify="center">
              <EmptyState />
            </YStack>
          ) : (
            <XStack width="100%" items="stretch" flexWrap="wrap" gap={GRID_GAP}>
              {rows.map((row, index) => (
                <StationTile
                  key={`${row.id}-${index}`}
                  row={row}
                  width={cardWidth}
                  iconColor={iconColor}
                  dangerColor={dangerColor}
                  onView={() => {
                    setNotice(null)
                    setDetailRow(row)
                  }}
                  onEdit={() => handleEdit(row)}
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
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={(next) => {
            setNotice(null)
            void load(next, pageSize, appliedKeyword)
          }}
          onPageSizeChange={(size) => {
            setNotice(null)
            setPageSize(size)
            void load(1, size, appliedKeyword)
          }}
        />
      </YStack>

      {/* 查看（参考页 detailOpen 弹窗：基本信息 · 两列 bordered Descriptions） */}
      <AppModal
        open={detailRow !== null}
        onClose={() => setDetailRow(null)}
        title={detailRow?.name || '电站信息'}
        width={720}
      >
        <Text fontSize={14} fontWeight="600" color="$color">
          基本信息
        </Text>
        <Descriptions bordered columns={2} size="sm" items={detailItems} />
      </AppModal>

      {/* 同步设备名称与SN号（参考页 Popconfirm：提示 / 请确认是否提交！） */}
      <ConfirmModal
        open={syncTarget !== null}
        title="提示"
        message="请确认是否提交！"
        confirmText="确定"
        cancelText="取消"
        onConfirm={() => void handleSync()}
        onCancel={() => setSyncTarget(null)}
      />

      {/* 删除（参考页 Popconfirm：提示 / 请确认是否删除！ okType=danger） */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="提示"
        message="请确认是否删除！"
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </PageShell>
  )
}

export default function ChargingStationListPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 电站列表">
      <ChargingStationListView />
    </PlatformGate>
  )
}
