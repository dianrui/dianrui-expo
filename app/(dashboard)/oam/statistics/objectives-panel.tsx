import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Spinner, Text, useMedia, useTheme, XStack, YStack } from 'tamagui'

import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { UiGlyph } from '@/components/icons'
import { KitAvatar } from '@/components/kit/Avatar'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal } from '@/components/kit/Modal'
import { KitProgress } from '@/components/kit/Progress'
import { Statistic } from '@/components/kit/Statistic'
import { CardBox, FilterCard, FilterGrid, FilterRow, PageShell } from '@/components/kit/TableShell'
import { Tag } from '@/components/kit/Tag'
import { Tooltip } from '@/components/kit/Tooltip'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { useThemeMode } from '@/context/ThemeContext'
import { gray, warning } from '@/theme/colors'
import {
  getObjectivePanelPersons,
  getObjectivePanelStatistic,
  saveObjectivePanelException,
  type ObjectivePanelMonth,
  type ObjectivePanelOverview,
  type ObjectivePanelPerson,
  type ObjectivePanelProvince,
  type ObjectivePanelStation,
} from '@/lib/api/objectives-panel'

/**
 * 运维目标看板 —— 对照 aofeine-yz `oam/statistical/objectives-panel/index.vue`：
 * Page(运维目标看板) → 筛选卡（运维经理 / 电站名称 / 统计年份 + 刷新）
 * → 负责人概览卡（头像 + 负责 N 个电站，覆盖 M 个省份 + 4 个指标）
 * → 省份可折叠卡（省名 + 电站数 + 4 项汇总）→ 电站目标卡
 * （名称 / 并网月数 / 三项目标 / 月度图表 / 达成率 / 三项累计 / 情况说明 + 工单）
 * → 编辑情况说明弹窗。参考页的「回到顶部」悬浮按钮本轮未实现（见交付报告）。
 */

const CURRENT_YEAR = String(new Date().getFullYear())
const MAX_REMARK = 200

type Notice = { text: string; tone: 'success' | 'warning' }
type Filters = { chargeperson: string; siteName: string; year: string }
type MonthPoint = ObjectivePanelMonth & { month: number }

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    const message = error.message.trim()
    if (message && !/notlogin|not login|401/i.test(message)) return message
  }
  return '登录状态已失效，请重新登录后查看运维目标看板'
}

function hasValue(value: unknown) {
  return value !== null && value !== undefined && value !== ''
}

