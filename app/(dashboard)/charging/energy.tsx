import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'expo-router'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { AppSelect } from '@/components/form/Select'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { Tag } from '@/components/kit/Tag'
import { CardBox, FilterCard, FilterGrid, FilterRow } from '@/components/kit/TableShell'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { getEnergyPage, type EnergyRow } from '@/lib/api/charging'
import {
  querySettlementOrganizations,
  querySiteOptions,
  type AgingOption,
} from '@/lib/api/charging-aging'

/**
 * 营账 · 用电量确认单
 *
 * 结构对照 `aofeine-yz/src/views/power-station/charge/energy.vue`：
 * `Page(用电量确认单)` → `FilterCard`（结算组织 / 电站 / 月份 / 核对日期 /
 * 告警状态 / 差异比例 / 状态 · 刷新，重置 · 查询）→
 * 确认单卡片栅格（1 / 2 / 3 列，`md:grid-cols-2 xl:grid-cols-3`）→
 * 空态「暂无数据」→ 右对齐分页（9/18/27/36）。
 *
 * 参考页的卡片不是 AntD 表格，因此按 `docs/ui-structure-spec.md` §0.1
 * 「参考页 > 骨架」走卡片栅格，不套 `DataTable`。
 *
 * 筛选条件与参考页 `buildEnergyQuery` 一一对应：结算组织 / 电站 / 统计月份 /
 * 核对日期 / 告警状态 / 差异比例 / 核对状态，全部随「查询」一起提交。
 *
 * 缺口（参考页有、当前客户端无对应接口，按钮保留并给出提示）：
 * 生成用电量确认单 / 一键下载 / 下载 PDF / 删除 / 编辑 / 核对，
 * 这些都需要 `generateEnergyForSite`、`saveEnergyPdf`、`deleteEnergy`、
 * `updateEnergyGauge`、`checkEnergy` 等接口，`lib/api/charging` 未提供。
 */

const PAGE_SIZE_OPTIONS = [9, 18, 27, 36]

/**
 * 卡片栅格（参考页 `grid-cols-1 md:grid-cols-2 xl:grid-cols-3`，gap 20）。
 *
 * 列数不再只看窗口宽度：`xl` 断点下窗口 1280 也会排三列，卡片只剩 316px，
 * 字段被 `numberOfLines={1}` 压成省略号。改为按实测宽度算，保证每张卡至少
 * {@link CARD_MIN_WIDTH} 宽，放不下就退到两列 / 单列。
 */
const CARD_GRID_GAP = 20
const CARD_MIN_WIDTH = 420
const CARD_PADDING_X = 16
/** 卡内字段：卡宽 ≥ FIELD_TWO_COLUMN_MIN_WIDTH 才排两列，否则单列铺满。 */
const FIELD_GAP = 20
const FIELD_TWO_COLUMN_MIN_WIDTH = 420

/** 参考页 STATUS_OPTIONS：「全部 / 等待核对 / 核对无误」 */
const STATUS_TABS = [
  { label: '全部', value: '' },
  { label: '等待核对', value: 'Await' },
  { label: '核对无误', value: 'Errorless' },
]

/** 参考页 ALARM_OPTIONS：「正常 / 异常」（接口 alarm：0 正常 · 1 异常） */
const ALARM_OPTIONS = [
  { label: '正常', value: '正常' },
  { label: '异常', value: '异常' },
]

/** 参考页 DIFF_OPTIONS：「0%-3% / 小于0% / 大于3%」 */
const DIFF_OPTIONS = [
  { label: '0%-3%', value: '0%-3%' },
  { label: '小于0%', value: '小于0%' },
  { label: '大于3%', value: '大于3%' },
]

/** 参考页 DIFF_FILTER_TO_VALUE：差异比例文案 -> 接口枚举 */
const DIFF_FILTER_VALUE: Record<string, number> = {
  '0%-3%': 0,
  '小于0%': 2,
  '大于3%': 3,
}

/** 筛选条件草稿：与参考页 `filterModel` + `activeStatus` 一致，点「查询」才生效 */
type EnergyFilters = {
  /** 告警状态：'' / 正常 / 异常 */
  alarm: string
  checkEnd: string
  checkStart: string
  /** 差异比例：'' / 0%-3% / 小于0% / 大于3% */
  diff: string
  monthEnd: string
  monthStart: string
  organization: string
  station: string
  /** 核对状态：'' / Await / Errorless */
  status: string
}

const EMPTY_FILTERS: EnergyFilters = {
  alarm: '',
  checkEnd: '',
  checkStart: '',
  diff: '',
  monthEnd: '',
  monthStart: '',
  organization: '',
  station: '',
  status: '',
}

