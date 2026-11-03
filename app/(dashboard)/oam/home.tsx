import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Share, useWindowDimensions } from 'react-native'
import { useRouter } from 'expo-router'
import { Button as TButton, Image, Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { CardsSkeleton } from '@/components/kit/Skeleton'
import { FunnelChart, type FunnelItem } from '@/components/FunnelChart'
import { UiGlyph } from '@/components/icons'
import { assetUri } from '@/components/kit/assetUri'
import { KitAvatar } from '@/components/kit/Avatar'
import { ChartCard } from '@/components/kit/ChartCard'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { KitProgress } from '@/components/kit/Progress'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Tag } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { usePageRefresh } from '@/context/PageRefreshContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { brandPresets, error, gray, success, warning } from '@/theme/colors'
import { TOUCH_MIN } from '@/theme/layout'
import {
  getHomeManagerProgress,
  getHomeProvinceProgress,
  getHomeSiteProgress,
  getHomeStatistics,
  type HomeAccuracy,
  type HomeManagerRow,
  type HomeProvinceRow,
  type HomeSiteRow,
  type HomeStatisticsRow,
} from '@/lib/api/platform-homepage'

/**
 * 国内首页 —— 对照 aofeine-yz `oam/powerstation/platform-homepage/index.vue`：
 *
 * ```
 * PageShell(国内首页)
 * ├─ 指标卡行           电站数量 · 装机容量 · 全年目标电量 · 当年发电量 · 当月目标电量 · 当月发电量
 * │                     （MetricCard，发电量卡内带「达成率：进度条 + 百分比」）
 * ├─ ChartCard 全国省市发电看板
 * │   ├─ extra          满发小时数/发电量 · 月份 · 年/月 · 导出
 * │   ├─ 省市卡栅格      3 列 × 9 张/页，左右箭头 + 圆点（>1 页时 5s 自动翻页）
 * │   └─ 下钻            全国 / 省份 + 期间、返回全国、电站明细 DataTable
 * └─ ChartCard 运维经理看板
 *     ├─ extra          月份 · 年/月（与左看板共用同一份状态）
 *     └─ 经理卡          头像 + 电站数量/装机容量标签 + 目标/达成三行 + 达成率 + FunnelChart
 *                       （点击整卡 → 运维目标看板，参数为该经理姓名）
 * ```
 *
 * 数据逻辑沿用原实现：`getHomeStatistics` / `getHomeProvinceProgress` /
 * `getHomeManagerProgress` / `getHomeSiteProgress`，进入页面即查、每 30 分钟刷新，
 * 省份下钻按 `accuracy` + `month` + `province` 请求。参考页没有任何
 * 弹窗/表单/Meta 区块，因此本页也不新增。
 */

/** 与原站一致：进入页面即查询，之后每 30 分钟刷新一次 */
const REFRESH_INTERVAL = 30 * 60 * 1000
/** 参考页 Carousel 每页 9 张省份卡（3 × 3） */
const BOARD_PAGE_SIZE = 9
/** 参考页 `autoplay-speed="5000"` */
const BOARD_AUTOPLAY = 5000
/** 宽屏：两块看板左右并排（参考页左 58% / 右 flex 1） */
const PANEL_BREAKPOINT = 1300
/** 省份卡栅格换列阈值（按容器实测宽度，不用窗口宽度） */
const BOARD_COLUMN_BREAKPOINTS = { two: 380, three: 580 } as const
/** 指标卡 / 省份卡栅格间距（参考页 16 / 14） */
const METRIC_GAP = 16
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

type Accuracy = HomeAccuracy
type MetricMode = 'energyKwh' | 'serviceHours'
type Notice = { text: string; tone: 'success' | 'warning' }

const IMAGES = {
  capacity: require('@/assets/images/platform-homepage/install.png'),
  month: require('@/assets/images/platform-homepage/month.png'),
  monthGoal: require('@/assets/images/platform-homepage/month-goal.png'),
  stations: require('@/assets/images/platform-homepage/stations.png'),
  year: require('@/assets/images/platform-homepage/year.png'),
  yearGoal: require('@/assets/images/platform-homepage/year-goal.png'),
}

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function toUnit(raw: unknown, start = 0, units = ['kWh', 'MWh', 'GWh', 'TWh']) {
  let value = Number(raw) || 0
  let index = start
  while (value >= 10_000 && index < units.length - 1) {
    value /= 1000
    index += 1
  }
  return { unit: units[index], value: value.toFixed(2) }
}

function capacityText(raw: unknown) {
  const item = toUnit(raw, 0, ['kWp', 'MWp', 'GWp', 'TWp'])
  return `${item.value} ${item.unit}`
}

function energyText(raw: unknown) {
  const item = toUnit(raw)
  return `${item.value} ${item.unit}`
}

/**
 * 达成率（0~1）→ 百分比数字，保留两位小数。
 *
 * 业务上达成率可以超过 100%（如 1.0722 → 107.22%），文案必须按真实值展示；
 * 进度条宽度由 `KitProgress` 内部截到 100，避免条形图超出轨道。
 */
function progressPercent(raw: unknown) {
  return Math.max(0, Math.round(Number(raw || 0) * 10_000) / 100)
}

/** 满发小时数 / 发电量两种口径：文案与参考页 `modeLabel()` 一致 */
function modeLabel(mode: MetricMode) {
  return mode === 'serviceHours' ? '满发' : '电量'
}

function modeUnit(mode: MetricMode) {
  return mode === 'serviceHours' ? 'h' : 'MWh'
}

function provinceTarget(row: HomeProvinceRow | HomeSiteRow, mode: MetricMode) {
  return mode === 'serviceHours'
    ? Number(row.energyKwhAsOfTodayServiceHours || 0).toFixed(2)
    : (Number(row.energyKwhAsOfToday || 0) / 1000).toFixed(2)
}

function provinceCurrent(row: HomeProvinceRow | HomeSiteRow, mode: MetricMode) {
  return mode === 'serviceHours'
    ? Number(row.energyKwhCurrentAsOfTodayServiceHours || 0).toFixed(2)
    : (Number(row.energyKwhCurrentAsOfToday || 0) / 1000).toFixed(2)
}

