import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { Button, Spinner, Text, useMedia, useTheme, XStack, YStack } from 'tamagui'

import { BarLineChart } from '@/components/charts/BarLineChart'
import { RingProgress } from '@/components/charts/RingProgress'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { UiGlyph } from '@/components/icons'
import { KitAvatar } from '@/components/kit/Avatar'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal } from '@/components/kit/Modal'
import { CardBox, FilterCard, FilterGrid, FilterRow, PageShell } from '@/components/kit/TableShell'
import { Tag } from '@/components/kit/Tag'
import { Tooltip } from '@/components/kit/Tooltip'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { useThemeMode } from '@/context/ThemeContext'
import { error as errorPalette, gray, success, warning } from '@/theme/colors'
import {
  getAbnormalTypes,
  getObjectivePanelPersons,
  getObjectivePanelStatistic,
  getSiteExceptionFactors,
  saveSiteExceptionFactors,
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
 * （名称 / 并网月数 / 三项目标 / 柱+折线月度图 / 圆环达成率 / 三项累计 / 情况说明 + 工单）
 * → 情况说明弹窗（问题类型 / 说明 / 一键清除，类型取 `abnormal_type` 字典）。
 *
 * 参考页路由是 `/Statistical/operationAndMaintenanceTargetPanel/:defaultFullName`，
 * 即「带经理姓名的深链」（如 `…/倪耿秋`）；本项目按 app 既有约定改用查询参数
 * `?chargeperson=倪耿秋`，进入页面即预选该经理。参考页的「回到顶部」悬浮按钮
 * 未实现：本地页面滚动容器由 `AppLayout` 的 `ScrollView` 持有，见交付说明。
 */

const CURRENT_YEAR = String(new Date().getFullYear())

type Notice = { text: string; tone: 'success' | 'warning' }
type Filters = { chargeperson: string; siteName: string; year: string }
type MonthPoint = ObjectivePanelMonth & { month: number }

/**
 * 取路由参数里的经理姓名。
 *
 * 参考页从 `route.params.defaultFullName` 读取，并且把菜单链接里的占位符
 * （`:defaultFullName`）当成「没传」处理；这里保持同样的语义。
 */
function routePersonName(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value
  if (!raw) return ''
  const name = String(raw).trim()
  return name.startsWith(':') ? '' : name
}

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
    <YStack gap={2} minW={84} shrink={1}>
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

/** 概览卡右侧的一项汇总指标：上方标签、下方数值 + 单位（参考页 `.objective-panel__overview-item`） */
function OverviewStat({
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
    <YStack gap={2} items="center" minW={96}>
      <Text fontSize={13} lineHeight={20} color="$gray10" numberOfLines={1}>
        {label}
      </Text>
      <XStack items="baseline" gap={4}>
        <Text fontSize={24} lineHeight={30} fontWeight="700" color={(color ?? '$color') as never}>
          {value}
        </Text>
        {unit ? (
          <Text fontSize={13} lineHeight={20} color="$gray10">
            {unit}
          </Text>
        ) : null}
      </XStack>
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
  const media = useMedia()
  const compact = media['max-md']
  const padX = compact ? 16 : 24
  /** 目标折线用中性灰：浅色 / 深色主题各取一档，深色下也能看清 */
  const targetColor = resolvedTheme === 'dark' ? gray[300] : gray[600]
  const months = useMemo(() => monthPoints(station.items), [station.items])
  const rate = numeric(station.progress)
  const percent = Math.max(0, Math.min(100, rate * 100))
  /** 达成 ≥ 100% 青绿、未达成红色（参考页 `a-progress :stroke-color`） */
  const ringColor = rate >= 1 ? success[500] : errorPalette[500]
  const trendUp = numeric(station.samePeriodLastYear) >= 0
  const trendValue = Math.abs(numeric(station.samePeriodLastYear) * 100)
  const exceptions = Array.isArray(station.factorList) ? station.factorList : []
  const tickets = (Array.isArray(station.workStatisticList) ? station.workStatisticList : []).map(
    (item, index) => ({
      desc: item.workOrderTypeDesc || item.workOrderType || `工单${index + 1}`,
      value: numeric(item.processing) + numeric(item.unstarted),
    })
  )

  /** 参考页 ECharts：柱 = 当月发电完成，虚线 = 当月发电目标，纵轴单位 MWh */
  const categories = months.map((item) => `${item.month}月`)
  const completed = months.map((item) => numeric(item.energyKwh) / 1000)
  const target = months.map((item) => numeric(item.energyKwhTarget) / 1000)

  return (
    <CardBox
      p={0}
      overflow="hidden"
      hoverStyle={{ borderColor: brandColor as never, shadowOpacity: 0.14 }}
    >
      <YStack px={padX} pt={16} pb={compact ? 16 : 20} gap={16}>
        {/* 顶部：电站名 + 并网月数 + 三项年度目标（参考页 `.station-card__top`） */}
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
          <XStack items="center" gap={12} flex={1} minW={200}>
            <YStack
              width={42}
              height={42}
              rounded={10}
              bg="$blue3"
              items="center"
              justify="center"
              shrink={0}
            >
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

          <XStack
            gap={compact ? 16 : 24}
            flexWrap="wrap"
            width={compact ? '100%' : undefined}
            minW={0}
          >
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

        {/* 中部：柱 + 折线月度图 / 圆环达成率 / 三项累计（参考页 `.station-card__body`） */}
        <XStack width="100%" gap={compact ? 16 : 28} flexWrap="wrap" items="center">
          <YStack grow={1} flexBasis={compact ? 240 : 320} minW={compact ? 240 : 320} gap={6}>
            <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
              <Text fontSize={12} color="$gray10">
                月度目标 / 完成对比（MWh）
              </Text>
              <XStack gap={12} items="center">
                <XStack gap={4} items="center">
                  <YStack width={8} height={8} rounded={2} bg={brandColor as never} />
                  <Text fontSize={11} color="$gray10">
                    发电完成
                  </Text>
                </XStack>
                <XStack gap={4} items="center">
                  <YStack
                    width={14}
                    height={0}
                    borderTopWidth={2}
                    borderStyle="dashed"
                    borderColor={targetColor as never}
                  />
                  <Text fontSize={11} color="$gray10">
                    发电目标
                  </Text>
                </XStack>
              </XStack>
            </XStack>

            {months.length > 0 ? (
              <BarLineChart
                bar={{ color: brandColor, data: completed }}
                categories={categories}
                height={compact ? 170 : 200}
                line={{ color: targetColor, data: target }}
                valueFormatter={(value) => value.toFixed(1)}
                yFormatter={(value) => String(Math.round(value))}
              />
            ) : (
              <Text fontSize={12} color="$gray10">
                暂无月度目标 / 完成数据
              </Text>
            )}
          </YStack>

          <XStack gap={compact ? 18 : 28} flexWrap="wrap" items="center" justify="center" shrink={0}>
            <RingProgress value={percent} size={compact ? 128 : 150} color={ringColor}>
              <Text fontSize={compact ? 18 : 20} fontWeight="700" color={ringColor as never}>
                {percentage(station.progress)}
              </Text>
              <Text fontSize={12} color="$gray10">
                当前达成率
              </Text>
            </RingProgress>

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
                color={
                  hasValue(station.samePeriodLastYear)
                    ? (trendColor(station.samePeriodLastYear) as string)
                    : undefined
                }
                label="年累计同比"
                value={
                  hasValue(station.samePeriodLastYear)
                    ? `${trendUp ? '↑' : '↓'} ${trendValue.toFixed(2)}%`
                    : '-'
                }
              />
            </YStack>
          </XStack>
        </XStack>

        {/* 底部：情况说明 + 工单统计（参考页 `.station-card__exception`） */}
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
                <XStack
                  key={`${item.exceptionFactorDesc || '异常'}-${index}`}
                  gap={4}
                  items="flex-start"
                >
                  <Text fontSize={14} fontWeight="600" color="$gray11" shrink={0}>
                    {item.exceptionFactorDesc || '异常'}：
                  </Text>
                  {/* 参考页给超长说明加了 Tooltip，这里保持一致 */}
                  <Tooltip label={item.remark || '待处理'}>
                    <Text fontSize={14} color="$gray11" flex={1} numberOfLines={2}>
                      {item.remark || '待处理'}
                    </Text>
                  </Tooltip>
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
  const media = useMedia()
  const compact = Boolean(media['max-md'])
  const stations = Array.isArray(province.items) ? province.items : []

  return (
    <CardBox overflow="hidden">
      <XStack
        width="100%"
        px={compact ? 16 : 20}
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
        <XStack items="center" gap={12} flex={1} minW={compact ? 0 : 220}>
          <Text fontSize={20}>🏛️</Text>
          <Text fontSize={18} fontWeight="700" color="$color" numberOfLines={1}>
            {province.province || '未知省份'}
          </Text>
          <Tag size="sm">{`${countText(province.siteCount)} 个电站`}</Tag>
        </XStack>

        <XStack
          gap={compact ? 12 : 24}
          flexWrap="wrap"
          items="center"
          width={compact ? '100%' : undefined}
          minW={0}
          justify={compact ? 'flex-start' : 'flex-end'}
        >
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

/** 情况说明弹窗里的一行：异常类型 + 该类型的说明 */
type ExceptionRow = { code: string; desc: string; remark: string }

/**
 * 「情况说明」弹窗 —— 对照 aofeine-yz `station-dashboard/index.vue` 的同名弹窗：
 * 表头「问题类型 / 说明 + 一键清除」+ 每个异常类型一行多行输入框，
 * 底部「取消 / 确定」，保存时只提交有内容的行。
 */
function ExceptionModal({
  error,
  loading,
  onChangeRemark,
  onClear,
  onClose,
  onSave,
  open,
  rows,
  saving,
}: {
  error: null | string
  loading: boolean
  onChangeRemark: (code: string, text: string) => void
  onClear: () => void
  onClose: () => void
  onSave: () => void
  open: boolean
  rows: ExceptionRow[]
  saving: boolean
}) {
  const media = useMedia()
  const compact = Boolean(media['max-md'])
  const typeWidth = compact ? 96 : 150

  return (
    <AppModal
      open={open}
      onClose={onClose}
      title="情况说明"
      width={820}
      footer={
        <XStack gap={8} justify="flex-end">
          <AppButton variant="default" disabled={saving} onPress={onClose}>
            取消
          </AppButton>
          <AppButton variant="primary" loading={saving} onPress={onSave}>
            确定
          </AppButton>
        </XStack>
      }
    >
      {loading ? (
        <YStack items="center" justify="center" py={32}>
          <Spinner size="large" color="$color" />
        </YStack>
      ) : (
        <YStack
          width="100%"
          borderWidth={1}
          borderColor="$borderColor"
          rounded={6}
          overflow="hidden"
        >
          {/* 表头：问题类型 / 说明 + 一键清除（同站看板的「情况说明」弹窗） */}
          <XStack width="100%" bg="$blue2" items="stretch">
            <YStack width={typeWidth} px={12} py={10} items="center" justify="center">
              <Text fontSize={14} lineHeight={20} fontWeight="600" color="$color">
                问题类型
              </Text>
            </YStack>
            <XStack
              flex={1}
              minW={0}
              px={16}
              py={10}
              gap={4}
              items="center"
              borderLeftWidth={1}
              borderColor="$borderColor"
            >
              <Text fontSize={14} lineHeight={20} fontWeight="500" color="$color">
                说明
              </Text>
              <AppButton variant="link" size="xs" onPress={onClear}>
                一键清除
              </AppButton>
            </XStack>
          </XStack>

          {rows.map((row) => (
            <XStack
              key={row.code}
              width="100%"
              borderTopWidth={1}
              borderColor="$borderColor"
              items="stretch"
            >
              <YStack width={typeWidth} px={12} py={12} items="center" justify="center">
                <Text fontSize={14} lineHeight={20} color="$color" numberOfLines={2}>
                  {row.desc}
                </Text>
              </YStack>
              <YStack
                flex={1}
                minW={0}
                px={16}
                py={12}
                borderLeftWidth={1}
                borderColor="$borderColor"
              >
                <AppTextArea
                  value={row.remark}
                  onChangeText={(text) => onChangeRemark(row.code, text)}
                  placeholder="请输入"
                  numberOfLines={3}
                  minH={70}
                />
              </YStack>
            </XStack>
          ))}
        </YStack>
      )}

      {error ? (
        <Text fontSize={12} color="$red10">
          {error}
        </Text>
      ) : null}
    </AppModal>
  )
}

export default function ObjectivesPanelPage() {
  const params = useLocalSearchParams<{
    chargeperson?: string | string[]
    fullName?: string | string[]
  }>()
  /** 深链参数（国内首页「运维经理看板」卡片 → 本页）；空字符串表示没指定 */
  const routePerson = routePersonName(params.chargeperson ?? params.fullName)

  const [persons, setPersons] = useState<ObjectivePanelPerson[]>([])
  const [personError, setPersonError] = useState<null | string>(null)
  const [filters, setFilters] = useState<Filters>(() => ({
    chargeperson: routePerson,
    siteName: '',
    year: CURRENT_YEAR,
  }))
  const [applied, setApplied] = useState<null | Filters>(null)
  const [overview, setOverview] = useState<null | ObjectivePanelOverview>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [editing, setEditing] = useState<null | ObjectivePanelStation>(null)
  const [exceptionRows, setExceptionRows] = useState<ExceptionRow[]>([])
  const [exceptionLoading, setExceptionLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<null | string>(null)

  const media = useMedia()
  const compact = Boolean(media['max-md'])
  const cardPad = compact ? 16 : 24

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

  // 首次进入：先取运维经理列表；深链带了经理姓名就用它，否则默认第一位（与参考页一致）
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await getObjectivePanelPersons()
        if (cancelled) return
        setPersons(list)
        const initial = routePerson || list[0]?.fullName || ''
        const next: Filters = { chargeperson: initial, siteName: '', year: CURRENT_YEAR }
        setFilters(next)
        setApplied(next)
        if (!initial) setLoading(false)
      } catch (err) {
        if (cancelled) return
        setPersonError(errorMessage(err))
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // routePerson 只在首次挂载时读取；后续参数变化由下方 effect 处理
  }, [])

  // 同一页面内从其他经理卡跳转（仅查询参数变化）：只切经理，保留其余筛选条件
  const lastRoutePerson = useRef(routePerson)
  useEffect(() => {
    if (routePerson === lastRoutePerson.current) return
    lastRoutePerson.current = routePerson
    if (!routePerson) return
    setFilters((prev) =>
      prev.chargeperson === routePerson ? prev : { ...prev, chargeperson: routePerson }
    )
  }, [routePerson])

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

  const personOptions = useMemo(() => {
    const names = persons.map((person) => person.fullName).filter(Boolean)
    // 深链带进来的经理可能不在 `filtered` 列表里，但仍要能在下拉框里显示
    if (filters.chargeperson && !names.includes(filters.chargeperson)) {
      names.unshift(filters.chargeperson)
    }
    return names.map((name) => ({ label: name, value: name }))
  }, [filters.chargeperson, persons])

  const provinces = useMemo(
    () => (Array.isArray(overview?.items) ? overview.items : []),
    [overview]
  )

  /** 打开情况说明弹窗：先取异常类型字典，再取该电站已保存的说明 */
  const openEdit = useCallback((station: ObjectivePanelStation) => {
    setEditing(station)
    setSaveError(null)
    setExceptionRows([])
    setExceptionLoading(true)
    void (async () => {
      try {
        const siteUuid = station.siteUuid ? String(station.siteUuid) : ''
        const [types, factors] = await Promise.all([
          getAbnormalTypes(),
          siteUuid ? getSiteExceptionFactors(siteUuid) : Promise.resolve([]),
        ])
        const saved = new Map(
          factors.map((item) => [String(item.exceptionFactor ?? ''), String(item.remark ?? '')])
        )
        setExceptionRows(
          types.map((type) => ({
            code: type.code,
            desc: type.desc,
            remark: saved.get(type.code) ?? '',
          }))
        )
      } catch (err) {
        setSaveError(errorMessage(err))
      } finally {
        setExceptionLoading(false)
      }
    })()
  }, [])

  const closeEdit = () => {
    if (!saving) setEditing(null)
  }

  const handleRemarkChange = useCallback((code: string, text: string) => {
    setExceptionRows((prev) =>
      prev.map((row) => (row.code === code ? { ...row, remark: text } : row))
    )
  }, [])

  /** 一键清除：只清空输入框，保存后即为空说明（与参考页一致） */
  const handleClearRemarks = useCallback(() => {
    setExceptionRows((prev) => prev.map((row) => ({ ...row, remark: '' })))
  }, [])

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
    const siteUuid = editing.siteUuid ? String(editing.siteUuid) : ''
    if (!siteUuid) {
      setSaveError('缺少电站标识，无法保存情况说明')
      return
    }
    // 与原站一致：只提交有内容的行
    const items = exceptionRows
      .map((row) => ({
        exceptionFactor: row.code,
        exceptionFactorDesc: row.desc,
        remark: row.remark.trim(),
        siteUuid,
      }))
      .filter((item) => item.remark)
    setSaving(true)
    setSaveError(null)
    try {
      await saveSiteExceptionFactors({ items, siteUuid })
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
          <XStack
            width="100%"
            justify="space-between"
            items="center"
            gap={compact ? 16 : 32}
            flexWrap="wrap"
          >
            {/* 左：头像 + 姓名 + 负责范围（参考页 `.objective-panel__personal`） */}
            <XStack items="center" gap={compact ? 14 : 20} minW={240} flex={1}>
              <KitAvatar
                name={overview.chargeperson}
                src={overview.avatar}
                size={compact ? 64 : 84}
              />
              <YStack gap={6} minW={0}>
                <Text fontSize={compact ? 20 : 24} fontWeight="700" color="$color" numberOfLines={1}>
                  {overview.chargeperson || '未命名负责人'}
                </Text>
                <XStack gap={4} items="baseline" flexWrap="wrap">
                  <Text fontSize={14} color="$gray10">
                    负责
                  </Text>
                  <Text fontSize={16} fontWeight="500" color="$color">
                    {countText(overview.siteCount)}
                  </Text>
                  <Text fontSize={14} color="$gray10">
                    个电站，覆盖
                  </Text>
                  <Text fontSize={16} fontWeight="500" color="$color">
                    {String(provinces.length)}
                  </Text>
                  <Text fontSize={14} color="$gray10">
                    个省份
                  </Text>
                </XStack>
              </YStack>
            </XStack>

            {/* 右：四项汇总指标（参考页 `.objective-panel__overview-content`） */}
            <XStack
              gap={compact ? 16 : 48}
              flexWrap="wrap"
              items="center"
              justify={compact ? 'flex-start' : 'flex-end'}
              width={compact ? '100%' : undefined}
              minW={0}
            >
              <OverviewStat
                label="装机容量"
                unit="MWp"
                value={numberText(numeric(overview.installcapacity) / 1000)}
              />
              <OverviewStat
                label="全年发电目标"
                unit="MWh"
                value={numberText(numeric(overview.energyKwhTarget) / 1000)}
              />
              <OverviewStat
                label="全年满发小时目标"
                unit="h"
                value={numberText(numeric(overview.serviceHoursTarget))}
              />
              <OverviewStat
                color={rateColor(overview.progress) as string}
                label="当前达成率"
                unit="%"
                value={rateText(overview.progress)}
              />
            </XStack>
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
          <CardBox p={28} flatOnPhone>
            <EmptyState text="暂无数据" />
          </CardBox>
        )
      ) : null}

      {!loading && !overview && !error ? (
        <CardBox p={28} flatOnPhone>
          <EmptyState text="暂无数据" />
        </CardBox>
      ) : null}

      <ExceptionModal
        error={saveError}
        loading={exceptionLoading}
        onChangeRemark={handleRemarkChange}
        onClear={handleClearRemarks}
        onClose={closeEdit}
        onSave={() => void handleSave()}
        open={editing !== null}
        rows={exceptionRows}
        saving={saving}
      />
    </PageShell>
  )
}