function numeric(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function metric(value: number, digits = 2) {
  return value.toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

/** 不带单位的数值（缺失显示 -，不用 0 冒充数据） */
function numberText(value: unknown, digits = 2) {
  if (!hasValue(value)) return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return metric(parsed, digits)
}

function countText(value: unknown) {
  return hasValue(value) ? String(value) : '0'
}

/** 达成率 0~1 → 百分比数字（不含 %，交给 Statistic 的 suffix） */
function rateText(value: unknown) {
  if (!hasValue(value)) return '-'
  const rate = Number(value)
  if (!Number.isFinite(rate)) return '-'
  return (rate * 100).toFixed(2)
}

/** 达成率 0~1 → 百分比文案，缺失时显示 -，避免凭空出现 0% */
function percentage(value: unknown) {
  const text = rateText(value)
  return text === '-' ? '-' : `${text}%`
}

/** 达成率不足 100% 红色，达成 / 超出青绿色（与参考页同义，用主题 token） */
function rateColor(value: unknown) {
  if (!hasValue(value)) return '$gray10'
  const rate = Number(value)
  if (!Number.isFinite(rate)) return '$gray10'
  return rate >= 1 ? '$green10' : '$red10'
}

/** 同比：>= 0 记为上箭头（参考页 is-trend-up 为红色），负值为绿色 */
function trendColor(value: unknown) {
  if (!hasValue(value)) return '$gray10'
  return numeric(value) >= 0 ? '$red10' : '$green10'
}

/** 后端月份顺序不保证，按 month 升序排列 */
function monthPoints(items: ObjectivePanelMonth[] | undefined): MonthPoint[] {
  if (!Array.isArray(items)) return []
  return items
    .map((item, index) => ({ ...item, month: numeric(item.month) || index + 1 }))
    .sort((a, b) => a.month - b.month)
}

function Figure({
  color,
  label,
  unit,
  value,
}: {
  color?: string
  label: string
  unit?: string
  value: string
}) {
  return (
    <YStack gap={2} minW={84}>
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <XStack items="baseline" gap={3}>
        <Text fontSize={16} fontWeight="700" color={(color ?? '$color') as any}>
          {value}
        </Text>
        {unit ? (
          <Text fontSize={12} color="$gray10">
            {unit}
          </Text>
        ) : null}
      </XStack>
    </YStack>
  )
}

function HeaderStat({
  color,
  label,
  unit,
  value,
}: {
  color?: string
  label: string
  unit?: string
  value: string
}) {
  return (
    <XStack items="baseline" gap={4}>
      <Text fontSize={14} color="$gray10">
        {label}
      </Text>
      <Text fontSize={15} fontWeight="600" color={(color ?? '$color') as any}>
        {value}
      </Text>
      {unit ? (
        <Text fontSize={12} color="$gray10">
          {unit}
        </Text>
      ) : null}
    </XStack>
  )
}

/** 指标格：等宽栅格里容纳一张 `Statistic` */
function StatCell({ children }: { children: ReactNode }) {
  return (
    <YStack flex={1} minW={170}>
      {children}
    </YStack>
  )
}

function EditRemarkButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme()
  const color = theme.gray9?.get?.() ?? gray[600]

  return (
    <Tooltip label="编辑情况说明">
      <Button
        unstyled
        width={26}
        height={26}
        rounded={4}
        items="center"
        justify="center"
        cursor="pointer"
        aria-label="编辑情况说明"
        hoverStyle={{ bg: '$backgroundHover' }}
        pressStyle={{ opacity: 0.7 }}
        onPress={onPress}
      >
        <UiGlyph name="pencil" color={color} size={16} />
      </Button>
    </Tooltip>
  )
}

function StationCard({
  onEdit,
  station,
}: {
  onEdit: (station: ObjectivePanelStation) => void
  station: ObjectivePanelStation
}) {
  const { brandColor } = useTemplateConfig()
  const { resolvedTheme } = useThemeMode()
  /** 目标曲线用中性灰：浅色/深色主题各取一档，避免深色下对比度不足 */
  const targetColor = resolvedTheme === 'dark' ? gray[300] : gray[600]
  const months = useMemo(() => monthPoints(station.items), [station.items])
  const rate = numeric(station.progress)
  const trendUp = numeric(station.samePeriodLastYear) >= 0
  const trendValue = Math.abs(numeric(station.samePeriodLastYear) * 100)
  const exceptions = Array.isArray(station.factorList) ? station.factorList : []
  const tickets = (Array.isArray(station.workStatisticList) ? station.workStatisticList : []).map(
    (item, index) => ({
      desc: item.workOrderTypeDesc || item.workOrderType || `工单${index + 1}`,
      value: numeric(item.processing) + numeric(item.unstarted),
    })
  )

  const chartSeries = useMemo(
    () => [
      {
        color: targetColor,
        data: months.map((item) => Math.round(numeric(item.energyKwhTarget) / 10) / 100),
        name: '发电目标',
      },
      {
        color: brandColor,
        data: months.map((item) => Math.round(numeric(item.energyKwh) / 10) / 100),
        name: '发电完成',
      },
    ],
    [brandColor, months, targetColor]
  )

  return (
    <CardBox p={20} gap={16}>
      {/* 顶部：电站名 + 并网月数 + 三项年度目标 */}
      <XStack
        width="100%"
        justify="space-between"
        items="center"
        gap={16}
        flexWrap="wrap"
        pb={12}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <XStack items="center" gap={12} flex={1} minW={220}>
          <YStack width={42} height={42} rounded={10} bg="$blue3" items="center" justify="center">
            <Text fontSize={20}>🏭</Text>
          </YStack>
          <YStack gap={4} flex={1} minW={0}>
            <Text fontSize={17} fontWeight="700" color="$color" numberOfLines={1}>
              {station.siteName || '未命名电站'}
            </Text>
            <XStack>
              <Tag size="sm">{`并网 ${countText(station.numOfMonthsOnline)} 个月`}</Tag>
            </XStack>
          </YStack>
        </XStack>

        <XStack gap={24} flexWrap="wrap">
          <Figure
            label="装机容量"
            unit="kWp"
            value={numberText(numeric(station.installcapacity))}
          />
          <Figure
            label="全年发电目标"
            unit="MWh"
            value={numberText(numeric(station.energyKwhTarget) / 1000)}
          />
          <Figure
            label="全年满发小时目标"
            unit="h"
            value={numberText(numeric(station.serviceHoursTarget))}
          />
        </XStack>
      </XStack>

      {/* 中部：月度目标 / 完成图表 + 达成率 + 三项累计 */}
      <YStack flexDirection="row" flexWrap="wrap" gap={24} items="flex-start">
        <YStack flex={1} minW={300} gap={8}>
          <Text fontSize={12} color="$gray10">
            月度目标 / 完成对比（MWh）
          </Text>
          {months.length > 0 ? (
            <SimpleAreaChart
              categories={months.map((item) => `${item.month}月`)}
              height={200}
              series={chartSeries}
            />
          ) : (
            <Text fontSize={12} color="$gray10">
              暂无月度目标 / 完成数据
            </Text>
          )}
        </YStack>

        <XStack gap={28} flexWrap="wrap" items="center">
          <YStack gap={6} minW={140}>
            <Text fontSize={12} color="$gray10">
              当前达成率
            </Text>
            <Text fontSize={22} fontWeight="700" color={rateColor(station.progress) as any}>
              {percentage(station.progress)}
            </Text>
            <KitProgress value={Math.max(0, Math.min(100, rate * 100))} size={6} />
          </YStack>

          <YStack gap={10}>
            <Figure
              label="年发电累计"
              unit="MWh"
              value={numberText(numeric(station.energyKwh) / 1000)}
            />
            <Figure
              label="年满发累计"
              unit="h"
              value={numberText(numeric(station.serviceHours))}
            />
            <Figure
              color={hasValue(station.samePeriodLastYear) ? (trendColor(station.samePeriodLastYear) as string) : undefined}
              label="年累计同比"
              value={
                hasValue(station.samePeriodLastYear)
                  ? `${trendUp ? '↑' : '↓'} ${trendValue.toFixed(2)}%`
                  : '-'
              }
            />
          </YStack>
        </XStack>
      </YStack>

      {/* 底部：情况说明 + 工单统计 */}
      <YStack
        rounded={10}
        borderWidth={1}
        borderColor="$borderColor"
        borderLeftWidth={3}
        borderLeftColor={warning[500]}
        bg="$yellow5"
        p={12}
        gap={8}
      >
        <XStack justify="space-between" items="center" gap={8}>
          <Text fontSize={14} fontWeight="600" color="$yellow10">
            ⚠️ 情况说明
          </Text>
          <EditRemarkButton onPress={() => onEdit(station)} />
        </XStack>

        <YStack gap={4}>
          {exceptions.length > 0 ? (
            exceptions.map((item, index) => (
              <XStack key={`${item.exceptionFactorDesc || '异常'}-${index}`} gap={4} items="flex-start">
                <Text fontSize={14} fontWeight="600" color="$gray11" shrink={0}>
                  {item.exceptionFactorDesc || '异常'}：
                </Text>
                <Text fontSize={14} color="$gray11" flex={1} numberOfLines={2}>
                  {item.remark || '待处理'}
                </Text>
              </XStack>
            ))
          ) : (
            <Text fontSize={14} color="$gray10">
              暂无情况
            </Text>
          )}
        </YStack>

        {tickets.length > 0 ? (
          <XStack
            gap={20}
            flexWrap="wrap"
            justify="space-around"
            pt={10}
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            {tickets.map((item, index) => (
              <Text key={`${item.desc}-${index}`} fontSize={13} color="$gray11">
                {item.desc}：
                <Text fontSize={13} fontWeight="700" color="$color">
                  {item.value}
                </Text>
              </Text>
            ))}
          </XStack>
        ) : null}
      </YStack>
    </CardBox>
  )
}

function ProvinceBlock({
  expanded,
  onEdit,
  onToggle,
  province,
}: {
  expanded: boolean
  onEdit: (station: ObjectivePanelStation) => void
  onToggle: () => void
  province: ObjectivePanelProvince
}) {
  const stations = Array.isArray(province.items) ? province.items : []

  return (
    <CardBox overflow="hidden">
      <XStack
        width="100%"
        px={20}
        py={16}
        gap={12}
        flexWrap="wrap"
        items="center"
        justify="space-between"
        bg="$gray1"
        cursor="pointer"
        onPress={onToggle}
        hoverStyle={{ bg: '$backgroundHover' }}
      >
        <XStack items="center" gap={12} flex={1} minW={220}>
          <Text fontSize={20}>🏛️</Text>
          <Text fontSize={18} fontWeight="700" color="$color" numberOfLines={1}>
            {province.province || '未知省份'}
          </Text>
          <Tag size="sm">{`${countText(province.siteCount)} 个电站`}</Tag>
        </XStack>

        <XStack gap={24} flexWrap="wrap" items="center">
          <HeaderStat
            label="装机容量"
            unit="MWp"
            value={numberText(numeric(province.installcapacity) / 1000)}
          />
          <HeaderStat
            label="全年发电目标"
            unit="MWh"
            value={numberText(numeric(province.energyKwhTarget) / 1000)}
          />
          <HeaderStat
            label="全年满发小时目标"
            unit="h"
            value={numberText(numeric(province.serviceHoursTarget))}
          />
          <HeaderStat
            color={rateColor(province.progress)}
            label="当前达成率"
            unit="%"
            value={rateText(province.progress)}
          />
        </XStack>

        <Text fontSize={12} color="$gray10">
          {expanded ? '收起 ▾' : '展开 ▸'}
        </Text>
      </XStack>

      {expanded ? (
        <YStack p={20} gap={16} borderTopWidth={1} borderColor="$borderColor">
          {stations.length > 0 ? (
            stations.map((station, index) => (
              <StationCard
                key={station.siteUuid || `${province.province || 'province'}-${index}`}
                onEdit={onEdit}
                station={station}
              />
            ))
          ) : (
            <YStack items="center" py={16}>
              <Text fontSize={14} color="$gray10">
                暂无电站数据
              </Text>
            </YStack>
          )}
        </YStack>
      ) : null}
    </CardBox>
  )
}

function EditRemarkModal({
  editing,
  error,
  onChangeRemark,
  onClose,
  onSave,
  remark,
  saving,
}: {
  editing: null | ObjectivePanelStation
  error: null | string
  onChangeRemark: (text: string) => void
  onClose: () => void
  onSave: () => void
  remark: string
  saving: boolean
}) {
  return (
    <AppModal
      open={editing !== null}
      onClose={onClose}
      title="编辑情况说明"
      width={520}
      footer={
        <XStack gap={8} justify="flex-end">
          <AppButton variant="default" disabled={saving} onPress={onClose}>
            取消
          </AppButton>
          <AppButton variant="primary" loading={saving} onPress={onSave}>
            保存
          </AppButton>
        </XStack>
      }
    >
      <Text fontSize={13} color="$gray10" numberOfLines={1}>
        {editing?.siteName || '未命名电站'}
      </Text>
      <AppTextArea
        value={remark}
        onChangeText={onChangeRemark}
        placeholder="请输入情况说明"
        numberOfLines={4}
      />
      <Text fontSize={11} color="$gray10">
        {`${remark.length}/${MAX_REMARK}`}
      </Text>
      {error ? (
        <Text fontSize={12} color="$red10">
          {error}
        </Text>
      ) : null}
    </AppModal>
  )
}

export default function ObjectivesPanelPage() {
  const [persons, setPersons] = useState<ObjectivePanelPerson[]>([])
  const [personError, setPersonError] = useState<null | string>(null)
  const [filters, setFilters] = useState<Filters>({
    chargeperson: '',
    siteName: '',
    year: CURRENT_YEAR,
  })
  const [applied, setApplied] = useState<null | Filters>(null)
  const [overview, setOverview] = useState<null | ObjectivePanelOverview>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [editing, setEditing] = useState<null | ObjectivePanelStation>(null)
  const [remark, setRemark] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<null | string>(null)

  const media = useMedia()
  const cardPad = media['max-md'] ? 16 : 24

  const requestId = useRef(0)

  const load = useCallback(async (query: Filters): Promise<boolean> => {
    if (!query.chargeperson) {
      setOverview(null)
      setLoading(false)
      return false
    }
    const id = requestId.current + 1
    requestId.current = id
    setLoading(true)
    setError(null)
    try {
      const list = await getObjectivePanelStatistic({
        chargeperson: query.chargeperson,
        siteName: query.siteName.trim() || undefined,
        year: query.year.trim() || undefined,
      })
      if (requestId.current !== id) return false
      setOverview(list[0] ?? null)
      return true
    } catch (err) {
      if (requestId.current !== id) return false
      setOverview(null)
      setError(errorMessage(err))
      return false
    } finally {
      if (requestId.current === id) setLoading(false)
    }
  }, [])

  // 首次进入：先取运维经理列表，默认选中第一位（与参考页一致）
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await getObjectivePanelPersons()
        if (cancelled) return
        setPersons(list)
        const first = list[0]?.fullName ?? ''
        const next: Filters = { chargeperson: first, siteName: '', year: CURRENT_YEAR }
        setFilters(next)
        setApplied(next)
        if (!first) setLoading(false)
      } catch (err) {
        if (cancelled) return
        setPersonError(errorMessage(err))
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // 已生效的筛选条件变化时才真正请求，避免每次输入都打后端
  useEffect(() => {
    if (!applied) return
    void load(applied)
  }, [applied, load])

  // 输入 500ms 后自动查询（原站 watch + useDebounceFn(500) 的行为）
  useEffect(() => {
    if (!applied) return
    const same =
      filters.chargeperson === applied.chargeperson &&
      filters.siteName === applied.siteName &&
      filters.year === applied.year
    if (same) return
    if (filters.year !== '' && !/^\d{4}$/.test(filters.year)) return
    const timer = setTimeout(() => {
      setApplied({
        chargeperson: filters.chargeperson,
        siteName: filters.siteName,
        year: filters.year,
      })
    }, 500)
    return () => clearTimeout(timer)
  }, [applied, filters])

  const personOptions = useMemo(
    () => persons.map((person) => ({ label: person.fullName, value: person.fullName })),
    [persons]
  )

  const provinces = useMemo(
    () => (Array.isArray(overview?.items) ? overview.items : []),
    [overview]
  )

  const openEdit = useCallback((station: ObjectivePanelStation) => {
    setEditing(station)
    setRemark('')
    setSaveError(null)
  }, [])

  const closeEdit = () => {
    if (!saving) setEditing(null)
  }

  const handleQuery = () => {
    if (!filters.chargeperson) {
      setNotice({ text: '暂无运维经理数据，无法查询', tone: 'warning' })
      return
    }
    setApplied({
      chargeperson: filters.chargeperson,
      siteName: filters.siteName,
      year: filters.year,
    })
  }

  const handleRefresh = () => {
    const query = applied ?? filters
    if (!query.chargeperson) {
      setNotice({ text: '暂无运维经理数据，无法刷新', tone: 'warning' })
      return
    }
    void load(query).then((ok) => {
      if (ok) setNotice({ text: '刷新成功', tone: 'success' })
    })
  }

  const handleSave = async () => {
    if (!editing) return
    const text = remark.trim()
    if (!text) {
      setSaveError('请输入情况说明')
      return
    }
    if (!editing.siteUuid) {
      setSaveError('缺少电站标识，无法保存情况说明')
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      await saveObjectivePanelException({
        remark: text,
        siteUuid: String(editing.siteUuid),
      })
      setEditing(null)
      setNotice({ text: '保存成功', tone: 'success' })
      if (applied) void load(applied)
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <PageShell title="运维目标看板">
      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}
      {notice ? (
        <Alert
          variant={notice.tone === 'success' ? 'success' : 'warning'}
          title="提示"
          message={notice.text}
        />
      ) : null}
      {personError ? (
        <Alert variant="error" title="负责人列表加载失败" message={personError} />
      ) : null}

      <FilterCard
        actions={
          <AppButton variant="primary" loading={loading} onPress={handleRefresh}>
            刷新
          </AppButton>
        }
      >
        <FilterGrid>
          <FilterRow label="运维经理">
            <AppSelect
              options={personOptions}
              value={filters.chargeperson}
              onChange={(value) => setFilters((prev) => ({ ...prev, chargeperson: value }))}
              placeholder="运维经理"
            />
          </FilterRow>

          <FilterRow label="电站名称">
            <AppInput
              value={filters.siteName}
              onChangeText={(value) => setFilters((prev) => ({ ...prev, siteName: value }))}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>

          <FilterRow label="统计年份">
            <DateField
              value={filters.year}
              onChange={(next) => setFilters((prev) => ({ ...prev, year: next.slice(0, 4) }))}
              mode="month"
              placeholder="请选择年份"
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      {loading && !overview ? (
        <YStack items="center" justify="center" py={60}>
          <Spinner size="large" color="$color" />
        </YStack>
      ) : null}

      {overview ? (
        <CardBox p={cardPad} gap={20}>
          <XStack items="center" gap={20} flexWrap="wrap">
            <KitAvatar name={overview.chargeperson} src={overview.avatar} size={84} />
            <YStack gap={6} flex={1} minW={0}>
              <Text fontSize={24} fontWeight="700" color="$color" numberOfLines={1}>
                {overview.chargeperson || '未命名负责人'}
              </Text>
              <XStack gap={4} items="baseline" flexWrap="wrap">
                <Text fontSize={14} color="$gray10">
                  负责
                </Text>
                <Text fontSize={16} fontWeight="600" color="$color">
                  {countText(overview.siteCount)}
                </Text>
                <Text fontSize={14} color="$gray10">
                  个电站，覆盖
                </Text>
                <Text fontSize={16} fontWeight="600" color="$color">
                  {String(provinces.length)}
                </Text>
                <Text fontSize={14} color="$gray10">
                  个省份
                </Text>
              </XStack>
            </YStack>
          </XStack>

          <XStack gap={12} flexWrap="wrap">
            <StatCell>
              <Statistic
                title="装机容量"
                value={numberText(numeric(overview.installcapacity) / 1000)}
                suffix="MWp"
              />
            </StatCell>
            <StatCell>
              <Statistic
                title="全年发电目标"
                value={numberText(numeric(overview.energyKwhTarget) / 1000)}
                suffix="MWh"
              />
            </StatCell>
            <StatCell>
              <Statistic
                title="全年满发小时目标"
                value={numberText(numeric(overview.serviceHoursTarget))}
                suffix="h"
              />
            </StatCell>
            <StatCell>
              <Statistic
                title="当前达成率"
                value={
                  <Text
                    fontSize={24}
                    fontWeight="600"
                    color={rateColor(overview.progress) as any}
                  >
                    {rateText(overview.progress)}
                  </Text>
                }
                suffix="%"
              />
            </StatCell>
          </XStack>
        </CardBox>
      ) : null}

      {overview ? (
        provinces.length > 0 ? (
          <YStack gap={16}>
            {provinces.map((province, index) => {
              const key = `${province.province || '未知省份'}-${index}`
              return (
                <ProvinceBlock
                  key={key}
                  expanded={!collapsed[key]}
                  onEdit={openEdit}
                  onToggle={() =>
                    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  province={province}
                />
              )
            })}
          </YStack>
        ) : (
          <CardBox p={28}>
            <EmptyState text="暂无数据" />
          </CardBox>
        )
      ) : null}

      {!loading && !overview && !error ? (
        <CardBox p={28}>
          <EmptyState text="暂无数据" />
        </CardBox>
      ) : null}

      <EditRemarkModal
        editing={editing}
        error={saveError}
        onChangeRemark={(text) => setRemark(text.slice(0, MAX_REMARK))}
        onClose={closeEdit}
        onSave={() => void handleSave()}
        remark={remark}
        saving={saving}
      />
    </PageShell>
  )
}