/**
 * 漏斗五级配色：参考页是固定的「优→差」绿→红色阶（青绿 → 蓝绿 → 琥珀 → 橙 → 红），
 * 这里换成本项目的主题色阶（success → teal → warning → error），色相保持一致。
 */
const FUNNEL_COLORS = {
  可: warning[600],
  优: success[500],
  差: error[500],
  良: brandPresets.teal,
  中: warning[500],
} as const

/** 参考页 `funnelItems()`：优/良/中/可/差 五级漏斗，占比按 normalTotal 归一 */
function funnelItems(manager: HomeManagerRow): FunnelItem[] {
  const total = Number(manager.normalTotal || 1)
  const item = (name: string, value: unknown, color: string): FunnelItem => ({
    color,
    name,
    proportion: Math.round((Number(value || 0) / total) * 1000) / 10,
    value: Number(value || 0),
  })
  return [
    item('优', manager.niceTotal, FUNNEL_COLORS.优),
    item('良', manager.goodTotal, FUNNEL_COLORS.良),
    item('中', manager.generalTotal, FUNNEL_COLORS.中),
    item('可', manager.differenceTotal, FUNNEL_COLORS.可),
    item('差', manager.noPowerGenerationTotal, FUNNEL_COLORS.差),
  ]
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    const message = error.message.trim()
    if (message && !/notlogin|not login|401/i.test(message)) return message
  }
  return '登录状态已失效，请重新登录后查看国内首页'
}

/**
 * 参考页的 6 张插画。`expo-image` 只能用 `style` 定尺寸（页面禁止内联 style），
 * 这里走 Tamagui `Image` 的 `width` / `height` / `objectFit` props；
 * 外层固定尺寸容器保证加载失败时卡片排版不塌。
 */
function Artwork({ label, size, source }: { label: string; size: number; source: number }) {
  const uri = assetUri(source)
  return (
    <YStack width={size} height={size} items="center" justify="center" shrink={0}>
      {uri ? (
        <Image alt={label} src={uri} width={size} height={size} objectFit="contain" />
      ) : null}
    </YStack>
  )
}

/** Ant Design `Segmented` 等价物：Tamagui `Button` 拼装的浅灰轨道 + 白色选中块 */
function Segmented<T extends string>({
  options,
  value,
  onChange,
  block = false,
}: {
  options: ReadonlyArray<{ label: string; value: T }>
  value: T
  onChange: (value: T) => void
  /** 手机端撑满整行，两个选项等分 */
  block?: boolean
}) {
  return (
    <XStack
      rounded={7}
      bg="$gray3"
      p={2}
      gap={2}
      items="center"
      shrink={block ? 1 : 0}
      width={block ? '100%' : undefined}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <TButton
            key={option.value}
            unstyled
            flex={block ? 1 : undefined}
            px={9}
            minH={block ? 34 : undefined}
            py={block ? 6 : 3}
            rounded={6}
            cursor="pointer"
            bg={active ? '$backgroundStrong' : 'transparent'}
            hoverStyle={{ bg: active ? '$backgroundStrong' : '$backgroundHover' }}
            pressStyle={{ opacity: 0.75 }}
            onPress={() => onChange(option.value)}
            aria-label={option.label}
          >
            <Text
              fontSize={block ? 14 : 12}
              lineHeight={block ? 20 : 16}
              fontWeight={active ? '600' : '400'}
              color={active ? '$color' : '$gray10'}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </TButton>
        )
      })}
    </XStack>
  )
}

type ProductionMetric = {
  image: number
  /** 百分比数字（可超过 100）；`null` 表示该指标没有达成率 */
  progress: number | null
  title: string
  unit: string
  value: string
}

/**
 * 顶部「电站数量 / 装机容量」卡片（参考页 `.metric-card`）：左文案右插画。
 *
 * 用 `flexGrow + flexBasis` 而不是实测宽度，避免固定像素宽度在小数取整后
 * 把最后一列挤到下一行；`minW` 保证窄屏时整行换行而不是压扁内容。
 */
function FeatureMetric({
  source,
  suffix,
  title,
  value,
}: {
  source: number
  suffix?: string
  title: string
  value: string
}) {
  return (
    <CardBox
      grow={1}
      flexBasis={210}
      minW={210}
      p={16}
      flexDirection="row"
      items="center"
      justify="space-between"
      gap={12}
    >
      <YStack gap={4} flex={1} minW={0}>
        <Text fontSize={14} lineHeight={20} color="$gray10" numberOfLines={1}>
          {title}
        </Text>
        <XStack items="baseline" gap={4} minW={0}>
          <Text
            fontSize={24}
            lineHeight={30}
            fontWeight="600"
            color="$color"
            numberOfLines={1}
            shrink={1}
            minW={0}
          >
            {value}
          </Text>
          {suffix ? (
            <Text fontSize={13} lineHeight={18} color="$gray10" shrink={0}>
              {suffix}
            </Text>
          ) : null}
        </XStack>
      </YStack>

      <Artwork label={title} size={52} source={source} />
    </CardBox>
  )
}

/**
 * 手机端：一块看板的入口卡。
 *
 * 手机上不再把整块看板（筛选 + 十几张卡）塞进首页，而是收敛成一张入口卡，
 * 点进 `/oam/boards` 次级页再看筛选与列表；PC / 平板保持原来的并排看板。
 */
function BoardEntryCard({
  onPress,
  subtitle,
  title,
}: {
  onPress: () => void
  subtitle: string
  title: string
}) {
  return (
    <CardBox
      p={16}
      flexDirection="row"
      items="center"
      justify="space-between"
      gap={12}
      cursor="pointer"
      onPress={onPress}
      pressStyle={{ opacity: 0.85 }}
      hoverStyle={{ borderColor: '$borderColorHover' }}
    >
      <YStack flex={1} minW={0} gap={4}>
        <Text fontSize={16} fontWeight="600" color="$color" numberOfLines={1}>
          {title}
        </Text>
        <Text fontSize={13} color="$gray10" numberOfLines={1}>
          {subtitle}
        </Text>
      </YStack>

      <XStack items="center" gap={4} shrink={0} minH={TOUCH_MIN}>
        <Text fontSize={13} fontWeight="500" color="$blue10">
          查看
        </Text>
        <UiGlyph name="chevron-right" color={gray[600]} size={16} />
      </XStack>
    </CardBox>
  )
}