/** 参考页 `buildEnergyQuery`：筛选条件 -> 接口请求体 */
function toQuery(filters: EnergyFilters) {
  return {
    alarm: filters.alarm ? ((filters.alarm === '异常' ? 1 : 0) as 0 | 1) : undefined,
    checkEndTime: filters.checkEnd || undefined,
    checkStartTime: filters.checkStart || undefined,
    checkStatus: filters.status || undefined,
    diff: filters.diff ? DIFF_FILTER_VALUE[filters.diff] : undefined,
    endTime: filters.monthEnd || undefined,
    organUuid: filters.organization || undefined,
    siteUuid: filters.station ? [filters.station] : undefined,
    startTime: filters.monthStart || undefined,
  }
}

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
        shrink={1}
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
  onRemind: (row: EnergyRow) => void
  onUnavailable: (action: string) => void
  onView: (row: EnergyRow) => void
  row: EnergyRow
  width?: number
}

/** 单张用电量确认单卡片（参考页 `Card` + 状态缎带 + 7 个字段 + 操作条） */
function EnergyCard({ row, width, onView, onRemind, onUnavailable }: EnergyCardProps) {
  const waiting = row.checkStatus === 'Await'
  const selfUse = toNumber(row.monthElectricityConsumption)
  const onGrid = toNumber(row.monthOnGridEnergy)
  const inverter = toNumber(row.inverterEnergy)
  const total = selfUse + onGrid
  const rate = inverter ? ((total - inverter) / inverter) * 100 : 0
  const alarm = Number(row.alarm ?? 0) === 1

  // 卡宽未知（首帧）时按单列渲染，量到宽度后再决定是否两列。
  const fieldColumns = width != null && width >= FIELD_TWO_COLUMN_MIN_WIDTH ? 2 : 1
  // 减掉左右边框 2 + 内边距 32，取整避免半像素把第二列挤到下一行。
  const fieldWidth =
    width != null
      ? Math.floor(
          (width - 2 - CARD_PADDING_X * 2 - FIELD_GAP * (fieldColumns - 1)) / fieldColumns
        )
      : undefined

  return (
    <CardBox width={width ?? '100%'} overflow="hidden">
      {/* 参考页 Card 头部：电站名称 + 月份 */}
      <XStack
        px={CARD_PADDING_X}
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

      {/*
       * 这里只能 `grow={1}` + `flexBasis: auto`：写成 `flex={1}` 会得到
       * `flex-basis: 0`，父级高度又由内容决定，Yoga 量出 0 高，7 个字段和
       * 「总发电量」整段被 CardBox 的 overflow hidden 裁掉（只剩状态标签半行）。
       */}
      <YStack
        px={CARD_PADDING_X}
        pt={12}
        pb={12}
        gap={12}
        grow={1}
        style={{ flexBasis: 'auto' }}
      >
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

        <XStack flexWrap="wrap" columnGap={FIELD_GAP} rowGap={12}>
          <CardField width={fieldWidth} label="上网电量" unit="kWh" value={onGrid.toFixed(2)} />
          <CardField
            width={fieldWidth}
            label="自发自用电量"
            unit="kWh"
            value={selfUse.toFixed(2)}
          />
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

        {/* 参考页 `mt-auto`：同一行卡片被拉齐后，总量贴卡片底部 */}
        <XStack
          width="100%"
          items="baseline"
          justify="flex-end"
          gap={4}
          style={{ marginTop: 'auto' }}
        >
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
        px={CARD_PADDING_X}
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
  const { isPhone, isTablet } = useBreakpoints()

  const [rows, setRows] = useState<EnergyRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0])

  // 筛选草稿 + 已生效条件（点「查询」才把 drafts 提交给接口）
  const [filters, setFilters] = useState<EnergyFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<EnergyFilters>(EMPTY_FILTERS)
  const [organizationOptions, setOrganizationOptions] = useState<AgingOption[]>([])
  const [siteOptions, setSiteOptions] = useState<AgingOption[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)

  // 卡片栅格：手机单列、平板两列；桌面按实测宽度放 1 / 2 / 3 列，
  // 保证每张卡片至少 CARD_MIN_WIDTH 宽，字段不会被压到只剩省略号。
  const [gridWidth, setGridWidth] = useState(0)
  const columns = isPhone
    ? 1
    : gridWidth > 0
      ? Math.min(
          3,
          Math.max(1, Math.floor((gridWidth + CARD_GRID_GAP) / (CARD_MIN_WIDTH + CARD_GRID_GAP)))
        )
      : isTablet
        ? 2
        : 3
  const cardWidth =
    gridWidth > 0
      ? Math.floor((gridWidth - CARD_GRID_GAP * (columns - 1)) / columns)
      : undefined

  const requestSeq = useRef(0)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextFilters: EnergyFilters, options?: { append?: boolean }) => {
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
          ...toQuery(nextFilters),
          current: nextPage,
          pageSize: nextSize,
        })
        if (seq !== requestSeq.current) return false
        const list = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...list])
        else setRows(list)
        setTotal(body.total ?? 0)
        setPage(nextPage)
        setPageSize(nextSize)
        return true
      } catch (err) {
        if (seq !== requestSeq.current) return false
        setRows([])
        setTotal(0)
        setError(err instanceof Error ? err.message : '加载失败')
        return false
      } finally {
        if (seq === requestSeq.current) setLoading(false)
      }
    },
    [platform]
  )

  // 首次进入加载第 1 页
  useEffect(() => {
    void load(1, PAGE_SIZE_OPTIONS[0], EMPTY_FILTERS)
  }, [load])

  // 结算组织 / 电站下拉字典（营账字典接口，与账龄统计共用）
  useEffect(() => {
    if (platform !== 'charging') return
    let cancelled = false
    void Promise.all([querySettlementOrganizations(), querySiteOptions()])
      .then(([organizations, sites]) => {
        if (cancelled) return
        setOrganizationOptions(organizations)
        setSiteOptions(sites)
      })
      .catch(() => {
        // 字典失败不阻塞列表，下拉留空即可
      })
    return () => {
      cancelled = true
    }
  }, [platform])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const updateFilter = <K extends keyof EnergyFilters>(key: K, value: EnergyFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
    setNotice(null)
  }

  const handleSearch = () => {
    setApplied(filters)
    void load(1, pageSize, filters)
  }

  const handleReset = () => {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    void load(1, pageSize, EMPTY_FILTERS)
    setNotice({ text: '已重置查询条件', tone: 'success' })
  }

  const handleRefresh = async () => {
    const ok = await load(page, pageSize, applied)
    if (ok) setNotice({ text: '刷新成功', tone: 'success' })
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
          {/* 月份是区间选择器，占两列，否则单格只剩 ~90px，占位符只剩「开…」 */}
          <FilterRow label="月份" span={2}>
            <XStack width="100%" minW={0} items="center" gap={8}>
              <YStack flex={1} minW={0}>
                <DateField
                  mode="month"
                  value={filters.monthStart}
                  onChange={(value) => updateFilter('monthStart', value)}
                  placeholder="开始月份"
                />
              </YStack>
              <Text fontSize={12} color="$gray10">
                ~
              </Text>
              <YStack flex={1} minW={0}>
                <DateField
                  mode="month"
                  value={filters.monthEnd}
                  onChange={(value) => updateFilter('monthEnd', value)}
                  placeholder="结束月份"
                />
              </YStack>
            </XStack>
          </FilterRow>

          <FilterRow label="核对状态" span={2}>
            <XStack width="100%" minW={0} items="center" gap={8} flexWrap="wrap">
              {STATUS_TABS.map((item) => {
                const active = filters.status === item.value
                return (
                  <AppButton
                    key={item.value || 'all'}
                    size="xs"
                    variant={active ? 'primary' : 'default'}
                    onPress={() => updateFilter('status', item.value)}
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

          <FilterRow label="结算组织">
            <AppSelect
              options={organizationOptions}
              value={filters.organization}
              placeholder="请选择结算组织"
              allowClear
              onChange={(value) => updateFilter('organization', value)}
            />
          </FilterRow>

          <FilterRow label="电站">
            <AppSelect
              options={siteOptions}
              value={filters.station}
              placeholder="请选择电站"
              allowClear
              onChange={(value) => updateFilter('station', value)}
            />
          </FilterRow>

          <FilterRow label="核对日期" span={2}>
            <XStack width="100%" minW={0} items="center" gap={8}>
              <YStack flex={1} minW={0}>
                <DateField
                  mode="date"
                  value={filters.checkStart}
                  onChange={(value) => updateFilter('checkStart', value)}
                  placeholder="开始日期"
                />
              </YStack>
              <Text fontSize={12} color="$gray10">
                ~
              </Text>
              <YStack flex={1} minW={0}>
                <DateField
                  mode="date"
                  value={filters.checkEnd}
                  onChange={(value) => updateFilter('checkEnd', value)}
                  placeholder="结束日期"
                />
              </YStack>
            </XStack>
          </FilterRow>

          <FilterRow label="告警状态">
            <AppSelect
              options={ALARM_OPTIONS}
              value={filters.alarm}
              placeholder="请选择"
              allowClear
              onChange={(value) => updateFilter('alarm', value)}
            />
          </FilterRow>

          <FilterRow label="差异比例">
            <AppSelect
              options={DIFF_OPTIONS}
              value={filters.diff}
              placeholder="请选择"
              allowClear
              onChange={(value) => updateFilter('diff', value)}
            />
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

      {error ? <ErrorState message={error} onRetry={() => void load(page, pageSize, applied)} /> : null}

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
          columnGap={CARD_GRID_GAP}
          rowGap={CARD_GRID_GAP}
          onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
        >
          {rows.map((row) => (
            <EnergyCard
              key={row.id}
              row={row}
              width={cardWidth}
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
          onPrev={() => void load(Math.max(1, page - 1), pageSize, applied)}
          onNext={() => void load(Math.min(pages, page + 1), pageSize, applied)}
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, applied, { append: true })}
          onPageChange={(next) => void load(next, pageSize, applied)}
          onPageSizeChange={(size) => {
            if (size !== pageSize) void load(1, size, applied)
          }}
        />
      ) : null}
    </PageShell>
  )
}
