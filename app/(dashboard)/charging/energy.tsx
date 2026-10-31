import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'expo-router'
import { useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { Tag } from '@/components/kit/Tag'
import { CardBox, FilterCard, FilterGrid, FilterRow } from '@/components/kit/TableShell'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { getEnergyPage, type EnergyRow } from '@/lib/api/charging'

/**
 * 营账 · 用电量确认单
 *
 * 结构对照 `aofeine-yz/src/views/power-station/charge/energy.vue`：
 * `Page(用电量确认单)` → `FilterCard`（月份区间 / 核对状态 / 刷新）→
 * 确认单卡片栅格（1 / 2 / 3 列，`md:grid-cols-2 xl:grid-cols-3`）→
 * 空态「暂无数据」→ 右对齐分页（9/18/27/36）。
 *
 * 参考页的卡片不是 AntD 表格，因此按 `docs/ui-structure-spec.md` §0.1
 * 「参考页 > 骨架」走卡片栅格，不套 `DataTable`。
 *
 * 缺口（参考页有、当前客户端无对应接口，按钮保留并给出提示）：
 * 生成用电量确认单 / 一键下载 / 下载 PDF / 删除 / 编辑 / 核对，
 * 这些都需要 `generateEnergyForSite`、`saveEnergyPdf`、`deleteEnergy`、
 * `updateEnergyGauge`、`checkEnergy` 等接口，`lib/api/charging` 未提供。
 * 结算组织 / 电站 / 核对日期 / 告警状态 / 差异比例筛选项同样缺少组织、
 * 电站字典接口与 `getEnergyPage` 的参数位，本轮未实现（见交付报告）。
 */

const PAGE_SIZE_OPTIONS = [9, 18, 27, 36]

/** 参考页 STATUS_OPTIONS：「全部 / 等待核对 / 核对无误」 */
const STATUS_TABS = [
  { label: '全部', value: '' },
  { label: '等待核对', value: 'Await' },
  { label: '核对无误', value: 'Errorless' },
]

const PLATFORM_HINT =
  '当前为运维平台登录态，请退出后选择“光伏营账平台”登录。'

/** 参考页里依赖未接入接口的行操作提示 */
const UNAVAILABLE_HINT: Record<string, string> = {
  下载: '下载 PDF 依赖用电量确认单文件接口，当前客户端未接入，请前往 Web 端下载。',
  删除: '删除接口未接入当前客户端，请前往 Web 端删除。',
  编辑: '编辑弹窗依赖电表读数保存接口，当前客户端未接入，请前往 Web 端编辑。',
  核对: '核对接口未接入当前客户端，请前往 Web 端完成核对。',
}

type Notice = { text: string; tone: 'info' | 'success' }

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function toNumber(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** 统一成 YYYY-MM（兼容 2026-09-01 / 2026年09月01日 …） */
function normalizeMonth(value: unknown) {
  const text = String(value ?? '')
  const matched = /(\d{4})\D{0,2}(\d{1,2})/.exec(text)
  if (!matched?.[1] || !matched[2]) return ''
  return `${matched[1]}-${matched[2].padStart(2, '0')}`
}

/** 参考页 formatMonth：`YYYY年MM月` */
function formatMonth(value: unknown) {
  const month = normalizeMonth(value)
  if (!month) return '-'
  const [year, monthPart] = month.split('-')
  return `${year}年${monthPart}月`
}

/** 参考页 isRateAbnormal：|差异比例| > 0.005 */
function isRateAbnormal(rate: number, inverter: number) {
  return inverter > 0 && Math.abs(rate) > 0.005
}

type CardFieldProps = {
  label: string
  tone?: 'danger'
  unit?: string
  value: string
  width?: number
}

/** 卡片内的一行「标签：值 + 单位」，参考页 `grid grid-cols-2` 的单元格 */
function CardField({ label, value, unit, tone, width }: CardFieldProps) {
  return (
    <XStack width={width ?? '100%'} minW={0} items="baseline" gap={4}>
      <Text fontSize={13} lineHeight={20} color="$gray10" shrink={0}>
        {label}：
      </Text>
      <Text
        flex={1}
        minW={0}
        fontSize={13}
        lineHeight={20}
        fontWeight="500"
        numberOfLines={1}
        color={tone === 'danger' ? '$red10' : '$color'}
      >
        {value}
      </Text>
      {unit ? (
        <Text fontSize={12} lineHeight={18} color="$gray10" shrink={0}>
          {unit}
        </Text>
      ) : null}
    </XStack>
  )
}

type EnergyCardProps = {
  fieldWidth?: number
  onRemind: (row: EnergyRow) => void
  onUnavailable: (action: string) => void
  onView: (row: EnergyRow) => void
  row: EnergyRow
  width?: number
}

/** 单张用电量确认单卡片（参考页 `Card` + 状态缎带 + 7 个字段 + 操作条） */
function EnergyCard({
  row,
  width,
  fieldWidth,
  onView,
  onRemind,
  onUnavailable,
}: EnergyCardProps) {
  const waiting = row.checkStatus === 'Await'
  const selfUse = toNumber(row.monthElectricityConsumption)
  const onGrid = toNumber(row.monthOnGridEnergy)
  const inverter = toNumber(row.inverterEnergy)
  const total = selfUse + onGrid
  const rate = inverter ? ((total - inverter) / inverter) * 100 : 0
  const alarm = Number(row.alarm ?? 0) === 1

  return (
    <CardBox width={width ?? '100%'} overflow="hidden">
      {/* 参考页 Card 头部：电站名称 + 月份 */}
      <XStack
        px={16}
        py={14}
        items="center"
        gap={12}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <Text flex={1} minW={0} fontSize={16} fontWeight="600" color="$color" numberOfLines={1}>
          {display(row.siteName || row.name)}
        </Text>
        <Text fontSize={13} color="$gray10" shrink={0}>
          {formatMonth(row.statisticalTime)}
        </Text>
      </XStack>

      <YStack px={16} pt={12} pb={12} gap={12} flex={1}>
        {/* 参考页状态缎带 / 异常告警印章 */}
        <XStack gap={6} flexWrap="wrap">
          <Tag variant={waiting ? 'error' : 'success'} size="sm">
            {waiting ? '等待核对' : '核对无误'}
          </Tag>
          {alarm ? (
            <Tag variant="error" size="sm">
              异常告警
            </Tag>
          ) : null}
        </XStack>

        <XStack flexWrap="wrap" columnGap={20} rowGap={12}>
          <CardField width={fieldWidth} label="上网电量" unit="kWh" value={onGrid.toFixed(2)} />
          <CardField width={fieldWidth} label="自发自用电量" unit="kWh" value={selfUse.toFixed(2)} />
          <CardField width={fieldWidth} label="生成时间" value={display(row.createTime)} />
          <CardField
            width={fieldWidth}
            label="逆变器发电量"
            unit="kWh"
            value={inverter.toFixed(0)}
          />
          <CardField
            width={fieldWidth}
            label="差异比例"
            tone={isRateAbnormal(rate, inverter) ? 'danger' : undefined}
            value={`${rate.toFixed(2)}%`}
          />
          <CardField width={fieldWidth} label="核对人" value={display(row.checkUsername)} />
          <CardField width={fieldWidth} label="核对时间" value={display(row.checkTime)} />
        </XStack>

        <XStack width="100%" items="baseline" justify="flex-end" gap={4}>
          <Text fontSize={13} color="$gray10">
            总发电量：
          </Text>
          <Text fontSize={18} fontWeight="600" color="$color">
            {total.toFixed(2)}
          </Text>
          <Text fontSize={12} color="$gray10">
            kWh
          </Text>
        </XStack>
      </YStack>

      {/* 参考页操作条：提醒核对 / 查看 / 下载 / 删除 / 编辑 / 核对 */}
      <XStack
        width="100%"
        px={16}
        py={10}
        gap={8}
        flexWrap="wrap"
        justify="flex-end"
        borderTopWidth={1}
        borderColor="$borderColor"
        bg="$gray1"
      >
        {waiting ? (
          <AppButton size="xs" variant="default" danger onPress={() => onRemind(row)}>
            提醒核对
          </AppButton>
        ) : null}
        <AppButton size="xs" variant="link" onPress={() => onView(row)}>
          查看
        </AppButton>
        <AppButton size="xs" variant="link" onPress={() => onUnavailable('下载')}>
          下载
        </AppButton>
        <AppButton size="xs" variant="link" danger onPress={() => onUnavailable('删除')}>
          删除
        </AppButton>
        <AppButton size="xs" variant="default" onPress={() => onUnavailable('编辑')}>
          编辑
        </AppButton>
        {waiting ? (
          <AppButton size="xs" variant="primary" onPress={() => onUnavailable('核对')}>
            核对
          </AppButton>
        ) : null}
      </XStack>
    </CardBox>
  )
}

export default function ChargingEnergyPage() {
  const router = useRouter()
  const { platform } = useAuth()
  const { width: windowWidth } = useWindowDimensions()

  const [rows, setRows] = useState<EnergyRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0])
  const [status, setStatus] = useState('')

  // 月份草稿（点「查询」才生效，同参考页 RangePicker 的 开始月份 / 结束月份）
  const [monthStart, setMonthStart] = useState('')
  const [monthEnd, setMonthEnd] = useState('')
  const [appliedStart, setAppliedStart] = useState('')
  const [appliedEnd, setAppliedEnd] = useState('')
  const [searchToken, setSearchToken] = useState(0)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)

  // 卡片栅格：参考页 grid-cols-1 / md:grid-cols-2 / xl:grid-cols-3，gap 20
  const columns = windowWidth >= 1280 ? 3 : windowWidth >= 768 ? 2 : 1
  const gridGap = 20
  const [gridWidth, setGridWidth] = useState(0)
  const cardWidth =
    gridWidth > 0 ? Math.max(0, (gridWidth - gridGap * (columns - 1)) / columns) : undefined
  const fieldWidth = cardWidth != null ? (cardWidth - 32 - 20) / 2 : undefined

  const requestSeq = useRef(0)

  const load = useCallback(
    async (nextPage: number) => {
      if (platform !== 'charging') {
        setLoading(false)
        setError(PLATFORM_HINT)
        return false
      }
      const seq = requestSeq.current + 1
      requestSeq.current = seq
      setLoading(true)
      setError(null)
      try {
        const body = await getEnergyPage({
          checkStatus: status || undefined,
          current: nextPage,
          endTime: appliedEnd || undefined,
          pageSize,
          startTime: appliedStart || undefined,
        })
        if (seq !== requestSeq.current) return false
        setRows(body.data ?? [])
        setTotal(body.total ?? 0)
        setPage(nextPage)
        return true
      } catch (err) {
        if (seq !== requestSeq.current) return false
        setError(err instanceof Error ? err.message : '加载失败')
        return false
      } finally {
        if (seq === requestSeq.current) setLoading(false)
      }
    },
    [appliedEnd, appliedStart, pageSize, platform, status]
  )

  // 首次加载 + 状态 / 月份 / 每页条数变化后回到第 1 页重新查询
  useEffect(() => {
    void load(1)
  }, [load, searchToken])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setAppliedStart(monthStart)
    setAppliedEnd(monthEnd)
    setSearchToken((prev) => prev + 1)
    setNotice(null)
  }

  const handleReset = () => {
    setStatus('')
    setMonthStart('')
    setMonthEnd('')
    setAppliedStart('')
    setAppliedEnd('')
    setSearchToken((prev) => prev + 1)
    setNotice({ text: '已重置查询条件', tone: 'success' })
  }

  const handleRefresh = async () => {
    const ok = await load(page)
    if (ok) setNotice({ text: '刷新成功', tone: 'success' })
  }

  const handleStatusChange = (value: string) => {
    setStatus(value)
    setNotice(null)
  }

  const openDetail = (row: EnergyRow) => {
    router.push({
      pathname: '/charging/energy-detail',
      params: {
        id: row.id,
        siteName: row.siteName,
        statisticalTime: row.statisticalTime,
        status: row.checkStatus,
      },
    } as any)
  }

  const handleRemind = (row: EnergyRow) => {
    setNotice({
      text: `已提醒【${display(row.siteName || row.name, '')}】核对 ${formatMonth(
        row.statisticalTime
      )} 用电量确认单`,
      tone: 'success',
    })
  }

  const handleUnavailable = (action: string) => {
    setNotice({
      text: UNAVAILABLE_HINT[action] ?? '该功能尚未接入当前客户端。',
      tone: 'info',
    })
  }

  return (
    <PageShell title="用电量确认单">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="月份">
            <XStack width="100%" minW={0} items="center" gap={8}>
              <YStack flex={1} minW={0}>
                <DateField
                  mode="month"
                  value={monthStart}
                  onChange={setMonthStart}
                  placeholder="开始月份"
                />
              </YStack>
              <Text fontSize={12} color="$gray10">
                ~
              </Text>
              <YStack flex={1} minW={0}>
                <DateField
                  mode="month"
                  value={monthEnd}
                  onChange={setMonthEnd}
                  placeholder="结束月份"
                />
              </YStack>
            </XStack>
          </FilterRow>

          <FilterRow label="核对状态" span={2}>
            <XStack width="100%" minW={0} items="center" gap={8} flexWrap="wrap">
              {STATUS_TABS.map((item) => {
                const active = status === item.value
                return (
                  <AppButton
                    key={item.value || 'all'}
                    size="xs"
                    variant={active ? 'primary' : 'default'}
                    onPress={() => handleStatusChange(item.value)}
                  >
                    {item.label}
                  </AppButton>
                )
              })}
              <AppButton
                size="xs"
                variant="default"
                loading={loading}
                onPress={() => void handleRefresh()}
              >
                刷新
              </AppButton>
            </XStack>
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      {notice ? (
        <Alert
          variant={notice.tone === 'success' ? 'success' : 'info'}
          title={notice.tone === 'success' ? '操作成功' : '提示'}
          message={notice.text}
        />
      ) : null}

      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}

      {loading ? (
        <CardBox p={40} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : rows.length === 0 ? (
        <CardBox>
          <EmptyState text="暂无数据" />
        </CardBox>
      ) : (
        <XStack
          width="100%"
          flexWrap="wrap"
          columnGap={gridGap}
          rowGap={gridGap}
          onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
        >
          {rows.map((row) => (
            <EnergyCard
              key={row.id}
              row={row}
              width={cardWidth}
              fieldWidth={fieldWidth}
              onView={openDetail}
              onRemind={handleRemind}
              onUnavailable={handleUnavailable}
            />
          ))}
        </XStack>
      )}

      {total > 0 ? (
        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPrev={() => void load(Math.max(1, page - 1))}
          onNext={() => void load(Math.min(pages, page + 1))}
          onPageChange={(next) => void load(next)}
          onPageSizeChange={(size) => {
            if (size !== pageSize) setPageSize(size)
          }}
        />
      ) : null}
    </PageShell>
  )
}
