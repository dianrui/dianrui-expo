import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { useWindowDimensions, type DimensionValue } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { DateField } from '@/components/kit/DateField'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal } from '@/components/kit/Modal'
import {
  CardBox,
  FilterCard,
  FilterRow,
  PageShell,
} from '@/components/kit/TableShell'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { getBillPage, type BillRow } from '@/lib/api/charging'

/**
 * 营账 · 电费账单
 *
 * 对照 aofeine-yz `src/views/power-station/charge/billing.vue`：
 *
 *   Page(电费账单)
 *   ├─ 筛选行：月份区间 + 状态（Segmented：全部/待确认/已确认/已驳回）
 *   ├─ 电费账单卡片栅格（1 / 2 / 3 列，参考页 `grid-cols-1 lg:2 xl:3`）
 *   │   ├─ 卡片头：账单名称 + 月份 + 状态（参考页为右上角状态缎带）
 *   │   ├─ 卡片体：尖值/峰值/平值/谷值电费、客户确认人、确认时间、实缴电费
 *   │   └─ 卡片底：操作（参考页「查看账单」）
 *   ├─ 空态：暂无电费账单 + 重置筛选
 *   └─ 分页：第 x-y 条/总共 n 条 + 页码 + 每页 9/18/27 条
 *
 * 参考页字段（结算组织 / 电站 / 合同约定超时 / 生成电费账单 / 一键下载 /
 * 删除 / 提醒客户确认 / 重新签）在目标端 `@/lib/api/charging` 中没有对应
 * 接口或列表字段，本轮只保留 `getBillPage` 支持的 `billingState` +
 * `startTime` / `endTime` 筛选与「查看」操作，不做假数据兜底。
 */

const PAGE_SIZE = 9
const PAGE_SIZE_OPTIONS = [9, 18, 27]
const CARD_GAP = 16

/** 参考页 Segmented 选项：全部 / 待确认 / 已确认 / 已驳回 */
const STATUS_OPTIONS = [
  { label: '全部', value: '' },
  { label: '待确认', value: 'A_ToBeConfirmed' },
  { label: '已确认', value: 'B_Unpaid' },
  { label: '已驳回', value: 'D_Rejection' },
]

const STATUS_LABELS: Record<string, string> = {
  A_ToBeConfirmed: '待确认',
  B_Unpaid: '已确认',
  C_HasPay: '已确认',
  D_Rejection: '已驳回',
}

type BillFilters = {
  monthEnd: string
  monthStart: string
  status: string
}

const EMPTY_FILTERS: BillFilters = { monthEnd: '', monthStart: '', status: '' }

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 参考页 money()：`Number(value || 0).toFixed(2)` */
function money(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed.toFixed(2) : '0.00'
}

/** 参考页 formatMonth()：`2024-05` → `2024年05月` */
function formatMonth(value: unknown) {
  const text = display(value, '')
  if (!text) return '-'
  const matched = /^(\d{4})-(\d{1,2})/.exec(text)
  if (!matched) return text
  return `${matched[1]}年${matched[2].padStart(2, '0')}月`
}

function statusLabel(code: unknown) {
  const key = display(code, '')
  return STATUS_LABELS[key] ?? (key || '-')
}

/** 参考页 statusColor：已确认 green / 已驳回 red / 其余 orange */
function statusVariant(code: unknown): TagVariant {
  const key = display(code, '')
  if (key === 'B_Unpaid' || key === 'C_HasPay') return 'success'
  if (key === 'D_Rejection') return 'error'
  return 'warning'
}

/** 列表行可能回传 confirmTime，也可能只有 checkTime */
function confirmTime(row: BillRow) {
  return display(row.confirmTime ?? row.checkTime)
}

function BillField({ label, value }: { label: string; value: string }) {
  return (
    <XStack width="47%" minW={0} items="center" gap={2}>
      <Text fontSize={13} color="$gray10" shrink={0}>
        {label}：
      </Text>
      <Text flex={1} minW={0} fontSize={13} color="$color" numberOfLines={1}>
        {value}
      </Text>
    </XStack>
  )
}

