import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import Svg, { Circle, Path, Polyline } from 'react-native-svg'
import { Button, ScrollView, Spinner, Text, useTheme, XStack, YStack } from 'tamagui'

import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { Checkbox } from '@/components/form/Checkbox'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal } from '@/components/kit/Modal'
import { Tag } from '@/components/kit/Tag'
import { CardBox, FilterCard, FilterRow } from '@/components/kit/TableShell'
import { TableTabs } from '@/components/kit/TableTabs'
import { ExportIcon, RefreshIcon } from '@/components/kit/ToolbarIcons'
import { Tooltip } from '@/components/kit/Tooltip'
import { UiGlyph } from '@/components/icons'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { Alert } from '@/components/ui/Alert'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { request } from '@/lib/api/client'
import {
  getAreaSiteTree,
  getCleaningDailyPage,
  getCleaningPvDetail,
  getCleaningRecommendations,
  getCleaningRegionReport,
  getCleaningSetting,
  getCleaningSiteReport,
  type AreaSiteNode,
  type CleaningDailyRow,
  type CleaningPvGroup,
  type CleaningRegionItem,
  type CleaningRegionReport,
  type CleaningSetting,
  type CleaningSiteReport,
} from '@/lib/api/analysis'

/**
 * 电站清洗分析 —— 对照 aofeine-yz `oam/analysis/cleaning/index.vue`。
 *
 * 参考页是「左侧地区/电站树 + 右侧详情」两栏布局：
 * - 左栏：选择电站卡（导出 / 刷新图标、搜索框、建议清洗数量提示、树）；
 * - 右栏 · 地区模式：日期条 → 地区清洗建议卡（地区名 + 刷新、
 *   清洗建议页签：清洗结论 / 6 项预测指标 / 综合诊断概要 / 电站清洗建议列表）；
 * - 右栏 · 电站模式：日期范围筛选卡 → 电站清洗分析卡（站名 + 上次清洗时间、
 *   度电单价 / 清洗成本配置条、清洗建议 / 曲线 / 表格 / 组串 四个页签）。
 *
 * 数据接口与参数保持 `@/lib/api/analysis` 原实现；配置保存接口在 lib 中缺失，
 * 页面内用 `request` 调用参考页同一后端路径（不新增假数据）。
 */

/* -------------------------------------------------------------------------- */
/* 日期 / 数值                                                                 */
/* -------------------------------------------------------------------------- */

const DAY_MS = 24 * 60 * 60 * 1000

function pad2(value: number) {
  return value < 10 ? `0${value}` : String(value)
}

function formatDate(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_MS)
}

/** dayjs `subtract(n, 'month')` semantics: clamp the day to the target month. */
function addMonths(date: Date, months: number) {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  return new Date(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), lastDay))
}

/** 参考页 `YESTERDAY`：统计截止日固定为昨天。 */
const YESTERDAY = formatDate(addDays(new Date(), -1))
/** 参考页逐日区间默认值：近一月（今天 -1 月 -1 天 ~ 昨天）。 */
const DETAIL_START = formatDate(addDays(addMonths(new Date(), -1), -1))
const HALF_YEAR_START = () => formatDate(addDays(addMonths(new Date(), -6), -1))

function currentMonth() {
  return formatDate(new Date()).slice(0, 7)
}

function errorMessage(error: unknown, fallback = '加载失败，请稍后重试') {
  return error instanceof Error ? error.message : fallback
}

function asNumber(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatFixed(value: unknown, digits = 2) {
  return asNumber(value).toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

function formatMoney(value: unknown) {
  return asNumber(value).toFixed(2)
}

function splitParagraphs(text?: string) {
  return String(text ?? '')
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function daysBetween(start: string, end: string) {
  const from = new Date(`${start}T00:00:00`)
  const to = new Date(`${end}T00:00:00`)
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0
  return Math.round(Math.abs(to.getTime() - from.getTime()) / DAY_MS)
}

/* -------------------------------------------------------------------------- */
/* 地区树                                                                      */
/* -------------------------------------------------------------------------- */

type RegionNode = {
  children: RegionNode[]
  isStation: boolean
  key: string
  mustCount: number
  province: string
  suggestCleaned: boolean
  suggestCount: number
  title: string
}

type SelectedSite = {
  siteName: string
  siteUuid: string
  suggested: boolean
}

/**
 * 生成地区树节点（与参考页 `toRegionNodes` 一致）：
 * 顶级节点为省份，市/区县沿用父级省份；`suggestCount` 为下级「建议清洗」电站数汇总。
 */
function toRegionNodes(
  nodes: AreaSiteNode[],
  suggested: Set<string>,
  parentProvince = ''
): RegionNode[] {
  return nodes.map((node) => {
    const province = parentProvince || node.regionname
    const children = node.children?.length
      ? toRegionNodes(node.children, suggested, province)
      : []
    const isStation = children.length === 0
    const suggestCount = isStation
      ? suggested.has(node.uuid)
        ? 1
        : 0
      : children.reduce((sum, child) => sum + child.suggestCount, 0)
    return {
      children,
      isStation,
      key: node.uuid,
      mustCount: Number(node.mustCount ?? 0),
      province,
      suggestCleaned: suggestCount > 0,
      suggestCount,
      title: node.regionname,
    }
  })
}

function collectExpandable(nodes: RegionNode[]): string[] {
  const keys: string[] = []
  const walk = (list: RegionNode[]) => {
    for (const node of list) {
      if (node.children.length > 0) {
        keys.push(node.key)
        walk(node.children)
      }
    }
  }
  walk(nodes)
  return keys
}

function filterNodes(nodes: RegionNode[], keyword: string): RegionNode[] {
  if (!keyword) return nodes
  const result: RegionNode[] = []
  for (const node of nodes) {
    if (node.title.toLowerCase().includes(keyword)) {
      result.push(node)
      continue
    }
    const children = filterNodes(node.children, keyword)
    if (children.length > 0) result.push({ ...node, children })
  }
  return result
}

/* -------------------------------------------------------------------------- */
/* 组串污染度色阶（参考页 stringLevelStyle，改为主题 token）                     */
/* -------------------------------------------------------------------------- */

type StringLevelStyle = { bg: string; pv: string }

const STRING_LEVEL_STYLES: Record<string, StringLevelStyle> = {
  '-1': { bg: '$gray3', pv: '$color' },
  '0': { bg: '$red5', pv: '$red9' },
  '1': { bg: '$orange5', pv: '$orange9' },
  '2': { bg: '$yellow5', pv: '$yellow9' },
  '3': { bg: '$blue5', pv: '$blue9' },
  '4': { bg: '$green5', pv: '$green9' },
}

/** dayMppt/pv/detail 不返回污染等级，按参考页规则用污染度折算。 */
function stringPolluteLevelOf(pollute: unknown) {
  const percent = Math.round(asNumber(pollute) * 100)
  if (percent >= 30) return '0'
  if (percent >= 20) return '1'
  if (percent >= 18) return '2'
  return '4'
}

/* -------------------------------------------------------------------------- */
/* 报告 Markdown（参考页 render-markdown.ts 的等价轻量渲染）                     */
/* -------------------------------------------------------------------------- */

type MarkdownBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'paragraph'; lines: string[] }
  | { kind: 'table'; header: string[]; rows: string[][] }

function stripInline(text: string) {
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`(.+?)`/g, '$1')
}

function splitCells(line: string) {
  return line
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => stripInline(cell.trim()))
}