/**
 * 发电量指标（参考页 `.stat-item`）：图标 + 标题 / 数值 /「达成率：进度条 + 百分比」。
 * 达成率超过 100% 时文案照实显示，进度条由 `KitProgress` 截满。
 *
 * 手机（`compact`）：2 列卡片里每格只有约 110px 内容宽度，
 * 「达成率：」+ 进度条 + 百分比 会被挤到溢出（百分比被裁掉）。所以手机上改成
 * 标题一行、数值一行、进度条 + 「达成 xx%」一行，任何宽度都不会溢出。
 */
function ProductionStat({
  metric,
  compact = false,
}: {
  metric: ProductionMetric
  compact?: boolean
}) {
  if (compact) {
    return (
      <YStack
        grow={1}
        flexBasis={150}
        minW={150}
        flexDirection="row"
        items="flex-start"
        gap={8}
      >
        <YStack
          width={32}
          height={32}
          rounded={9}
          bg="$gray2"
          items="center"
          justify="center"
          shrink={0}
        >
          <Artwork label={metric.title} size={20} source={metric.image} />
        </YStack>

        <YStack flex={1} minW={0} gap={3}>
          <Text fontSize={12} lineHeight={16} color="$gray10" numberOfLines={1}>
            {metric.title}
          </Text>

          <XStack items="baseline" gap={3} minW={0} width="100%">
            <Text
              fontSize={18}
              lineHeight={23}
              fontWeight="600"
              color="$color"
              numberOfLines={1}
              shrink={1}
              minW={0}
            >
              {metric.value}
            </Text>
            <Text fontSize={11} lineHeight={15} color="$gray10" shrink={0}>
              {metric.unit}
            </Text>
          </XStack>

          {metric.progress === null ? null : (
            <XStack items="center" gap={6} width="100%" mt={1}>
              <YStack flex={1} minW={12}>
                <KitProgress value={metric.progress} size={4} />
              </YStack>
              <Text fontSize={11} lineHeight={15} color="$gray10" shrink={0}>
                {`达成 ${metric.progress}%`}
              </Text>
            </XStack>
          )}
        </YStack>
      </YStack>
    )
  }

  return (
    <YStack
      grow={1}
      flexBasis={150}
      minW={150}
      flexDirection="row"
      items="center"
      gap={8}
    >
      <YStack
        width={36}
        height={36}
        rounded={10}
        bg="$gray2"
        items="center"
        justify="center"
        shrink={0}
      >
        <Artwork label={metric.title} size={22} source={metric.image} />
      </YStack>

      <YStack flex={1} minW={0} gap={1}>
        <Text fontSize={12} lineHeight={16} color="$gray10" numberOfLines={1}>
          {metric.title}
        </Text>
        <XStack items="baseline" gap={3} minW={0}>
          <Text
            fontSize={18}
            lineHeight={24}
            fontWeight="600"
            color="$color"
            numberOfLines={1}
            shrink={1}
            minW={0}
          >
            {metric.value}
          </Text>
          <Text fontSize={11} lineHeight={16} color="$gray10" shrink={0}>
            {metric.unit}
          </Text>
        </XStack>

        {metric.progress === null ? null : (
          <XStack items="center" gap={5} width="100%" mt={1}>
            <Text fontSize={11} lineHeight={16} color="$gray10" shrink={0}>
              达成率：
            </Text>
            <YStack flex={1} minW={24}>
              <KitProgress value={metric.progress} size={5} />
            </YStack>
            <Text fontSize={11} lineHeight={16} color="$gray10" shrink={0}>
              {`${metric.progress}%`}
            </Text>
          </XStack>
        )}
      </YStack>
    </YStack>
  )
}

/** 参考页 `.province-row` / `.manager-row`：左标签右数值（数值带小三号单位） */
function InfoRow({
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
    <XStack justify="space-between" items="baseline" gap={8}>
      <Text fontSize={13} lineHeight={20} color="$gray10" shrink={0}>
        {label}
      </Text>
      <XStack items="baseline" gap={2} shrink={1} minW={0}>
        <Text
          fontSize={13}
          lineHeight={20}
          fontWeight="500"
          color={(color ?? '$color') as never}
          numberOfLines={1}
        >
          {value}
        </Text>
        {unit ? (
          <Text fontSize={11} lineHeight={16} color="$gray10">
            {unit}
          </Text>
        ) : null}
      </XStack>
    </XStack>
  )
}

function BoardArrow({
  direction,
  label,
  onPress,
}: {
  direction: 'left' | 'right'
  label: string
  onPress: () => void
}) {
  return (
    <TButton
      unstyled
      width={26}
      height={26}
      rounded={999}
      items="center"
      justify="center"
      cursor="pointer"
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      hoverStyle={{ bg: '$backgroundHover' }}
      pressStyle={{ opacity: 0.7 }}
      onPress={onPress}
      aria-label={label}
      shrink={0}
    >
      <Text fontSize={14} lineHeight={16} color="$gray11">
        {direction === 'left' ? '‹' : '›'}
      </Text>
    </TButton>
  )
}

function BoardDots({
  count,
  index,
  onSelect,
}: {
  count: number
  index: number
  onSelect: (page: number) => void
}) {
  const { brandColor } = useTemplateConfig()
  return (
    <XStack gap={6} items="center" justify="center" width="100%">
      {Array.from({ length: count }, (_, page) => (
        <TButton
          key={page}
          unstyled
          width={8}
          height={8}
          rounded={999}
          cursor="pointer"
          bg={(page === index ? brandColor : '$gray6') as never}
          onPress={() => onSelect(page)}
          aria-label={`第 ${page + 1} 页`}
        />
      ))}
    </XStack>
  )
}