/** 参考页账单卡片：状态缎带 → 卡片头 Tag（缎带用硬编码 hex，改用 kit Tag） */
function BillCard({
  basis,
  onView,
  row,
}: {
  basis: DimensionValue
  onView: () => void
  row: BillRow
}) {
  return (
    <CardBox width={basis} minW={260} overflow="hidden" justify="space-between">
      <XStack
        px={16}
        py={12}
        items="center"
        justify="space-between"
        gap={10}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <Text
          flex={1}
          minW={0}
          fontSize={16}
          fontWeight="600"
          color="$color"
          numberOfLines={1}
        >
          {display(row.billingName)}
        </Text>
        <XStack items="center" gap={8} shrink={0}>
          <Text fontSize={13} color="$gray10">
            {formatMonth(row.statisticalTime)}
          </Text>
          <Tag variant={statusVariant(row.billStatus)}>
            {statusLabel(row.billStatus)}
          </Tag>
        </XStack>
      </XStack>

      <YStack flex={1} px={16} pt={12} pb={4} gap={12}>
        <XStack flexWrap="wrap" columnGap={12} rowGap={10}>
          <BillField label="尖值电费" value={`${money(row.electricityChargeTip)}元`} />
          <BillField label="峰值电费" value={`${money(row.electricityChargePeak)}元`} />
          <BillField label="平值电费" value={`${money(row.electricityChargeFlat)}元`} />
          <BillField label="谷值电费" value={`${money(row.electricityChargeValley)}元`} />
          <BillField label="客户确认人" value={display(row.customerconfirmername)} />
          <BillField label="确认时间" value={confirmTime(row)} />
        </XStack>

        <XStack justify="flex-end" items="flex-end" gap={6} flexWrap="wrap">
          <Text fontSize={13} color="$gray10">
            实缴电费：
          </Text>
          <Text fontSize={24} fontWeight="600" lineHeight={30} color="$color">
            {money(row.actualCharge)}
          </Text>
          <Text fontSize={12} color="$gray10">
            元
          </Text>
        </XStack>
      </YStack>

      <YStack mx={16} mt={4} borderTopWidth={1} borderColor="$borderColor" />

      <XStack
        mt={12}
        mb={12}
        px={16}
        minH={40}
        items="center"
        justify="flex-end"
        gap={8}
      >
        <AppButton size="sm" variant="link" onPress={onView}>
          查看账单
        </AppButton>
      </XStack>
    </CardBox>
  )
}