function parseReportMarkdown(source: string): MarkdownBlock[] {
  const lines = String(source ?? '')
    .replaceAll('\r\n', '\n')
    .split('\n')
  const blocks: MarkdownBlock[] = []
  let paragraph: string[] = []
  let index = 0

  const flush = () => {
    if (paragraph.length > 0) {
      blocks.push({ kind: 'paragraph', lines: paragraph })
      paragraph = []
    }
  }

  while (index < lines.length) {
    const line = (lines[index] ?? '').trim()
    if (!line) {
      flush()
      index += 1
      continue
    }

    const heading = line.match(/^\*\*(.+?)\*\*$/) ?? line.match(/^#{1,6}\s+(.+)$/)
    if (heading) {
      flush()
      blocks.push({ kind: 'heading', text: stripInline(heading[1] ?? '') })
      index += 1
      continue
    }

    const next = (lines[index + 1] ?? '').trim()
    if (line.startsWith('|') && /^\|[\s:|-]+\|$/.test(next)) {
      flush()
      const header = splitCells(line)
      const rows: string[][] = []
      index += 2
      while ((lines[index] ?? '').trim().startsWith('|')) {
        rows.push(splitCells((lines[index] ?? '').trim()))
        index += 1
      }
      blocks.push({ kind: 'table', header, rows })
      continue
    }

    if (/^[-*]\s+/.test(line)) {
      flush()
      const items: string[] = []
      while (/^[-*]\s+/.test((lines[index] ?? '').trim())) {
        items.push(
          stripInline((lines[index] ?? '').trim().replace(/^[-*]\s+/, ''))
        )
        index += 1
      }
      blocks.push({ kind: 'list', items })
      continue
    }

    paragraph.push(stripInline(line))
    index += 1
  }

  flush()
  return blocks
}

/* -------------------------------------------------------------------------- */
/* 轻量图标                                                                    */
/* -------------------------------------------------------------------------- */

function SearchIcon({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={1.75} />
      <Path d="m16.5 16.5 4 4" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  )
}

function AlertCircleIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.75} />
      <Path d="M12 7.5v5.5" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
      <Circle cx={12} cy={16.5} r={1} fill={color} />
    </Svg>
  )
}

type ReportMetricIconType = 'money' | 'zap' | 'trend' | 'chart'

/** 参考页 report-metric-icon.vue：图标取自主题色（RNW 不支持 currentColor）。 */
function ReportMetricIconBox({ type }: { type: ReportMetricIconType }) {
  const theme = useTheme()
  const { brandColor } = useTemplateConfig()
  const color = (theme.gray9?.get?.() ?? brandColor) as string
  return (
    <YStack
      position="absolute"
      r={14}
      b={14}
      width={26}
      height={26}
      rounded={999}
      borderWidth={1}
      borderColor="$borderColor"
      items="center"
      justify="center"
    >
      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
        {type === 'money' ? (
          <>
            <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.6} />
            <Path
              d="M9 8l3 4 3-4M12 12v5M9.5 13.5h5M9.5 16h5"
              stroke={color}
              strokeWidth={1.6}
            />
          </>
        ) : type === 'zap' ? (
          <Path
            d="M13 2 4 14h7l-1 8 9-12h-7z"
            stroke={color}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        ) : type === 'trend' ? (
          <>
            <Polyline
              points="3 17 9 11 13 15 21 7"
              stroke={color}
              strokeWidth={1.6}
              fill="none"
            />
            <Polyline
              points="15 7 21 7 21 13"
              stroke={color}
              strokeWidth={1.6}
              fill="none"
            />
          </>
        ) : (
          <Path
            d="M3 20h18M6 20v-9M12 20V5M18 20v-6"
            stroke={color}
            strokeWidth={1.6}
          />
        )}
      </Svg>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 通用小部件                                                                  */
/* -------------------------------------------------------------------------- */

function IconAction({
  children,
  label,
  onPress,
  size = 'sm',
}: {
  children: ReactNode
  label: string
  onPress: () => void
  size?: 'sm' | 'xs'
}) {
  const dim = size === 'xs' ? 22 : 28
  return (
    <Tooltip label={label}>
      <Button
        unstyled
        width={dim}
        height={dim}
        items="center"
        justify="center"
        rounded={4}
        cursor="pointer"
        aria-label={label}
        hoverStyle={{ bg: '$backgroundHover' }}
        pressStyle={{ opacity: 0.6 }}
        onPress={onPress}
      >
        {children}
      </Button>
    </Tooltip>
  )
}

function LoadingRow({ label = '加载中…' }: { label?: string }) {
  return (
    <XStack items="center" gap={8} py={12}>
      <Spinner size="small" color="$gray9" />
      <Text fontSize={13} color="$gray10">
        {label}
      </Text>
    </XStack>
  )
}

type ReportMetricItem = {
  icon: ReportMetricIconType
  label: string
  value: string
}

function ReportMetric({
  item,
  width,
}: {
  item: ReportMetricItem
  width: number | '100%'
}) {
  return (
    <YStack
      width={width}
      minW={0}
      gap={8}
      p={16}
      borderWidth={1}
      borderColor="$borderColor"
      rounded={8}
    >
      <Text fontSize={12} color="$gray10" pr={30} numberOfLines={2}>
        {item.label}
      </Text>
      <Text fontSize={20} fontWeight="600" color="$color" numberOfLines={2}>
        {item.value}
      </Text>
      <ReportMetricIconBox type={item.icon} />
    </YStack>
  )
}

/** 参考页 `.report-metrics`：3 列 / 2 列 / 1 列（按卡片实测宽度切换）。 */
function ReportMetrics({ items }: { items: ReportMetricItem[] }) {
  const [gridWidth, setGridWidth] = useState(0)
  const columns = gridWidth >= 820 ? 3 : gridWidth >= 520 ? 2 : 1
  const width: number | '100%' =
    gridWidth > 0 ? (gridWidth - 12 * (columns - 1)) / columns : '100%'

  return (
    <XStack
      width="100%"
      flexWrap="wrap"
      columnGap={12}
      rowGap={12}
      onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
    >
      {items.map((item) => (
        <ReportMetric key={item.label} item={item} width={width} />
      ))}
    </XStack>
  )
}

function ReportPanel({
  children,
  label = false,
  title,
}: {
  children: ReactNode
  label?: boolean
  title: string
}) {
  return (
    <YStack borderWidth={1} borderColor="$borderColor" rounded={8} p={18} gap={14}>
      <XStack items="center" gap={8}>
        <YStack width={3} height={label ? 14 : 16} rounded={2} bg={label ? '$gray7' : '$blue9'} />
        <Text
          fontSize={label ? 13 : 15}
          fontWeight={label ? '400' : '600'}
          color={label ? '$gray10' : '$color'}
        >
          {title}
        </Text>
      </XStack>
      {children}
    </YStack>
  )
}

function ReportMarkdown({ blocks }: { blocks: MarkdownBlock[] }) {
  return (
    <YStack gap={10}>
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          return (
            <Text
              key={`h-${index}`}
              fontSize={15}
              fontWeight="600"
              color="$color"
              mt={index === 0 ? 0 : 8}
            >
              {block.text}
            </Text>
          )
        }
        if (block.kind === 'list') {
          return (
            <YStack key={`l-${index}`} gap={4}>
              {block.items.map((item, itemIndex) => (
                <XStack key={itemIndex} gap={6} items="flex-start">
                  <Text fontSize={14} lineHeight={24} color="$gray10">
                    •
                  </Text>
                  <Text flex={1} minW={0} fontSize={14} lineHeight={24} color="$gray11">
                    {item}
                  </Text>
                </XStack>
              ))}
            </YStack>
          )
        }
        if (block.kind === 'table') {
          return (
            <YStack
              key={`t-${index}`}
              borderWidth={1}
              borderColor="$borderColor"
              rounded={4}
              overflow="hidden"
            >
              <XStack bg="$gray2" borderBottomWidth={1} borderColor="$borderColor">
                {block.header.map((cell, cellIndex) => (
                  <YStack
                    key={cellIndex}
                    flex={1}
                    minW={0}
                    px={10}
                    py={8}
                    borderRightWidth={cellIndex === block.header.length - 1 ? 0 : 1}
                    borderColor="$borderColor"
                  >
                    <Text fontSize={13} fontWeight="600" color="$color">
                      {cell}
                    </Text>
                  </YStack>
                ))}
              </XStack>
              {block.rows.map((row, rowIndex) => (
                <XStack
                  key={rowIndex}
                  borderBottomWidth={rowIndex === block.rows.length - 1 ? 0 : 1}
                  borderColor="$borderColor"
                >
                  {row.map((cell, cellIndex) => (
                    <YStack
                      key={cellIndex}
                      flex={1}
                      minW={0}
                      px={10}
                      py={8}
                      borderRightWidth={cellIndex === row.length - 1 ? 0 : 1}
                      borderColor="$borderColor"
                    >
                      <Text fontSize={13} color="$gray11">
                        {cell}
                      </Text>
                    </YStack>
                  ))}
                </XStack>
              ))}
            </YStack>
          )
        }
        return (
          <Text key={`p-${index}`} fontSize={14} lineHeight={24} color="$gray11">
            {block.lines.join('\n')}
          </Text>
        )
      })}
    </YStack>
  )
}