/** 全国省市看板的一张省份卡（参考页 `.province-card`） */
function ProvinceCard({
  accuracy,
  mode,
  onPress,
  row,
  width,
}: {
  accuracy: Accuracy
  mode: MetricMode
  onPress: () => void
  row: HomeProvinceRow
  width: number | '100%'
}) {
  const { brandColor } = useTemplateConfig()
  const reached = Number(row.progressAsOfToday) >= 1
  const percent = progressPercent(row.progressAsOfToday)
  const label = modeLabel(mode)
  const unit = modeUnit(mode)

  return (
    <CardBox
      width={width}
      p={12}
      gap={4}
      borderLeftWidth={4}
      borderLeftColor={brandColor as never}
      cursor="pointer"
      onPress={onPress}
      hoverStyle={{ borderColor: brandColor as never }}
      pressStyle={{ opacity: 0.9 }}
    >
      <XStack justify="space-between" items="center" gap={6}>
        <Text
          fontSize={17}
          lineHeight={24}
          fontWeight="600"
          color="$color"
          numberOfLines={1}
          flex={1}
        >
          {row.province || '-'}
        </Text>
        <Tag size="sm" variant="processing">{`${row.stationNum ?? 0}个`}</Tag>
      </XStack>

      <InfoRow label="装机容量：" value={capacityText(row.installcapacity)} />
      <InfoRow
        label={`${accuracy === 'YEAR' ? '全年' : '当月'}目标${label}：`}
        unit={unit}
        value={provinceTarget(row, mode)}
      />
      <InfoRow label={`当前达成${label}：`} unit={unit} value={provinceCurrent(row, mode)} />
      <InfoRow
        color={reached ? '$green10' : '$red10'}
        label="当前达成率："
        value={`${percent}%`}
      />

      <YStack mt={2}>
        <KitProgress value={percent} size={6} color={reached ? '#14A0E1' : '#FE4F4F'} />
      </YStack>
    </CardBox>
  )
}

/**
 * 运维经理看板的一张经理卡（参考页 `.manager-card` + 右侧漏斗）。
 *
 * 参考页的卡片本身不可点击；本项目在卡片上补了「查看该经理的运维目标看板」
 * 入口（右上角箭头 + hover 抬升 + press 反馈），跳转地址沿用参考页
 * `/Statistical/operationAndMaintenanceTargetPanel/:defaultFullName` 的语义：
 * 经理姓名作为参数带到看板页，由看板页预选该经理。
 */
function ManagerCard({
  accuracy,
  manager,
  onOpen,
  stacked,
}: {
  accuracy: Accuracy
  manager: HomeManagerRow
  /** 打开该经理的运维目标看板 */
  onOpen: () => void
  /** 窄屏：漏斗换行到信息下方 */
  stacked: boolean
}) {
  const { brandColor } = useTemplateConfig()
  const reached = Number(manager.progressAsOfToday) >= 1
  const percent = progressPercent(manager.progressAsOfToday)
  const managerName = (manager.fullName ?? '').trim()

  return (
    <CardBox
      p={12}
      gap={8}
      borderColor={brandColor as never}
      flexDirection={stacked ? 'column' : 'row'}
      items={stacked ? 'stretch' : 'center'}
      flexWrap="wrap"
      cursor={managerName ? 'pointer' : 'default'}
      onPress={managerName ? onOpen : undefined}
      hoverStyle={
        managerName ? ({ borderColor: brandColor, shadowOpacity: 0.16 } as never) : undefined
      }
      pressStyle={managerName ? { opacity: 0.88 } : undefined}
      aria-label={managerName ? `查看 ${managerName} 的运维目标看板` : undefined}
    >
      {/*
        `stacked` 时是纵向布局：此时不能给信息块 `flex={1}`，否则在自动高度的
        列容器里会被压成 0 高度（RN-Web 的 flex-basis: 0），漏斗会盖住文字。
      */}
      <YStack flex={stacked ? undefined : 1} minW={stacked ? 0 : 220} gap={2}>
        <XStack items="center" gap={10} mb={2}>
          <KitAvatar name={manager.fullName} size={56} />
          <YStack gap={3} flex={1} minW={0}>
            <Text fontSize={17} lineHeight={24} fontWeight="600" color="$color" numberOfLines={1}>
              {manager.fullName || '-'}
            </Text>
            <XStack gap={6} flexWrap="wrap">
              <Tag size="sm" variant="processing">{`电站数量：${manager.stationNum ?? 0}个`}</Tag>
              <Tag size="sm" variant="success">
                {`装机容量：${(Number(manager.installcapacity || 0) / 1000).toFixed(2)} MWp`}
              </Tag>
            </XStack>
          </YStack>

          {/* 跳转运维目标看板的入口提示 */}
          <YStack
            width={24}
            height={24}
            rounded={999}
            bg="$gray3"
            items="center"
            justify="center"
            shrink={0}
          >
            <UiGlyph name="chevron-right" color={brandColor} size={14} />
          </YStack>
        </XStack>

        <InfoRow
          label={`${accuracy === 'YEAR' ? '全年' : '当月'}目标电量：`}
          value={energyText(manager.energyKwh)}
        />
        <InfoRow label="当前目标电量：" value={energyText(manager.energyKwhAsOfToday)} />
        <InfoRow label="当前达成：" value={energyText(manager.energyKwhCurrentAsOfToday)} />

        <XStack items="center" gap={6} mt={2}>
          <Text fontSize={12} lineHeight={18} color="$gray10" shrink={0}>
            当前达成率：
          </Text>
          <YStack flex={1} minW={40}>
            <KitProgress value={percent} size={6} color={reached ? '#0BBCAA' : '#FE4F4F'} />
          </YStack>
          <Text
            fontSize={18}
            fontWeight="700"
            color={(reached ? '$green10' : '$red10') as never}
            shrink={0}
          >
            {percent}%
          </Text>
        </XStack>
      </YStack>

      <YStack width={220} height={160} shrink={0} items="center" justify="center">
        <FunnelChart items={funnelItems(manager)} />
      </YStack>
    </CardBox>
  )
}

/** 页面形态：完整首页（PC/平板），或手机上的单个看板次级页 */
export type OamHomeView = 'full' | 'province' | 'manager'

export default function OamHomePage() {
  return <OamHomeScreen view="full" />
}