function BillingContent() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const cardBasis: DimensionValue =
    width >= 1280 ? '32.2%' : width >= 768 ? '48.5%' : '100%'

  const [rows, setRows] = useState<BillRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [filters, setFilters] = useState<BillFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<BillFilters>(EMPTY_FILTERS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [viewRow, setViewRow] = useState<BillRow | null>(null)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextFilters: BillFilters) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getBillPage({
          billingState: nextFilters.status || undefined,
          current: nextPage,
          endTime: nextFilters.monthEnd || undefined,
          pageSize: nextSize,
          startTime: nextFilters.monthStart || undefined,
        })
        setRows(body.data ?? [])
        setTotal(body.total ?? 0)
        setPage(nextPage)
        setPageSize(nextSize)
      } catch (err) {
        // 保留空列表，避免把上一屏数据误读成当前筛选结果
        setRows([])
        setTotal(0)
        setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, PAGE_SIZE, EMPTY_FILTERS)
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setApplied(filters)
    void load(1, pageSize, filters)
  }

  const resetFilters = () => {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    void load(1, pageSize, EMPTY_FILTERS)
  }

  const openDetailPage = (row: BillRow) => {
    setViewRow(null)
    router.push({
      pathname: '/charging/billing-detail',
      params: { id: row.id },
    } as any)
  }

  /** 参考页详情弹窗：`a-descriptions bordered :column="2" size="small"` */
  const detailItems = (row: BillRow | null): DescriptionItem[] => {
    if (!row) return []
    const items: DescriptionItem[] = [
      { label: '账单名称', value: display(row.billingName), span: 2 },
      { label: '月份', value: formatMonth(row.statisticalTime) },
      {
        label: '状态',
        value: (
          <XStack>
            <Tag variant={statusVariant(row.billStatus)}>
              {statusLabel(row.billStatus)}
            </Tag>
          </XStack>
        ),
      },
      { label: '尖值电费', value: `${money(row.electricityChargeTip)} 元` },
      { label: '峰值电费', value: `${money(row.electricityChargePeak)} 元` },
      { label: '平值电费', value: `${money(row.electricityChargeFlat)} 元` },
      { label: '谷值电费', value: `${money(row.electricityChargeValley)} 元` },
      { label: '客户确认人', value: display(row.customerconfirmername) },
      { label: '确认时间', value: confirmTime(row) },
      {
        label: '实缴电费',
        value: (
          <Text fontSize={13} fontWeight="600" color="$color">
            {money(row.actualCharge)} 元
          </Text>
        ),
      },
    ]
    if (row.reasonsForRejection) {
      items.push({
        label: '驳回理由',
        value: display(row.reasonsForRejection),
        span: 2,
      })
    }
    return items
  }

  return (
    <PageShell title="电费账单">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={resetFilters}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterRow label="月份" span={2}>
          {/* 参考页 RangePicker 宽 320：两个月份选择器合计不超过 360 */}
          <XStack flex={1} minW={0} maxW={360} items="center" gap={8} flexWrap="wrap">
            <YStack flex={1} minW={110}>
              <DateField
                mode="month"
                value={filters.monthStart}
                onChange={(value) =>
                  setFilters((prev) => ({ ...prev, monthStart: value }))
                }
                placeholder="开始月份"
              />
            </YStack>
            <Text fontSize={13} color="$gray10" shrink={0}>
              至
            </Text>
            <YStack flex={1} minW={110}>
              <DateField
                mode="month"
                value={filters.monthEnd}
                onChange={(value) =>
                  setFilters((prev) => ({ ...prev, monthEnd: value }))
                }
                placeholder="结束月份"
              />
            </YStack>
          </XStack>
        </FilterRow>

        <FilterRow label="状态">
          <XStack flex={1} minW={0} gap={8} flexWrap="wrap">
            {STATUS_OPTIONS.map((option) => {
              const active = filters.status === option.value
              return (
                <AppButton
                  key={option.value || 'all'}
                  size="sm"
                  variant={active ? 'primary' : 'default'}
                  onPress={() =>
                    setFilters((prev) => ({ ...prev, status: option.value }))
                  }
                >
                  {option.label}
                </AppButton>
              )
            })}
          </XStack>
        </FilterRow>
      </FilterCard>

      {error ? (
        <Alert
          variant="error"
          title="加载失败"
          message={error}
        />
      ) : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : rows.length === 0 ? (
        <CardBox
          p={24}
          minH={280}
          items="center"
          justify="center"
          gap={12}
          borderStyle="dashed"
        >
          <EmptyState text="暂无电费账单" />
          <AppButton variant="primary" onPress={resetFilters}>
            重置筛选
          </AppButton>
        </CardBox>
      ) : (
        <XStack
          width="100%"
          flexWrap="wrap"
          rowGap={CARD_GAP}
          columnGap={CARD_GAP}
          items="stretch"
        >
          {rows.map((row) => (
            <BillCard
              key={row.id}
              basis={cardBasis}
              row={row}
              onView={() => setViewRow(row)}
            />
          ))}
        </XStack>
      )}

      <TablePager
        page={page}
        pageSize={pageSize}
        pages={pages}
        total={total}
        loading={loading}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageChange={(next) => void load(next, pageSize, applied)}
        onPageSizeChange={(size) => void load(1, size, applied)}
      />

      <AppModal
        open={viewRow !== null}
        title={viewRow ? display(viewRow.billingName) : '电费账单详情'}
        width={720}
        onClose={() => setViewRow(null)}
        footer={
          <>
            <AppButton
              size="sm"
              variant="default"
              onPress={() => setViewRow(null)}
            >
              关闭
            </AppButton>
            <AppButton
              size="sm"
              variant="primary"
              disabled={viewRow === null}
              onPress={() => {
                if (viewRow) openDetailPage(viewRow)
              }}
            >
              查看详情
            </AppButton>
          </>
        }
      >
        <Descriptions items={detailItems(viewRow)} columns={2} bordered size="sm" />
      </AppModal>
    </PageShell>
  )
}

export default function ChargingBillingPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 电费账单">
      <BillingContent />
    </PlatformGate>
  )
}