function StringCard({
  group,
  width,
}: {
  group: CleaningPvGroup
  width: number | '100%'
}) {
  return (
    <YStack
      width={width}
      minW={0}
      borderWidth={1}
      borderColor="$borderColor"
      rounded={8}
      overflow="hidden"
      bg="$backgroundStrong"
    >
      <YStack
        items="center"
        justify="center"
        px={16}
        py={4}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <Text fontSize={14} fontWeight="500" color="$color" numberOfLines={1}>
          {group.name}
        </Text>
      </YStack>
      <XStack flexWrap="wrap" width="100%">
        {group.itemList.map((item, index) => {
          const level = String(item.stringPolluteLevel ?? stringPolluteLevelOf(item.pollute))
          const style = STRING_LEVEL_STYLES[level] ?? STRING_LEVEL_STYLES['-1']
          return (
            <YStack
              key={`${item.id ?? item.pvIndex}-${index}`}
              width="25%"
              py={8}
              items="center"
              bg={style.bg as never}
              borderWidth={1}
              borderColor="$backgroundStrong"
            >
              <Text fontSize={13} color={style.pv as never} numberOfLines={1}>
                {item.pvIndex}
              </Text>
              <Text fontSize={13} color="$color">
                {(asNumber(item.pollute) * 100).toFixed(0)}%
              </Text>
            </YStack>
          )
        })}
      </XStack>
    </YStack>
  )
}