export function OamHomeScreen({ view = 'full' }: { view?: OamHomeView }) {
  const { width } = useWindowDimensions()
  const { isPhone } = useBreakpoints()
  const router = useRouter()
  const wide = width >= PANEL_BREAKPOINT
  /** 次级页：只渲染一个看板，隐藏指标卡与另一块看板 */
  const pageView = view !== 'full'
  const showProvinceBoard = view !== 'manager'
  const showManagerBoard = view !== 'province'
  const [accuracy, setAccuracy] = useState<Accuracy>('MONTH')
  const [metricMode, setMetricMode] = useState<MetricMode>('serviceHours')
  const [month, setMonth] = useState(currentMonth)
  const [selectedProvince, setSelectedProvince] = useState<null | string>(null)
  const [page, setPage] = useState(0)
  const [boardWidth, setBoardWidth] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)

  const [statistics, setStatistics] = useState<HomeStatisticsRow | null>(null)
  const [provinceRows, setProvinceRows] = useState<HomeProvinceRow[]>([])
  const [managerRows, setManagerRows] = useState<HomeManagerRow[]>([])
  const [siteRows, setSiteRows] = useState<HomeSiteRow[]>([])
  const [boardsLoading, setBoardsLoading] = useState(true)
  const [sitesLoading, setSitesLoading] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const statsRequest = useRef(0)
  const boardsRequest = useRef(0)
  const sitesRequest = useRef(0)

  /** 分数据源记录失败原因：某一块失败时其他块仍可正常展示 */
  const reportError = useCallback((key: string, err: unknown) => {
    setErrors((prev) => ({ ...prev, [key]: errorMessage(err) }))
  }, [])

  const clearError = useCallback((key: string) => {
    setErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  const error = Object.values(errors)[0] ?? null

  /** 顶部指标（当年 / 当月发电量等）走实时接口，和原站同一数据源 */
  const loadStatistics = useCallback(async () => {
    // 次级页不渲染指标卡，不必再拉一次统计接口
    if (pageView) return
    const request = statsRequest.current + 1
    statsRequest.current = request
    try {
      const data = await getHomeStatistics()
      if (statsRequest.current !== request) return
      setStatistics(data)
      clearError('statistics')
    } catch (err) {
      if (statsRequest.current !== request) return
      setStatistics(null)
      reportError('statistics', err)
    }
  }, [clearError, pageView, reportError])

  /** 全国省市看板 + 运维经理看板 */
  const loadBoards = useCallback(async () => {
    const request = boardsRequest.current + 1
    boardsRequest.current = request
    setBoardsLoading(true)
    try {
      const [provinces, managers] = await Promise.all([
        getHomeProvinceProgress({ accuracy, month }),
        getHomeManagerProgress({ accuracy, month }),
      ])
      if (boardsRequest.current !== request) return
      setProvinceRows(provinces)
      setManagerRows(managers)
      clearError('boards')
    } catch (err) {
      if (boardsRequest.current !== request) return
      setProvinceRows([])
      setManagerRows([])
      reportError('boards', err)
    } finally {
      if (boardsRequest.current === request) setBoardsLoading(false)
    }
  }, [accuracy, month, clearError, reportError])

  /** 省份下钻：该省电站明细 */
  const loadSites = useCallback(
    async (province: string) => {
      const request = sitesRequest.current + 1
      sitesRequest.current = request
      setSitesLoading(true)
      try {
        const list = await getHomeSiteProgress({ accuracy, month, province })
        if (sitesRequest.current !== request) return
        setSiteRows(list)
        clearError('sites')
      } catch (err) {
        if (sitesRequest.current !== request) return
        setSiteRows([])
        reportError('sites', err)
      } finally {
        if (sitesRequest.current === request) setSitesLoading(false)
      }
    },
    [accuracy, clearError, month, reportError]
  )

  const refreshAll = useCallback(() => {
  usePageRefresh(refreshAll)
    void loadStatistics()
    void loadBoards()
    if (selectedProvince) void loadSites(selectedProvince)
  }, [loadBoards, loadSites, loadStatistics, selectedProvince])

  /**
   * 打开某位运维经理的运维目标看板。
   *
   * 参考页的入口是 `/Statistical/operationAndMaintenanceTargetPanel/:defaultFullName`，
   * 本地按 app 既有约定走查询参数（同 `/oam/work-orders?type=...`），
   * 由看板页 `chargeperson` 参数预选这位经理。
   */
  const openManagerPanel = useCallback(
    (manager: HomeManagerRow) => {
      const fullName = (manager.fullName ?? '').trim()
      if (!fullName) return
      setNotice(null)
      router.push({
        pathname: '/oam/statistics/objectives-panel',
        params: { chargeperson: fullName },
      } as never)
    },
    [router]
  )

  useEffect(() => {
    void loadStatistics()
  }, [loadStatistics])

  // 年 / 月切换、月份变化后重新查询两个看板
  useEffect(() => {
    void loadBoards()
  }, [loadBoards])

  // 原站每 30 分钟自动刷新一次，保证发电量与线上一致
  useEffect(() => {
    const timer = setInterval(() => {
      void loadStatistics()
      void loadBoards()
    }, REFRESH_INTERVAL)
    return () => clearInterval(timer)
  }, [loadBoards, loadStatistics])

  // 切换省份 / 月份 / 年视图时重新取下钻明细
  useEffect(() => {
    if (!selectedProvince) {
      setSiteRows([])
      clearError('sites')
      return
    }
    void loadSites(selectedProvince)
  }, [clearError, loadSites, selectedProvince])

  // 期间变化后回到第一页，避免停留在越界的页码上
  useEffect(() => {
    setPage(0)
  }, [accuracy, month])

  const provincePages = useMemo(() => {
    const pages: HomeProvinceRow[][] = []
    for (let index = 0; index < provinceRows.length; index += BOARD_PAGE_SIZE) {
      pages.push(provinceRows.slice(index, index + BOARD_PAGE_SIZE))
    }
    return pages
  }, [provinceRows])

  const currentPage = Math.min(page, Math.max(0, provincePages.length - 1))
  const pageRows = provincePages[currentPage] ?? []
  /** 手机：不分页，全部省份卡纵向铺满，一屏滚到底。 */
  const boardRows = isPhone ? provinceRows : pageRows

  // 参考页 Carousel 自动翻页：多于一页且未下钻时每 5s 播下一张。
  // 手机端不轮播 —— 卡片全量铺开后自动翻页会让页面自己跳动。
  useEffect(() => {
    if (isPhone || provincePages.length <= 1 || selectedProvince) return
    const timer = setInterval(() => {
      setPage((prev) => (prev + 1) % provincePages.length)
    }, BOARD_AUTOPLAY)
    return () => clearInterval(timer)
  }, [isPhone, provincePages.length, selectedProvince])

  // 提示文案对齐原站 message：3s 后自动收起，不长期占位
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 3000)
    return () => clearTimeout(timer)
  }, [notice])

  /** 省市卡栅格：手机 1 列铺满；平板/桌面按容器实测宽度决定 1 / 2 / 3 列 */
  const boardColumnCount = isPhone
    ? 1
    : boardWidth >= BOARD_COLUMN_BREAKPOINTS.three
      ? 3
      : boardWidth >= BOARD_COLUMN_BREAKPOINTS.two
        ? 2
        : 1
  const boardGap = isPhone ? 10 : 14
  const provinceCardWidth: number | '100%' =
    isPhone || boardWidth <= 0
      ? '100%'
      : Math.max(0, (boardWidth - boardGap * (boardColumnCount - 1)) / boardColumnCount)

  const periodText =
    accuracy === 'YEAR' ? `${month.slice(0, 4)}年` : `${month.slice(0, 4)}年${month.slice(5, 7)}月`

  const handleMonthChange = (next: string) => {
    if (!MONTH_PATTERN.test(next)) return
    // 与原站一致：不允许查询未来月份
    if (next > currentMonth()) {
      setNotice({ text: '不能查询未来月份，请选择当前月或更早的月份', tone: 'warning' })
      return
    }
    setNotice(null)
    setMonth(next)
  }

  const tableSiteRows = useMemo(
    () =>
      siteRows.map((row, index) => ({
        ...row,
        // 原站存在重复 id / 重复 siteUuid 的历史数据，用行号保证 key 唯一
        id: `site-${row.siteUuid ?? row.siteName ?? index}-${index}`,
      })),
    [siteRows]
  )

  /** 下钻表格列：字段、列名、宽度与参考页 `siteColumns` 一致 */
  const siteColumns = useMemo<DataTableColumn<(typeof tableSiteRows)[number]>[]>(() => {
    const label = modeLabel(metricMode)
    const unit = modeUnit(metricMode)
    const period = accuracy === 'YEAR' ? '全年' : '当月'
    return [
      {
        key: 'siteName',
        title: '电站名称',
        width: 190,
        render: (row) => (
          <Text fontSize={12} color="$color" numberOfLines={2}>
            {row.siteName || '-'}
          </Text>
        ),
      },
      {
        key: 'installcapacity',
        title: '装机容量(kWp)',
        width: 110,
        render: (row) => (
          <Text fontSize={12} color="$color">
            {Number(row.installcapacity || 0).toFixed(2)}
          </Text>
        ),
      },
      {
        key: 'target',
        title: `${period}目标${label}(${unit})`,
        width: metricMode === 'serviceHours' ? 110 : 130,
        render: (row) => (
          <Text fontSize={12} color="$color">
            {provinceTarget(row, metricMode)}
          </Text>
        ),
      },
      {
        key: 'current',
        title: `当前达成${label}(${unit})`,
        width: metricMode === 'serviceHours' ? 110 : 130,
        render: (row) => (
          <Text fontSize={12} color="$color">
            {provinceCurrent(row, metricMode)}
          </Text>
        ),
      },
      {
        key: 'progressAsOfToday',
        title: '当前达成率',
        width: 100,
        render: (row) => (
          <Text
            fontSize={12}
            color={(Number(row.progressAsOfToday) >= 1 ? '$green10' : '$red10') as never}
          >
            {progressPercent(row.progressAsOfToday)}%
          </Text>
        ),
      },
    ]
  }, [accuracy, metricMode, tableSiteRows])

  const capacity = toUnit(statistics?.installcapacity, 0, ['kWp', 'MWp', 'GWp', 'TWp'])

  /** 四个发电量指标：顺序、标题、取数字段与参考页 `productionMetrics` 一致 */
  const productionMetrics: ProductionMetric[] = [
    {
      image: IMAGES.yearGoal,
      progress: null,
      title: '全年目标电量',
      ...toUnit(statistics?.energyKwh),
    },
    {
      image: IMAGES.year,
      progress: statistics ? progressPercent(statistics.progressAsOfToday) : null,
      title: '当年发电量',
      ...toUnit(statistics?.energyKwhCurrentAsOfToday),
    },
    {
      image: IMAGES.monthGoal,
      progress: null,
      title: '当月目标电量',
      ...toUnit(statistics?.energyKwhMonth),
    },
    {
      image: IMAGES.month,
      progress: statistics ? progressPercent(statistics.progressMonthAsOfToday) : null,
      title: '当月发电量',
      ...toUnit(statistics?.energyKwhMonthCurrentAsOfToday),
    },
  ]

  /** 导出：表头与参考页 `exportCsv()` 同一套列，未选省份导全国、选中省份导该省电站 */
  const exportCsv = async () => {
    let headers: string[]
    let rows: Array<Array<number | string | undefined>>
    if (selectedProvince) {
      if (tableSiteRows.length === 0) {
        setNotice({ text: '暂无可导出的数据', tone: 'warning' })
        return
      }
      headers = [
        '电站名称',
        '装机容量(kWp)',
        `${accuracy === 'YEAR' ? '全年' : '当月'}目标${modeLabel(metricMode)}(${modeUnit(metricMode)})`,
        `当前达成${modeLabel(metricMode)}(${modeUnit(metricMode)})`,
        '达成率',
      ]
      rows = tableSiteRows.map((row) => [
        row.siteName,
        Number(row.installcapacity).toFixed(2),
        provinceTarget(row, metricMode),
        provinceCurrent(row, metricMode),
        progressPercent(row.progressAsOfToday),
      ])
    } else {
      if (provinceRows.length === 0) {
        setNotice({ text: '暂无可导出的数据', tone: 'warning' })
        return
      }
      headers = [
        '省份',
        '电站数量',
        '装机容量(kWp)',
        `${accuracy === 'YEAR' ? '全年' : '当月'}目标${modeLabel(metricMode)}(${modeUnit(metricMode)})`,
        '当前达成率',
      ]
      rows = provinceRows.map((row) => [
        row.province,
        row.stationNum,
        Number(row.installcapacity).toFixed(2),
        provinceTarget(row, metricMode),
        progressPercent(row.progressAsOfToday),
      ])
    }
    const content = [headers, ...rows]
      .map((line) => line.map((cell) => `"${cell ?? ''}"`).join(','))
      .join('\r\n')
    const filename = `${selectedProvince || '全国省市'}发电数据-${periodText}.csv`
    if (Platform.OS === 'web') {
      const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } else {
      await Share.share({ message: content })
    }
    setNotice({ text: '已导出', tone: 'success' })
  }

  const modeOptions = [
    { label: '满发小时数', value: 'serviceHours' as const },
    { label: '发电量', value: 'energyKwh' as const },
  ]
  const accuracyOptions = [
    { label: '年', value: 'YEAR' as const },
    { label: '月', value: 'MONTH' as const },
  ]

  /** 两个月度选择器共用同一份 month 状态（参考页两个 DatePicker 绑定同一 ref） */
  const monthField = (
    <YStack width={120} shrink={0}>
      <DateField
        value={month}
        onChange={handleMonthChange}
        mode="month"
        placeholder="请选择月份"
        size="sm"
      />
    </YStack>
  )

  /**
   * 手机端的期间筛选：月份占满剩余宽度，「年 / 月」分段控件固定在右侧，
   * 两个控件都是 44px 高，手指点得准。
   */
  const phonePeriodControls = (
    <XStack width="100%" gap={8} items="center">
      {accuracy === 'MONTH' ? (
        <YStack flex={1} minW={0}>
          <DateField
            value={month}
            onChange={handleMonthChange}
            mode="month"
            placeholder="请选择月份"
          />
        </YStack>
      ) : null}
      <YStack width={accuracy === 'MONTH' ? 132 : '100%'} minW={0}>
        <Segmented block options={accuracyOptions} value={accuracy} onChange={setAccuracy} />
      </YStack>
    </XStack>
  )

  /**
   * 手机端看板筛选区：从卡片右上角挪到内容区顶部，整行铺满。
   * 原来四项控件挤在标题右侧，手机上会折成两三行、字号也只有 12px。
   */
  const phoneBoardFilters = (
    <YStack
      width="100%"
      gap={10}
      p={12}
      rounded={10}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$background"
    >
      <Segmented block options={modeOptions} value={metricMode} onChange={setMetricMode} />
      {phonePeriodControls}
      <AppButton size="sm" variant="default" block onPress={() => void exportCsv()}>
        导出当前看板
      </AppButton>
    </YStack>
  )

  return (
    <PageShell
      // 次级页把「达成明细」直接立成页面根标题：不再套一层看板名 + 卡片标题
      title={
        view === 'province' ? '省份达成明细' : view === 'manager' ? '经理达成明细' : '国内首页'
      }
      hideBreadcrumb={pageView}
      description={
        pageView
          ? `${periodText} · ${
              view === 'province' ? '点省份卡片可下钻到电站明细' : '点经理卡片可进入运维目标看板'
            }`
          : undefined
      }
      extra={
        pageView || isPhone ? undefined : (
          <AppButton
            size="sm"
            variant="primary"
            onPress={() => router.push('/overview' as never)}
          >
            光伏大屏
          </AppButton>
        )
      }
    >
      {error ? (
        <YStack gap={8}>
          <Alert variant="error" title="加载失败" message={error} />
          <XStack justify="flex-end">
            <AppButton size="xs" variant="default" onPress={refreshAll}>
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {notice ? (
        <Alert
          variant={notice.tone === 'success' ? 'success' : 'warning'}
          title="提示"
          message={notice.text}
        />
      ) : null}

      {/* 指标卡行：次级页只展示单个看板，不需要指标卡 */}
      {pageView ? null : (
      <XStack
        width="100%"
        flexWrap="wrap"
        columnGap={METRIC_GAP}
        rowGap={METRIC_GAP}
        items="stretch"
      >
        <FeatureMetric
          title="电站数量"
          value={statistics ? String(statistics.stationNum ?? 0) : '—'}
          suffix="个"
          source={IMAGES.stations}
        />

        <FeatureMetric
          title="装机容量"
          value={statistics ? capacity.value : '—'}
          suffix={statistics ? capacity.unit : undefined}
          source={IMAGES.capacity}
        />

        {/* 四个发电量指标共用一张卡：桌面 4 列排满，空间不足时自动 2 × 2；手机固定 2 列 */}
        <CardBox
          grow={2}
          flexBasis={isPhone ? '100%' : 360}
          minW={isPhone ? 0 : 360}
          p={16}
          justify="center"
        >
          <XStack
            width="100%"
            flexWrap="wrap"
            columnGap={isPhone ? 10 : 12}
            rowGap={12}
            items="center"
          >
            {productionMetrics.map((metric) => (
              <ProductionStat
                key={metric.title}
                compact={isPhone}
                metric={{ ...metric, value: statistics ? metric.value : '—' }}
              />
            ))}
          </XStack>
        </CardBox>
      </XStack>
      )}

      {/* 手机：两块看板收敛成入口，点进次级页看筛选与列表；PC/平板保持并排 */}
      {isPhone && !pageView ? (
        <YStack width="100%" gap={12}>
          <BoardEntryCard
            title="全国省市发电看板"
            subtitle={`${periodText} · ${
              boardsLoading && provinceRows.length === 0
                ? '正在加载…'
                : `${provinceRows.length} 个省份 · ${
                    metricMode === 'serviceHours' ? '满发小时数' : '发电量'
                  }`
            }`}
            onPress={() =>
              router.push({ pathname: '/oam/boards', params: { tab: 'province' } } as never)
            }
          />
          <BoardEntryCard
            title="运维经理看板"
            subtitle={`${periodText} · ${
              boardsLoading && managerRows.length === 0
                ? '正在加载…'
                : `${managerRows.length} 位运维经理`
            }`}
            onPress={() =>
              router.push({ pathname: '/oam/boards', params: { tab: 'manager' } } as never)
            }
          />
        </YStack>
      ) : (
      <XStack
        width="100%"
        flexDirection={wide ? 'row' : 'column'}
        columnGap={16}
        rowGap={16}
        items="flex-start"
      >
        {showProvinceBoard ? (
        <YStack
          width={pageView || !wide ? '100%' : '58%'}
          minW={0}
        >
          <ChartCard
            title={pageView ? '省份达成明细' : '全国省市发电看板'}
            hideHeader={pageView}
            plain={pageView && isPhone}
            extra={
              isPhone ? undefined : (
                <XStack
                  gap={8}
                  items="center"
                  flexWrap="wrap"
                  justify="flex-end"
                  minW={0}
                  shrink={1}
                >
                  <Segmented
                    options={modeOptions}
                    value={metricMode}
                    onChange={(value) => setMetricMode(value)}
                  />
                  {accuracy === 'MONTH' ? monthField : null}
                  <Segmented
                    options={accuracyOptions}
                    value={accuracy}
                    onChange={(value) => setAccuracy(value)}
                  />
                  <AppButton size="xs" onPress={() => void exportCsv()}>
                    导出
                  </AppButton>
                </XStack>
              )
            }
          >
            {isPhone ? phoneBoardFilters : null}

            {selectedProvince ? (
              /* 省份下钻：面包屑 + 返回全国 + 电站明细表 */
              <YStack gap={10} width="100%" minW={0}>
                <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                  <XStack gap={6} items="center" flexWrap="wrap">
                    <TButton
                      unstyled
                      cursor="pointer"
                      pressStyle={{ opacity: 0.7 }}
                      onPress={() => setSelectedProvince(null)}
                      aria-label="返回全国"
                    >
                      <Text fontSize={13} color="$blue10">
                        全国
                      </Text>
                    </TButton>
                    <Text fontSize={13} color="$gray10">
                      /
                    </Text>
                    <Text fontSize={13} color="$color">
                      {selectedProvince}
                    </Text>
                    <Text fontSize={13} color="$gray10">
                      {periodText}
                    </Text>
                  </XStack>
                  <AppButton size="xs" variant="default" onPress={() => setSelectedProvince(null)}>
                    返回全国
                  </AppButton>
                </XStack>

                <DataTable
                  columns={siteColumns}
                  rows={tableSiteRows}
                  loading={sitesLoading}
                  emptyText="暂无数据"
                  rowKey={(row) => row.id}
                />
              </YStack>
            ) : (
              /* 桌面/平板：9 张/页可翻页；手机：全部省份卡纵向铺满，不翻页、不轮播 */
              <YStack gap={10} width="100%" minW={0}>
                {boardsLoading && provinceRows.length === 0 ? (
                  <CardsSkeleton rows={2} />
                ) : null}

                {!boardsLoading && provinceRows.length === 0 ? (
                  <EmptyState text={`暂无 ${periodText} 的省市发电数据`} />
                ) : null}

                {boardRows.length > 0 ? (
                  <YStack
                    width="100%"
                    bg="$gray2"
                    rounded={12}
                    p={isPhone ? 8 : 12}
                    gap={10}
                  >
                    <XStack width="100%" gap={10} items="center">
                      {!isPhone && provincePages.length > 1 ? (
                        <BoardArrow
                          direction="left"
                          label="上一页"
                          onPress={() =>
                            setPage(
                              (prev) =>
                                (prev - 1 + provincePages.length) % provincePages.length
                            )
                          }
                        />
                      ) : null}

                      <XStack
                        flex={1}
                        minW={0}
                        flexWrap="wrap"
                        columnGap={boardGap}
                        rowGap={boardGap}
                        items="flex-start"
                        onLayout={(event) => setBoardWidth(event.nativeEvent.layout.width)}
                      >
                        {boardRows.map((province) => (
                          <ProvinceCard
                            key={province.province ?? String(province.id)}
                            accuracy={accuracy}
                            mode={metricMode}
                            row={province}
                            width={provinceCardWidth}
                            onPress={() => {
                              setNotice(null)
                              setSelectedProvince(province.province ?? null)
                            }}
                          />
                        ))}
                      </XStack>

                      {!isPhone && provincePages.length > 1 ? (
                        <BoardArrow
                          direction="right"
                          label="下一页"
                          onPress={() =>
                            setPage((prev) => (prev + 1) % provincePages.length)
                          }
                        />
                      ) : null}
                    </XStack>

                    {!isPhone && provincePages.length > 1 ? (
                      <BoardDots
                        count={provincePages.length}
                        index={currentPage}
                        onSelect={setPage}
                      />
                    ) : null}
                  </YStack>
                ) : null}
              </YStack>
            )}
          </ChartCard>
        </YStack>
        ) : null}

        {showManagerBoard ? (
        <YStack
          width={pageView || !wide ? '100%' : undefined}
          flex={pageView || !wide ? undefined : 1}
          minW={0}
        >
          <ChartCard
            title={pageView ? '经理达成明细' : '运维经理看板'}
            hideHeader={pageView}
            plain={pageView && isPhone}
            extra={
              isPhone ? undefined : (
                <XStack gap={8} items="center" flexWrap="wrap" justify="flex-end" minW={0} shrink={1}>
                  {accuracy === 'MONTH' ? monthField : null}
                  <Segmented
                    options={accuracyOptions}
                    value={accuracy}
                    onChange={(value) => setAccuracy(value)}
                  />
                </XStack>
              )
            }
          >
            {isPhone ? phonePeriodControls : null}

            <YStack gap={10} width="100%" minW={0}>
              {boardsLoading && managerRows.length === 0 ? (
                <CardsSkeleton rows={2} />
              ) : null}

              {!boardsLoading && managerRows.length === 0 ? (
                <EmptyState text={`暂无 ${periodText} 的运维经理看板数据`} />
              ) : null}

              {managerRows.length > 0 ? (
                <YStack
                  width="100%"
                  bg="$gray2"
                  rounded={12}
                  p={8}
                  gap={12}
                  maxH={wide ? 640 : undefined}
                  overflow="scroll"
                >
                  {managerRows.map((manager, index) => (
                    <ManagerCard
                      key={`${manager.uuid ?? manager.id ?? manager.fullName ?? 'm'}-${index}`}
                      accuracy={accuracy}
                      manager={manager}
                      stacked={width < 900}
                      onOpen={() => openManagerPanel(manager)}
                    />
                  ))}
                </YStack>
              ) : null}
            </YStack>
          </ChartCard>
        </YStack>
        ) : null}
      </XStack>
      )}
    </PageShell>
  )
}