/** 参考页 `.string-grid`：4 列（宽屏）/ 2 列（≤1100 窗口）/ 1 列。 */
function StringGrid({ groups }: { groups: CleaningPvGroup[] }) {
  const [gridWidth, setGridWidth] = useState(0)
  const columns = gridWidth >= 760 ? 4 : gridWidth >= 420 ? 2 : 1
  const width: number | '100%' =
    gridWidth > 0 ? (gridWidth - 16 * (columns - 1)) / columns : '100%'

  return (
    <XStack
      width="100%"
      flexWrap="wrap"
      columnGap={16}
      rowGap={16}
      onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
    >
      {groups.map((group, index) => (
        <StringCard
          key={`${group.sn || group.name}-${index}`}
          group={group}
          width={width}
        />
      ))}
    </XStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 地区树递归行                                                                */
/* -------------------------------------------------------------------------- */

function TreeBranch({
  depth,
  expandedKeys,
  nodes,
  onSelect,
  onToggle,
  selectedKey,
}: {
  depth: number
  expandedKeys: Set<string>
  nodes: RegionNode[]
  onSelect: (node: RegionNode) => void
  onToggle: (key: string) => void
  selectedKey?: string
}) {
  return (
    <>
      {nodes.map((node) => {
        const branch = node.children.length > 0
        const open = expandedKeys.has(node.key)
        const selected = selectedKey === node.key
        return (
          <YStack key={node.key}>
            <XStack
              items="center"
              gap={6}
              py={5}
              pr={8}
              pl={8 + depth * 14}
              rounded={6}
              bg={selected ? '$blue3' : 'transparent'}
              hoverStyle={{ bg: '$backgroundHover' }}
              cursor="pointer"
              onPress={() => {
                if (branch) onToggle(node.key)
                onSelect(node)
              }}
            >
              <XStack width={12} items="center" justify="center">
                <Text fontSize={10} lineHeight={14} color="$gray9">
                  {branch ? (open ? '▾' : '▸') : '·'}
                </Text>
              </XStack>

              {/* 树形选择：kit 无 Tree，用缩进 + 可点行 + Checkbox 呈现单选态 */}
              <XStack pointerEvents="none">
                <Checkbox checked={selected} onChange={() => undefined} />
              </XStack>

              <Text
                flex={1}
                minW={0}
                fontSize={13}
                lineHeight={20}
                color="$color"
                numberOfLines={2}
                fontWeight={selected ? '600' : '400'}
              >
                {node.title}
              </Text>

              {!node.isStation && node.suggestCount > 0 ? (
                <XStack
                  minW={20}
                  height={18}
                  px={5}
                  items="center"
                  justify="center"
                  rounded={4}
                  bg="$yellow5"
                  borderWidth={1}
                  borderColor="$yellow9"
                >
                  <Text fontSize={12} lineHeight={16} color="$yellow10">
                    {node.suggestCount}
                  </Text>
                </XStack>
              ) : null}

              {node.isStation && node.suggestCount > 0 ? (
                <Tag variant="warning" size="sm">
                  建议清洗
                </Tag>
              ) : null}
            </XStack>

            {branch && open ? (
              <TreeBranch
                depth={depth + 1}
                expandedKeys={expandedKeys}
                nodes={node.children}
                onSelect={onSelect}
                onToggle={onToggle}
                selectedKey={selectedKey}
              />
            ) : null}
          </YStack>
        )
      })}
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                        */
/* -------------------------------------------------------------------------- */

const DETAIL_TABS = [
  { value: 'suggestion', label: '清洗建议' },
  { value: 'chart', label: '曲线' },
  { value: 'table', label: '表格' },
  { value: 'string', label: '组串' },
]

export default function CleaningAnalysisPage() {
  const { width, height } = useWindowDimensions()
  const stacked = width < 1100
  const asideWidth = width < 1200 ? 250 : 280
  /** 参考页树区固定高度内部滚动，避免展开全部省市后页面过长。 */
  const treeMaxHeight = Math.max(height - 340, 320)
  const { brandColor } = useTemplateConfig()
  const theme = useTheme()
  const iconColor = (theme.gray9?.get?.() ?? brandColor) as string

  /* ------------------------------------------------------------ 地区树 */
  const [rawTree, setRawTree] = useState<AreaSiteNode[]>([])
  const [recommendedSites, setRecommendedSites] = useState<Set<string>>(new Set())
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set())
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [treeKeyword, setTreeKeyword] = useState('')
  const [treeLoading, setTreeLoading] = useState(true)

  /* ------------------------------------------------------------ 选中态 */
  const [mode, setMode] = useState<'region' | 'site'>('region')
  const [selectedSite, setSelectedSite] = useState<null | SelectedSite>(null)
  const [regionName, setRegionName] = useState('')
  const [regionProvince, setRegionProvince] = useState('')
  const [regionCity, setRegionCity] = useState('')

  /* ------------------------------------------------------------ 地区报告 */
  const [regionReportDate, setRegionReportDate] = useState(YESTERDAY)
  const [regionReport, setRegionReport] = useState<CleaningRegionReport | null>(null)
  const [regionReportLoading, setRegionReportLoading] = useState(false)

  /* ------------------------------------------------------------ 电站详情 */
  const [detailStart, setDetailStart] = useState(DETAIL_START)
  const [detailEnd, setDetailEnd] = useState(YESTERDAY)
  const [detailRows, setDetailRows] = useState<CleaningDailyRow[]>([])
  const [siteReport, setSiteReport] = useState<CleaningSiteReport | null>(null)
  const [setting, setSetting] = useState<CleaningSetting | null>(null)
  const [stringGroups, setStringGroups] = useState<CleaningPvGroup[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [stringLoading, setStringLoading] = useState(false)
  const [detailTab, setDetailTab] = useState('suggestion')
  const [detailChartMetric, setDetailChartMetric] = useState<'generation' | 'loss'>('loss')

  /* ------------------------------------------------------------ 反馈 */
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  /* ------------------------------------------------------------ 度电单价配置 */
  const [priceOpen, setPriceOpen] = useState(false)
  const [priceSaving, setPriceSaving] = useState(false)
  const [priceError, setPriceError] = useState<null | string>(null)
  const [priceSiteUuid, setPriceSiteUuid] = useState('')
  const [priceMonth, setPriceMonth] = useState(currentMonth())
  const [priceEnergy, setPriceEnergy] = useState('0.00')
  const [priceTotalClean, setPriceTotalClean] = useState('0.00')

  /* ------------------------------------------------------------ 清洗成本配置 */
  const [cleanOpen, setCleanOpen] = useState(false)
  const [cleanSaving, setCleanSaving] = useState(false)
  const [cleanError, setCleanError] = useState<null | string>(null)
  const [cleanInstall, setCleanInstall] = useState('0.00')
  const [cleanUnit, setCleanUnit] = useState('0.00')
  const [cleanTotal, setCleanTotal] = useState('0.00')

  /* ------------------------------------------------------------ 派生数据 */
  const treeData = useMemo(
    () => toRegionNodes(rawTree, recommendedSites),
    [rawTree, recommendedSites]
  )
  const visibleTree = useMemo(
    () => filterNodes(treeData, treeKeyword.trim().toLowerCase()),
    [treeData, treeKeyword]
  )
  const recommendedTotal = useMemo(() => {
    if (recommendedSites.size > 0) return recommendedSites.size
    let total = 0
    const walk = (nodes: RegionNode[]) => {
      for (const node of nodes) {
        if (node.isStation) total += node.suggestCount
        else walk(node.children)
      }
    }
    walk(treeData)
    return total
  }, [recommendedSites, treeData])

  const regionItems = regionReport?.items ?? []
  const regionRecommended = regionItems.length > 0
  const regionDisplayName = [regionProvince, regionCity].filter(Boolean).join(' ')
  const regionSummaryText = regionRecommended
    ? `${regionName}共${regionItems.length}个电站纳入清洗建议`
    : '当前区域暂无建议清洗的电站'
  const regionServiceHours = regionItems.reduce(
    (sum, item) => sum + asNumber(item.serviceHours),
    0
  )
  const regionCleanServiceHours = regionItems.reduce(
    (sum, item) => sum + asNumber(item.cleanServiceHours),
    0
  )
  const regionReportMetrics: ReportMetricItem[] = [
    { icon: 'money', label: '预测清洗成本', value: `${formatFixed(regionReport?.cost)}元` },
    {
      icon: 'zap',
      label: '清洗前预测满发小时数',
      value: `${formatFixed(regionServiceHours)}h`,
    },
    {
      icon: 'zap',
      label: '清洗后预测满发小时数',
      value: `${formatFixed(regionCleanServiceHours)}h`,
    },
    {
      icon: 'trend',
      label: '预测未来15天增益电量',
      value: `${formatFixed(regionReport?.profitEnergy)}kWh`,
    },
    {
      icon: 'trend',
      label: '预测未来15天增益收益',
      value: `${formatFixed(regionReport?.profitBill)}元`,
    },
    {
      icon: 'chart',
      label: '预测投产比',
      value: `1:${asNumber(regionReport?.roi)}`,
    },
  ]
  const regionOutlineParagraphs = splitParagraphs(regionReport?.generalDiagnosticOutline)

  const latestDetailRow = detailRows.length > 0 ? detailRows[detailRows.length - 1] : null
  const conclusion = siteReport?.conclusion
  const siteCleanDesc = String(conclusion?.cleanDesc ?? '')
  const siteRecommended = siteCleanDesc === '建议清洗'
  const siteRemark = String(conclusion?.remark ?? '')
  const siteCleanDateText =
    conclusion?.cleanDateStart && conclusion?.cleanDateEnd
      ? `${String(conclusion.cleanDateStart)} 至 ${String(conclusion.cleanDateEnd)}`
      : '--'
  const siteReportMetrics: ReportMetricItem[] = [
    { icon: 'money', label: '预测清洗成本', value: `${formatFixed(conclusion?.cost)}元` },
    {
      icon: 'zap',
      label: '清洗前预测满发小时数',
      value: `${formatFixed(conclusion?.serviceHours)}h`,
    },
    {
      icon: 'zap',
      label: '清洗后预测满发小时数',
      value: `${formatFixed(conclusion?.cleanServiceHours)}h`,
    },
    {
      icon: 'trend',
      label: '预测未来15天增益电量',
      value: `${formatFixed(conclusion?.profitEnergy)}kWh`,
    },
    {
      icon: 'trend',
      label: '预测未来15天增益收益',
      value: `${formatFixed(conclusion?.profitBill)}元`,
    },
    {
      icon: 'chart',
      label: '预测投产比',
      value: `1:${asNumber(conclusion?.roi)}`,
    },
  ]
  const siteOutlineParagraphs = splitParagraphs(siteReport?.generalDiagnosticOutline)
  const siteDiagnosisBlocks = useMemo(
    () => parseReportMarkdown(String(siteReport?.diagnosisDetails ?? '')),
    [siteReport]
  )
  const siteReview = String(siteReport?.review ?? '')
  const cleanUnitPrice = asNumber(setting?.installCapacity)
    ? asNumber(setting?.priceTotalClean) / asNumber(setting?.installCapacity)
    : 0

  const chartRows = detailRows
  const chartCategories = chartRows.map((row) =>
    String(row.countEndTime ?? '').slice(5, 10)
  )
  const chartData = chartRows.map((row) =>
    asNumber(detailChartMetric === 'loss' ? row.lossIncome : row.energyKwh)
  )
  const pollutionData = chartRows.map((row) => asNumber(row.pollute) * 100)

  /* ------------------------------------------------------------ 表格列 */
  const regionColumns: DataTableColumn<CleaningRegionItem>[] = [
    {
      key: 'siteName',
      title: '电站名',
      width: 260,
      render: (item) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {item.siteName || '-'}
        </Text>
      ),
    },
    {
      key: 'cost',
      title: '预测清洗成本',
      width: 130,
      render: (item) => (
        <Text fontSize={14} color="$color">
          {formatFixed(item.cost)}元
        </Text>
      ),
    },
    {
      key: 'serviceHours',
      title: '清洗前预测满发小时数',
      width: 160,
      render: (item) => (
        <Text fontSize={14} color="$color">
          {formatFixed(item.serviceHours)}h
        </Text>
      ),
    },
    {
      key: 'cleanServiceHours',
      title: '清洗后预测满发小时数',
      width: 160,
      render: (item) => (
        <Text fontSize={14} color="$color">
          {formatFixed(item.cleanServiceHours)}h
        </Text>
      ),
    },
    {
      key: 'profitEnergy',
      title: '预测未来15天增益电量',
      width: 180,
      render: (item) => (
        <Text fontSize={14} color="$color">
          {formatFixed(item.profitEnergy)}kWh
        </Text>
      ),
    },
    {
      key: 'profitBill',
      title: '预测未来15天增益收益',
      width: 180,
      render: (item) => (
        <Text fontSize={14} color="$color">
          {formatFixed(item.profitBill)}元
        </Text>
      ),
    },
    {
      key: 'roi',
      title: '预测投产比',
      width: 110,
      render: (item) => (
        <Text fontSize={14} color="$color">
          1:{asNumber(item.roi)}
        </Text>
      ),
    },
  ]

  const detailColumns: DataTableColumn<CleaningDailyRow>[] = [
    {
      key: 'countEndTime',
      title: '日期',
      width: 110,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {row.countEndTime || '-'}
        </Text>
      ),
    },
    {
      key: 'installcapacity',
      title: '装机容量 (kWp)',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {asNumber(row.installcapacity).toFixed(2)}
        </Text>
      ),
    },
    {
      key: 'lossEnergy',
      title: '当日损失发电量 (kWh)',
      width: 170,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {asNumber(row.lossEnergy).toFixed(2)}
        </Text>
      ),
    },
    {
      key: 'priceEnergy',
      title: '度电单价 (元/kWh)',
      width: 150,
      render: (row) => (
        <XStack items="center" gap={4}>
          <Text fontSize={14} color="$color">
            {asNumber(row.priceEnergy).toFixed(2)}
          </Text>
          <IconAction
            size="xs"
            label="度电单价配置"
            onPress={() => openPriceModal(row)}
          >
            <UiGlyph name="pencil" color={iconColor} size={13} />
          </IconAction>
        </XStack>
      ),
    },
    {
      key: 'lossIncome',
      title: '当日损失电费 (元)',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {asNumber(row.lossIncome).toFixed(2)}
        </Text>
      ),
    },
    {
      key: 'lossEnergyTotal',
      title: '累计损失发电量 (kWh)',
      width: 180,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {asNumber(row.lossEnergyTotal).toFixed(2)}
        </Text>
      ),
    },
    {
      key: 'lossIncomeTotal',
      title: '累计损失电费 (元)',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {asNumber(row.lossIncomeTotal).toFixed(2)}
        </Text>
      ),
    },
    {
      key: 'pollute',
      title: '电站污染度',
      width: 110,
      align: 'center',
      render: (row) => (
        <Text fontSize={14} fontWeight="600" color="$color">
          {(asNumber(row.pollute) * 100).toFixed(0)}%
        </Text>
      ),
    },
    {
      key: 'achievementRate',
      title: '达成率 (PR)',
      width: 110,
      align: 'center',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {(asNumber(row.achievementRate) * 100).toFixed(2)}%
        </Text>
      ),
    },
  ]

  /* ------------------------------------------------------------ 数据加载 */
  const loadTree = useCallback(async () => {
    setTreeLoading(true)
    setError(null)
    try {
      const [list, recommendations] = await Promise.all([
        getAreaSiteTree({ endDate: YESTERDAY }),
        getCleaningRecommendations({ date: YESTERDAY }).catch(() => ({})),
      ])
      const suggested = new Set(Object.keys(recommendations ?? {}))
      const nextTree = list ?? []
      setRawTree(nextTree)
      setRecommendedSites(suggested)
      setExpandedKeys(new Set(collectExpandable(toRegionNodes(nextTree, suggested))))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setTreeLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTree()
  }, [loadTree])

  async function loadRegionReport(province: string, city: string, date: string) {
    if (!province) {
      setRegionReport(null)
      return
    }
    setRegionReportLoading(true)
    setError(null)
    try {
      const report = await getCleaningRegionReport({
        city: city || undefined,
        date,
        province,
      })
      setRegionReport(report ?? null)
    } catch (err) {
      setRegionReport(null)
      setError(errorMessage(err))
    } finally {
      setRegionReportLoading(false)
    }
  }

  async function loadSiteDetail(site: SelectedSite, start: string, end: string) {
    setDetailLoading(true)
    setStringLoading(true)
    setError(null)
    setDetailRows([])
    setSiteReport(null)
    setSetting(null)
    setStringGroups([])
    try {
      // 逐日趋势用 dayMppt/site/page；组串按逆变器分组用 dayMppt/pv/detail
      const [dailyResult, settingResult, stringResult, reportResult] =
        await Promise.allSettled([
          getCleaningDailyPage({
            endDate: end,
            siteUuid: site.siteUuid,
            startDate: start,
          }),
          getCleaningSetting({ siteUuid: site.siteUuid }),
          getCleaningPvDetail({
            endDate: end,
            siteUuid: site.siteUuid,
            startDate: end,
          }),
          getCleaningSiteReport({ date: YESTERDAY, siteUuid: site.siteUuid }),
        ])

      setSiteReport(
        reportResult.status === 'fulfilled' ? (reportResult.value ?? null) : null
      )

      const rows =
        dailyResult.status === 'fulfilled' ? (dailyResult.value.data ?? []) : []
      const mapped = rows
        .map((row) => ({
          ...row,
          countEndTime: row.countEndTime || row.date || '',
          dateCleaned: row.dateCleaned ?? row.cleaned ?? false,
          suggestCleaned: row.suggestCleaned ?? '',
        }))
        .sort((a, b) => String(a.countEndTime).localeCompare(String(b.countEndTime)))
      setDetailRows(mapped)

      const latest = mapped[mapped.length - 1]
      const settingBody =
        settingResult.status === 'fulfilled' ? settingResult.value : null
      setSetting(
        settingBody ?? {
          installCapacity: asNumber(latest?.installcapacity),
          lossEnergy: asNumber(latest?.lossEnergy),
          lossEnergyTotal: asNumber(latest?.lossEnergyTotal),
          month: currentMonth(),
          priceEnergy: asNumber(latest?.priceEnergy),
          priceTotalClean: asNumber(latest?.priceTotalClean),
          siteUuid: site.siteUuid,
        }
      )

      const groups =
        stringResult.status === 'fulfilled' ? (stringResult.value.data ?? []) : []
      setStringGroups(
        groups.map((group) => ({
          ...group,
          itemList: [...(group.itemList ?? [])]
            .sort((a, b) => asNumber(b.pollute) - asNumber(a.pollute))
            .map((item) => ({
              ...item,
              stringPolluteLevel: stringPolluteLevelOf(item.pollute),
            })),
        }))
      )
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setDetailLoading(false)
      setStringLoading(false)
    }
  }

  /* ------------------------------------------------------------ 交互 */
  async function openSite(siteUuid: string, siteName: string, suggested?: boolean) {
    const site: SelectedSite = {
      siteName,
      siteUuid,
      suggested: recommendedSites.has(siteUuid) || suggested === true,
    }
    setSelectedSite(site)
    setSelectedKeys([siteUuid])
    setMode('site')
    setDetailTab('suggestion')
    await loadSiteDetail(site, detailStart, detailEnd)
  }

  function handleTreeSelect(node: RegionNode) {
    setNotice(null)
    if (node.isStation) {
      void openSite(node.key, node.title, node.suggestCount > 0)
      return
    }
    setMode('region')
    setSelectedSite(null)
    setSelectedKeys([node.key])
    setRegionName(node.title)
    const province = node.province || node.title
    const city = node.province && node.province !== node.title ? node.title : ''
    setRegionProvince(province)
    setRegionCity(city)
    void loadRegionReport(province, city, regionReportDate)
  }

  function handleTreeToggle(key: string) {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function handleTreeKeyword(next: string) {
    setTreeKeyword(next)
    const keyword = next.trim().toLowerCase()
    setExpandedKeys(new Set(collectExpandable(filterNodes(treeData, keyword))))
  }

  function handleRegionDateChange(next: string) {
    if (!next) return
    setRegionReportDate(next)
    if (regionProvince) void loadRegionReport(regionProvince, regionCity, next)
  }

  async function refreshAll() {
    setTreeKeyword('')
    setMode('region')
    setSelectedSite(null)
    setSelectedKeys([])
    setNotice(null)
    await Promise.all([
      loadTree(),
      regionProvince
        ? loadRegionReport(regionProvince, regionCity, regionReportDate)
        : Promise.resolve(),
    ])
    setNotice('刷新成功')
  }

  function handleExport() {
    setNotice('导出功能暂未开放（后端导出接口未接入）')
  }

  function applyDetailQuery() {
    if (!selectedSite) return
    if (!detailStart || !detailEnd) {
      setNotice('请选择日期范围')
      return
    }
    if (detailStart > detailEnd) {
      setNotice('开始日期不能晚于结束日期')
      return
    }
    if (detailEnd > YESTERDAY) {
      setNotice('结束日期不能晚于昨天')
      return
    }
    if (daysBetween(detailStart, detailEnd) >= 366) {
      setNotice('查询区间不能超过 366 天')
      return
    }
    setNotice(null)
    void loadSiteDetail(selectedSite, detailStart, detailEnd)
  }

  function resetDetailQuery() {
    setDetailStart(DETAIL_START)
    setDetailEnd(YESTERDAY)
    setNotice(null)
    if (selectedSite) void loadSiteDetail(selectedSite, DETAIL_START, YESTERDAY)
  }

  function applyHalfYear() {
    const start = HALF_YEAR_START()
    setDetailStart(start)
    setDetailEnd(YESTERDAY)
    setNotice(null)
    if (selectedSite) void loadSiteDetail(selectedSite, start, YESTERDAY)
  }

  function reloadCurrentSite() {
    if (selectedSite) void loadSiteDetail(selectedSite, detailStart, detailEnd)
  }

  /* ------------------------------------------------------------ 配置弹窗 */
  async function getSettingByMonth(siteUuid: string, month: string) {
    return request<CleaningSetting | null>(
      '/api/aofei-power-station/powerStationPollute/getSetting',
      { params: { month: `${month}-01`, siteUuid } }
    )
  }

  function openPriceModal(record?: CleaningDailyRow) {
    const siteUuid = record?.siteUuid ?? selectedSite?.siteUuid ?? ''
    if (!siteUuid) {
      setNotice('请先选择电站')
      return
    }
    setPriceSiteUuid(siteUuid)
    setPriceMonth(String(setting?.month ?? currentMonth()).slice(0, 7))
    setPriceEnergy(
      asNumber(record?.priceEnergy ?? setting?.priceEnergy).toFixed(2)
    )
    setPriceTotalClean(
      asNumber(record?.priceTotalClean ?? setting?.priceTotalClean).toFixed(2)
    )
    setPriceError(null)
    setPriceOpen(true)
  }

  async function handlePriceMonthChange(next: string) {
    setPriceMonth(next)
    if (!priceSiteUuid || !next) return
    try {
      const body = await getSettingByMonth(priceSiteUuid, next)
      setPriceEnergy(asNumber(body?.priceEnergy).toFixed(2))
      setPriceTotalClean(asNumber(body?.priceTotalClean).toFixed(2))
    } catch {
      setPriceError('获取该月份配置失败')
    }
  }

  async function savePriceSetting() {
    if (!priceSiteUuid) return
    if (!priceMonth) {
      setPriceError('请选择目标时间')
      return
    }
    const energy = Number(priceEnergy)
    if (!Number.isFinite(energy) || energy < 0) {
      setPriceError('请输入正确的度电单价')
      return
    }
    setPriceSaving(true)
    setPriceError(null)
    try {
      await request('/api/aofei-power-station/powerStationPollute/updateSetting', {
        body: {
          itemList: [
            {
              priceEnergy: energy,
              priceTotalClean: asNumber(priceTotalClean),
              siteUuid: priceSiteUuid,
            },
          ],
          month: `${priceMonth}-01`,
        },
        method: 'POST',
      })
      setPriceOpen(false)
      setNotice('提交成功')
      reloadCurrentSite()
    } catch (err) {
      setPriceError(errorMessage(err, '提交失败，请重试！'))
    } finally {
      setPriceSaving(false)
    }
  }

  function openCleanModal() {
    if (!selectedSite) return
    const capacity = asNumber(setting?.installCapacity)
    const total = asNumber(setting?.priceTotalClean)
    setCleanInstall(capacity.toFixed(2))
    setCleanTotal(total.toFixed(2))
    setCleanUnit((capacity > 0 ? total / capacity : 0).toFixed(2))
    setCleanError(null)
    setCleanOpen(true)
  }

  function handleCleanUnitChange(text: string) {
    const next = text.replace(/[^\d.]/g, '')
    setCleanUnit(next)
    const capacity = asNumber(cleanInstall)
    setCleanTotal((asNumber(next) * capacity).toFixed(2))
  }

  function handleCleanTotalChange(text: string) {
    const next = text.replace(/[^\d.]/g, '')
    setCleanTotal(next)
    const capacity = asNumber(cleanInstall)
    setCleanUnit((capacity > 0 ? asNumber(next) / capacity : 0).toFixed(2))
  }

  async function saveCleanSetting() {
    if (!selectedSite) return
    const total = Number(cleanTotal)
    if (!Number.isFinite(total) || total < 0) {
      setCleanError('请输入正确的清洗成本')
      return
    }
    setCleanSaving(true)
    setCleanError(null)
    try {
      await request('/api/aofei-power-station/powerStationPollute/updateSetting', {
        body: {
          itemList: [
            {
              priceEnergy: asNumber(setting?.priceEnergy),
              priceTotalClean: total,
              siteUuid: selectedSite.siteUuid,
            },
          ],
          month: `${currentMonth()}-01`,
        },
        method: 'POST',
      })
      setCleanOpen(false)
      setNotice('提交成功')
      reloadCurrentSite()
    } catch (err) {
      setCleanError(errorMessage(err, '提交失败，请重试！'))
    } finally {
      setCleanSaving(false)
    }
  }

  /* ------------------------------------------------------------ 地区内容 */
  const regionContent = (
    <>
      <CardBox px={24} py={14}>
        <XStack items="center" gap={8} flexWrap="wrap">
          <Text fontSize={14} color="$color" shrink={0}>
            日期：
          </Text>
          <YStack width={246} maxW="100%">
            <DateField value={regionReportDate} onChange={handleRegionDateChange} />
          </YStack>
        </XStack>
      </CardBox>

      <CardBox px={24} py={20} minH={420}>
        <XStack items="center" justify="space-between" gap={8} flexWrap="wrap" mb={4}>
          <XStack items="center" gap={2} minW={0}>
            <Text fontSize={18} fontWeight="600" color="$color" numberOfLines={1}>
              {regionDisplayName || '地区清洗建议'}
            </Text>
            <IconAction
              label="刷新"
              onPress={() =>
                void loadRegionReport(regionProvince, regionCity, regionReportDate)
              }
            >
              <RefreshIcon color={brandColor as string} size={15} />
            </IconAction>
          </XStack>
        </XStack>

        {regionName ? (
          <>
            <TableTabs
              tabs={[{ value: 'suggestion', label: '清洗建议' }]}
              value="suggestion"
              onChange={() => undefined}
            />

            {regionReportLoading ? <LoadingRow /> : null}

            <YStack gap={16} pt={12}>
              <Text fontSize={12} color="$gray9">
                该建议由 AI 生成，内容仅供参考
              </Text>

              <ReportPanel label title="清洗结论">
                <XStack items="baseline" gap={14} flexWrap="wrap">
                  <Text
                    fontSize={20}
                    fontWeight="600"
                    color={regionRecommended ? '$blue9' : '$green9'}
                  >
                    {regionRecommended ? '建议清洗' : '无需清洗'}
                  </Text>
                  <Text flex={1} minW={0} fontSize={14} color="$gray11">
                    {regionSummaryText}
                  </Text>
                </XStack>
                <ReportMetrics items={regionReportMetrics} />
              </ReportPanel>

              <ReportPanel title="综合诊断概要">
                {regionOutlineParagraphs.length > 0 ? (
                  <YStack gap={14}>
                    {regionOutlineParagraphs.map((paragraph, index) => (
                      <Text
                        key={index}
                        fontSize={14}
                        lineHeight={24}
                        color="$gray11"
                      >
                        {paragraph}
                      </Text>
                    ))}
                  </YStack>
                ) : (
                  <EmptyState text="暂无诊断概要" compact />
                )}
              </ReportPanel>

              <YStack gap={12}>
                <Text fontSize={16} fontWeight="600" color="$color">
                  {regionName}电站清洗建议列表
                </Text>
                <DataTable
                  columns={regionColumns}
                  rows={regionItems}
                  size="middle"
                  loading={regionReportLoading}
                  emptyText="暂无数据"
                  rowKey={(item, index) =>
                    String(item.siteId ?? `${item.siteName ?? 'site'}-${index}`)
                  }
                />
              </YStack>
            </YStack>
          </>
        ) : (
          <EmptyState text="请选择左侧省份或城市查看清洗建议" />
        )}
      </CardBox>
    </>
  )

  /* ------------------------------------------------------------ 电站内容 */
  const siteContent = selectedSite ? (
    <YStack width="100%" gap={0}>
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={resetDetailQuery}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={applyDetailQuery}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterRow label="日期">
          <XStack items="center" gap={8} flexWrap="wrap">
            <YStack width={150} maxW="100%">
              <DateField
                value={detailStart}
                onChange={setDetailStart}
                placeholder="开始日期"
              />
            </YStack>
            <Text fontSize={14} color="$gray10">
              至
            </Text>
            <YStack width={150} maxW="100%">
              <DateField
                value={detailEnd}
                onChange={setDetailEnd}
                placeholder="结束日期"
              />
            </YStack>
            <AppButton variant="link" size="sm" onPress={applyHalfYear}>
              近半年
            </AppButton>
          </XStack>
        </FilterRow>
      </FilterCard>

      <CardBox px={24} py={20} minH={420} gap={12}>
        <XStack
          items="center"
          justify="space-between"
          gap={8}
          flexWrap="wrap"
          mt={8}
        >
          <Text fontSize={18} fontWeight="600" color="$color" numberOfLines={1}>
            {selectedSite.siteName}
          </Text>
          <Text fontSize={14} color="$gray10">
            上次清洗时间：{latestDetailRow?.lastCleanTime ?? '-'}
          </Text>
        </XStack>

        {/* 配置条：度电单价 / 清洗成本 / 累计损失电费（参考页 config-bar） */}
        <XStack flexWrap="wrap" gap={8} items="center">
          <XStack
            items="center"
            gap={2}
            px={9}
            py={5}
            rounded={10}
            bg="$purple2"
            flexWrap="wrap"
          >
            <IconAction size="xs" label="度电单价配置" onPress={() => openPriceModal()}>
              <UiGlyph name="pencil" color={iconColor} size={13} />
            </IconAction>
            <Text fontSize={13} color="$color">
              度电单价
            </Text>
            <Text fontSize={13} fontWeight="600" color="$purple10">
              {formatMoney(setting?.priceEnergy)}元/kWh
            </Text>
          </XStack>

          <XStack
            items="center"
            gap={2}
            px={9}
            py={5}
            rounded={10}
            bg="$green5"
            flexWrap="wrap"
          >
            <IconAction size="xs" label="清洗成本配置" onPress={openCleanModal}>
              <UiGlyph name="pencil" color={iconColor} size={13} />
            </IconAction>
            <Text fontSize={13} color="$color">
              清洗单价
            </Text>
            <Text fontSize={13} fontWeight="600" color="$green9">
              {formatMoney(cleanUnitPrice)}元/kW
            </Text>
            <Text fontSize={13} color="$gray9">
              ×
            </Text>
            <Text fontSize={13} color="$color">
              装机容量
            </Text>
            <Text fontSize={13} fontWeight="600" color="$yellow10">
              {formatMoney(setting?.installCapacity)}kW
            </Text>
            <Text fontSize={13} color="$gray9">
              =
            </Text>
            <Text fontSize={13} color="$color">
              清洗成本
            </Text>
            <Text fontSize={13} fontWeight="600" color="$green9">
              {formatMoney(setting?.priceTotalClean)}元
            </Text>
          </XStack>

          {asNumber(latestDetailRow?.lossIncomeTotal) ? (
            <XStack
              items="center"
              gap={4}
              px={9}
              py={5}
              rounded={10}
              bg="$blue2"
              flexWrap="wrap"
            >
              <AlertCircleIcon color={brandColor as string} size={14} />
              <Text fontSize={13} color="$color">
                累计损失电费：
              </Text>
              <Text fontSize={13} fontWeight="600" color="$blue9">
                {formatMoney(latestDetailRow?.lossIncomeTotal)}元
              </Text>
            </XStack>
          ) : null}
        </XStack>

        <TableTabs tabs={DETAIL_TABS} value={detailTab} onChange={setDetailTab} />

        {detailTab === 'suggestion' ? (
          <YStack gap={16} pt={12}>
            <Text fontSize={12} color="$gray9">
              该建议由 AI 生成，内容仅供参考
            </Text>

            {detailLoading ? <LoadingRow /> : null}

            {siteReport ? (
              <>
                <ReportPanel label title="清洗结论">
                  <XStack
                    items="flex-start"
                    justify="space-between"
                    gap={14}
                    flexWrap="wrap"
                  >
                    <XStack
                      items="baseline"
                      gap={14}
                      flexWrap="wrap"
                      flex={1}
                      minW={0}
                    >
                      <Text
                        fontSize={20}
                        fontWeight="600"
                        color={siteRecommended ? '$blue9' : '$green9'}
                      >
                        {siteCleanDesc || '无需清洗'}
                      </Text>
                      <Text fontSize={14} color="$gray11">
                        {siteRemark}
                      </Text>
                    </XStack>
                    <YStack
                      minW={210}
                      px={16}
                      py={10}
                      items="center"
                      borderWidth={1}
                      borderColor="$borderColor"
                      rounded={8}
                    >
                      <Text fontSize={12} color="$gray9">
                        建议清洗日期
                      </Text>
                      <Text fontSize={14} fontWeight="600" color="$color" mt={6}>
                        {siteCleanDateText}
                      </Text>
                    </YStack>
                  </XStack>
                  <ReportMetrics items={siteReportMetrics} />
                </ReportPanel>

                <ReportPanel title="综合诊断概要">
                  {siteOutlineParagraphs.length > 0 ? (
                    <YStack gap={14}>
                      {siteOutlineParagraphs.map((paragraph, index) => (
                        <Text
                          key={index}
                          fontSize={14}
                          lineHeight={24}
                          color="$gray11"
                        >
                          {paragraph}
                        </Text>
                      ))}
                    </YStack>
                  ) : (
                    <EmptyState text="暂无诊断概要" compact />
                  )}
                </ReportPanel>

                <ReportPanel title="诊断详情">
                  {siteDiagnosisBlocks.length > 0 ? (
                    <ReportMarkdown blocks={siteDiagnosisBlocks} />
                  ) : (
                    <EmptyState text="暂无诊断详情" compact />
                  )}
                </ReportPanel>

                <ReportPanel title="综合评述">
                  {siteReview ? (
                    <Text fontSize={14} lineHeight={24} color="$gray11">
                      {siteReview}
                    </Text>
                  ) : (
                    <EmptyState text="暂无综合评述" compact />
                  )}
                </ReportPanel>
              </>
            ) : detailLoading ? null : (
              <EmptyState text="暂无清洗报告" />
            )}
          </YStack>
        ) : null}

        {detailTab === 'chart' ? (
          <YStack gap={12} pt={12}>
            <XStack items="center" justify="flex-end" gap={8} flexWrap="wrap">
              <AppButton
                size="sm"
                variant={detailChartMetric === 'loss' ? 'primary' : 'default'}
                onPress={() => setDetailChartMetric('loss')}
              >
                当日损失电费
              </AppButton>
              <AppButton
                size="sm"
                variant={detailChartMetric === 'generation' ? 'primary' : 'default'}
                onPress={() => setDetailChartMetric('generation')}
              >
                当日发电量
              </AppButton>
            </XStack>

            {detailLoading ? (
              <LoadingRow />
            ) : chartRows.length === 0 ? (
              <EmptyState text="暂无数据" />
            ) : (
              <>
                <SimpleAreaChart
                  categories={chartCategories}
                  height={300}
                  series={[
                    {
                      color: brandColor,
                      data: chartData,
                      name:
                        detailChartMetric === 'loss'
                          ? '当日损失电费 (元)'
                          : '当日发电量 (kWh)',
                    },
                  ]}
                />
                <SimpleAreaChart
                  categories={chartCategories}
                  height={180}
                  series={[
                    {
                      color: brandColor,
                      data: pollutionData,
                      name: '电站污染度 (%)',
                    },
                  ]}
                />
              </>
            )}
          </YStack>
        ) : null}

        {detailTab === 'table' ? (
          <YStack pt={12}>
            <DataTable
              columns={detailColumns}
              rows={detailRows}
              size="middle"
              loading={detailLoading}
              emptyText="暂无数据"
              rowKey={(row, index) => String(row.id || index)}
            />
          </YStack>
        ) : null}

        {detailTab === 'string' ? (
          <YStack pt={12}>
            {stringLoading ? (
              <LoadingRow />
            ) : stringGroups.length === 0 ? (
              <EmptyState text="暂无组串数据" />
            ) : (
              <StringGrid groups={stringGroups} />
            )}
          </YStack>
        ) : null}
      </CardBox>
    </YStack>
  ) : null

  /* ------------------------------------------------------------ 渲染 */
  return (
    <YStack width="100%" gap={16}>
      <PageBreadcrumb pageTitle="电站清洗分析" hideTitle />

      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}
      {notice ? (
        <Text fontSize={12} color="$green10">
          {notice}
        </Text>
      ) : null}

      <XStack
        width="100%"
        gap={16}
        items="flex-start"
        flexDirection={stacked ? 'column' : 'row'}
      >
        {/* 左栏：地区 / 电站树 */}
        <CardBox width={stacked ? '100%' : asideWidth} p={12} gap={10} shrink={0}>
          <XStack items="center" justify="space-between" gap={8}>
            <Text fontSize={18} fontWeight="600" color="$color">
              选择电站
            </Text>
            <XStack items="center" gap={2}>
              <IconAction label="导出光伏电站清洗分析列表" onPress={handleExport}>
                <ExportIcon color={iconColor} size={16} />
              </IconAction>
              <IconAction label="刷新" onPress={() => void refreshAll()}>
                <RefreshIcon color={iconColor} size={16} />
              </IconAction>
            </XStack>
          </XStack>

          <AppInput
            value={treeKeyword}
            onChangeText={handleTreeKeyword}
            placeholder="请输入查询"
            allowClear
            prefix={<SearchIcon color={iconColor} />}
          />

          <XStack
            px={10}
            py={5}
            rounded={4}
            bg="$yellow5"
            borderWidth={1}
            borderColor="$yellow9"
          >
            <Text fontSize={14} color="$yellow10">
              建议清洗的电站数量：
              <Text fontWeight="600" color="$yellow10">
                {recommendedTotal}
              </Text>
              {' 个'}
            </Text>
          </XStack>

          <ScrollView
            maxH={stacked ? 320 : treeMaxHeight}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {treeLoading ? (
              <XStack items="center" justify="center" py={24}>
                <Spinner size="small" color="$gray9" />
              </XStack>
            ) : visibleTree.length === 0 ? (
              <EmptyState text="暂无数据" compact />
            ) : (
              <TreeBranch
                depth={0}
                expandedKeys={expandedKeys}
                nodes={visibleTree}
                onSelect={handleTreeSelect}
                onToggle={handleTreeToggle}
                selectedKey={selectedKeys[0]}
              />
            )}
          </ScrollView>
        </CardBox>

        {/* 右栏：地区 / 电站详情 */}
        <YStack
          flex={1}
          minW={0}
          width={stacked ? '100%' : undefined}
          gap={16}
        >
          {mode === 'site' && selectedSite ? siteContent : regionContent}
        </YStack>
      </XStack>

      {/* 度电单价配置（参考页 Modal，接口与参数保持一致） */}
      <AppModal
        open={priceOpen}
        onClose={() => setPriceOpen(false)}
        title="度电单价配置"
        width={480}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setPriceOpen(false)}>
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={priceSaving}
              onPress={() => void savePriceSetting()}
            >
              确定
            </AppButton>
          </XStack>
        }
      >
        <FormItem label="月份" required>
          <YStack width="100%">
            <DateField
              mode="month"
              value={priceMonth}
              onChange={(next) => void handlePriceMonthChange(next)}
            />
          </YStack>
        </FormItem>
        <FormItem label="度电单价" required>
          <AppInput
            value={priceEnergy}
            onChangeText={(text) => setPriceEnergy(text.replace(/[^\d.]/g, ''))}
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={12} color="$gray9">
                元/kWh
              </Text>
            }
          />
        </FormItem>
        {priceError ? (
          <Text fontSize={12} color="$red10">
            {priceError}
          </Text>
        ) : null}
      </AppModal>

      {/* 清洗成本配置（参考页 Modal） */}
      <AppModal
        open={cleanOpen}
        onClose={() => setCleanOpen(false)}
        title="清洗成本配置"
        width={480}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setCleanOpen(false)}>
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={cleanSaving}
              onPress={() => void saveCleanSetting()}
            >
              确定
            </AppButton>
          </XStack>
        }
      >
        <FormItem label="清洗单价" required>
          <AppInput
            value={cleanUnit}
            onChangeText={handleCleanUnitChange}
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={12} color="$gray9">
                元/kW
              </Text>
            }
          />
        </FormItem>
        <FormItem label="装机容量">
          <AppInput
            value={cleanInstall}
            disabled
            suffix={
              <Text fontSize={12} color="$gray9">
                kW
              </Text>
            }
          />
        </FormItem>
        <FormItem label="清洗成本" required>
          <AppInput
            value={cleanTotal}
            onChangeText={handleCleanTotalChange}
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={12} color="$gray9">
                元
              </Text>
            }
          />
        </FormItem>
        {cleanError ? (
          <Text fontSize={12} color="$red10">
            {cleanError}
          </Text>
        ) : null}
      </AppModal>
    </YStack>
  )
}
