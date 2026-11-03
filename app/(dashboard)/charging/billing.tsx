import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFocusEffect, useRouter } from 'expo-router'
import { Platform, type DimensionValue } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { AppSelect } from '@/components/form/Select'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { DateField } from '@/components/kit/DateField'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import {
  CardBox,
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
} from '@/components/kit/TableShell'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import {
  deleteBill,
  getBillPage,
  getBillPdf,
  pushBill,
  queryAllBills,
  reSignBill,
  systemConfirmBill,
  type BillRow,
} from '@/lib/api/charging'
import {
  querySettlementOrganizations,
  querySiteOptions,
  type AgingOption,
} from '@/lib/api/charging-aging'
import { zipBlobs } from '@/lib/zip'

/**
 * 营账 · 电费账单
 *
 * 对照 aofeine-yz `src/views/power-station/charge/billing.vue`；「生成电费账单」
 * 与线上原站一致，跳到独立路由 `/charging/billing-generate`
 * （原站 `https://public.aofeine.com/Charge/billing/generate/:id`）：
 *
 *   Page(电费账单, extra=[生成电费账单(primary) · 一键下载])
 *   ├─ 筛选行：结算组织 / 电站 / 月份区间 / 状态 / 合同约定超时 (+ 刷新)
 *   ├─ 电费账单卡片栅格（1 / 2 / 3 列，参考页 `grid-cols-1 lg:2 xl:3`）
 *   │   ├─ 卡片头：账单名称 + 月份 + 状态（参考页为右上角状态缎带）
 *   │   ├─ 卡片体：尖值/峰值/平值/谷值电费、客户确认人、确认时间、实缴电费
 *   │   └─ 卡片底：查看 / 下载 / 删除 /（待确认→提醒客户确认｜已驳回→重新签）
 *   ├─ 空态：暂无电费账单 + 重置筛选
 *   ├─ 分页：第 x-y 条/总共 n 条 + 页码 + 每页 9/18/27 条
 *   └─ 账单详情弹窗（Descriptions 2 列 + 查看详情/系统确认/重新签/提醒客户确认）
 *
 * 与参考页的差异（其余结构与文案逐项对齐）：
 * - 参考页筛选项变化即自动查询、无「查询/重置」按钮；本项目列表页统一走
 *   `FilterCard` 的「重置 · 查询」，所以筛选先落草稿、点「查询」才生效。
 * - 参考页卡片右下角是圆形图标按钮（Eye / Download / Trash2），kit 没有图标
 *   按钮，改用文字链式按钮；「提醒客户确认 / 重新签」保持 primary 实心按钮。
 * - 参考页「一键下载」优先取官方 PDF 并打成 zip，失败时用 html2canvas + jsPDF
 *   本地渲染兜底；本项目没有 PDF 渲染库，接口失败只提示错误。zip 由
 *   `lib/zip.ts`（无依赖 store 模式）生成，下载走浏览器 `a[download]`，原生端
 *   无文件落盘能力，统一提示改用 Web 端。
 * - 参考页的「合同约定超时」筛选参数照发（`hasStipulation7DayConfirmation`），
 *   但 2026-11-02 实测后端忽略该条件（true/false 均返回全部 26 条），列表里的
 *   超时状态按 `hasStipulation7DayConfirmation` → `createTime + 7 天` 推导。
 * - 结算组织字典接口（`charging/selectAllSettlementOrgan`）偶发 500，下拉可能
 *   为空，但只影响筛选，不再阻塞生成流程（生成页按月拉电站，不依赖该字典）。
 */

const PAGE_SIZE = 9
const PAGE_SIZE_OPTIONS = [9, 18, 27]
/** 卡片栅格间距（与 `energy.tsx` 的栅格节奏一致）。 */
const CARD_GRID_GAP = 20
/** 卡片最小宽度：再窄就退一列，否则字段会被压成省略号。 */
const CARD_MIN_WIDTH = 340
const CARD_PADDING_X = 16
const FIELD_GAP = 16
/** 卡宽 ≥ 该值才把 4 个电费字段排成两列，否则单列铺满。 */
const FIELD_TWO_COLUMN_MIN_WIDTH = 300
/** 合同约定 7 日确认的判定窗口 */
const CONFIRM_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000

/** 参考页 Segmented 选项：全部 / 待确认 / 已确认 / 已驳回 */
const STATUS_OPTIONS = [
  { label: '全部', value: '' },
  { label: '待确认', value: 'A_ToBeConfirmed' },
  { label: '已确认', value: 'B_Unpaid' },
  { label: '已驳回', value: 'D_Rejection' },
]

/** 参考页 timeoutOptions：全部 / 是 / 否 */
const TIMEOUT_OPTIONS = [
  { label: '全部', value: '' },
  { label: '是', value: '是' },
  { label: '否', value: '否' },
]

const STATUS_LABELS: Record<string, string> = {
  A_ToBeConfirmed: '待确认',
  B_Unpaid: '已确认',
  C_HasPay: '已确认',
  D_Rejection: '已驳回',
}

/** 筛选草稿：`status` 直接存接口枚举（A_ToBeConfirmed / B_Unpaid / D_Rejection） */
type BillFilters = {
  monthEnd: string
  monthStart: string
  organization: string
  station: string
  status: string
  timeout: string
}

const EMPTY_FILTERS: BillFilters = {
  monthEnd: '',
  monthStart: '',
  organization: '',
  station: '',
  status: '',
  timeout: '',
}

/** 参考页 `buildBillQuery`：筛选条件 → 接口请求体 */
function toQuery(filters: BillFilters) {
  return {
    billingState: filters.status || undefined,
    endTime: filters.monthEnd || undefined,
    hasStipulation7DayConfirmation:
      filters.timeout === '是' ? true : filters.timeout === '否' ? false : undefined,
    organUuid: filters.organization || undefined,
    siteUuid: filters.station ? [filters.station] : undefined,
    startTime: filters.monthStart || undefined,
  }
}

type Notice = { text: string; tone: 'error' | 'info' | 'success' | 'warning' }

const NOTICE_TITLES: Record<Notice['tone'], string> = {
  error: '操作失败',
  info: '提示',
  success: '操作成功',
  warning: '提示',
}

const UNAVAILABLE_DOWNLOAD = '当前平台不支持下载，请在 Web 端使用'

type ChargeKind = 'Flat' | 'Peak' | 'Tip' | 'Valley'

const DISCOUNT_KEY = {
  Flat: 'discountChargeFlat',
  Peak: 'discountChargePeak',
  Tip: 'discountChargeTip',
  Valley: 'discountChargeValley',
} as const

const ELECTRICITY_KEY = {
  Flat: 'electricityChargeFlat',
  Peak: 'electricityChargePeak',
  Tip: 'electricityChargeTip',
  Valley: 'electricityChargeValley',
} as const

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function money(value: unknown) {
  const parsed = Number(value)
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

/** 统一成 YYYY-MM（接口统计月份可能是 2026-10 / 2026年10月01日-…） */
function normalizeMonth(value: unknown) {
  const text = String(value ?? '')
  const matched = /(\d{4})\D{0,2}(\d{1,2})/.exec(text)
  if (!matched?.[1] || !matched[2]) return ''
  return `${matched[1]}-${matched[2].padStart(2, '0')}`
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

/** 参考页 mapBill：优先取优惠后金额（discountCharge*），缺失再退回 electricityCharge* */
function chargeOf(row: BillRow, kind: ChargeKind) {
  const value = row[DISCOUNT_KEY[kind]] ?? row[ELECTRICITY_KEY[kind]]
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** 参考页 `bill.total ?? tip + peak + flat + valley` */
function totalOf(row: BillRow) {
  const explicit = row.discountChargeSum ?? row.actualCharge ?? row.electricityCharge
  if (explicit !== null && explicit !== undefined) {
    const parsed = Number(explicit)
    if (Number.isFinite(parsed)) return parsed
  }
  return (
    chargeOf(row, 'Tip') +
    chargeOf(row, 'Peak') +
    chargeOf(row, 'Flat') +
    chargeOf(row, 'Valley')
  )
}

/** 列表接口的客户确认时间是 `confirmationtime`，其它字段名只在部分数据里出现 */
function confirmTimeOf(row: BillRow) {
  return display(row.confirmationtime ?? row.confirmTime ?? row.checkTime)
}

/** 参考页 resolveTimeout：接口标志位优先，缺失则按建单时间 + 7 天推导 */
function timeoutOf(row: BillRow): '否' | '是' {
  const flag = row.hasStipulation7DayConfirmation
  if (typeof flag === 'boolean') return flag ? '是' : '否'
  if (flag === 1 || flag === '1' || flag === 'true') return '是'
  if (flag === 0 || flag === '0' || flag === 'false') return '否'
  const created = parseDateTime(display(row.createTime, ''))
  if (!created) return '否'
  return created.getTime() + CONFIRM_TIMEOUT_MS < Date.now() ? '是' : '否'
}

/** 解析 `YYYY-MM-DD HH:mm:ss`（原生端 new Date 不认这种格式，手动拆） */
function parseDateTime(text: string) {
  const matched =
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/.exec(text)
  if (!matched) return null
  const date = new Date(
    Number(matched[1]),
    Number(matched[2]) - 1,
    Number(matched[3]),
    Number(matched[4] ?? 0),
    Number(matched[5] ?? 0),
    Number(matched[6] ?? 0)
  )
  return Number.isNaN(date.getTime()) ? null : date
}

/** 参考页 `bill.station`：账单名优先，缺失用电站名 */
function stationOf(row: BillRow) {
  return display(row.billingName ?? row.siteName)
}

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

/** 参考页 `dayjs().format('YYYYMMDDHHmm')` */
function timestamp(date = new Date()) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}${pad2(
    date.getHours()
  )}${pad2(date.getMinutes())}`
}

/** 参考页 safeFilename()：去掉文件系统非法字符 */
function safeFilename(value: string) {
  return value.replace(/[\\/:*?"<>|]/g, '-').trim() || '电费账单'
}

/** 浏览器下载 Blob（仅 Web 端调用，调用前已判断平台） */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}

/* -------------------------------------------------------------------------- */
/* 卡片                                                                       */
/* -------------------------------------------------------------------------- */

type BillFieldProps = {
  label: string
  value: string
  /** 像素宽度：由卡片实测宽度算出，避免百分比把时间字段压成省略号。 */
  width?: DimensionValue
}

/** 卡片内的一行「标签：值」，参考页 `grid grid-cols-2` 的单元格 */
function BillField({ label, value, width }: BillFieldProps) {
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
        color="$color"
        numberOfLines={1}
      >
        {value}
      </Text>
    </XStack>
  )
}

type BillCardProps = {
  downloading: boolean
  onDelete: () => void
  onDownload: () => void
  onRemind: () => void
  onReSign: () => void
  onView: () => void
  row: BillRow
  /** 卡片像素宽度（由栅格实测宽度算出）。 */
  width?: number
}

/** 参考页账单卡片：状态缎带 → 卡片头 Tag（缎带用硬编码 hex，改用 kit Tag） */
function BillCard({
  downloading,
  onDelete,
  onDownload,
  onRemind,
  onReSign,
  onView,
  row,
  width,
}: BillCardProps) {
  // 首帧还没量到宽度时按单列渲染，量到之后再决定是否两列。
  const fieldColumns = width != null && width >= FIELD_TWO_COLUMN_MIN_WIDTH ? 2 : 1
  // 减掉左右边框 2 + 内边距 32，取整避免半像素把第二列挤到下一行。
  const fieldWidth =
    width != null
      ? Math.floor(
          (width - 2 - CARD_PADDING_X * 2 - FIELD_GAP * (fieldColumns - 1)) / fieldColumns
        )
      : undefined
  const status = display(row.billStatus, '')

  return (
    <CardBox width={width ?? '100%'} overflow="hidden">
      <XStack
        px={CARD_PADDING_X}
        py={12}
        items="flex-start"
        justify="space-between"
        gap={10}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        {/* 账单名较长，允许两行，保证不因为一行省略而看不出是哪张账单 */}
        <Text
          flex={1}
          minW={0}
          fontSize={16}
          lineHeight={22}
          fontWeight="600"
          color="$color"
          numberOfLines={2}
        >
          {stationOf(row)}
        </Text>
        <XStack items="center" gap={8} shrink={0} pt={2}>
          <Text fontSize={13} color="$gray10">
            {formatMonth(row.statisticalTime)}
          </Text>
          <Tag variant={statusVariant(row.billStatus)}>{statusLabel(row.billStatus)}</Tag>
        </XStack>
      </XStack>

      {/*
       * 只能 `grow={1}` + `flexBasis: auto`：写成 `flex={1}` 会得到
       * `flex-basis: 0`，而卡片高度由内容决定，Yoga 量出 0 高，字段区和
       * 「实缴电费」整段被 CardBox 的 overflow hidden 裁掉（只剩两行字段）。
       */}
      <YStack
        grow={1}
        style={{ flexBasis: 'auto' }}
        px={CARD_PADDING_X}
        pt={12}
        pb={12}
        gap={10}
      >
        <XStack flexWrap="wrap" columnGap={FIELD_GAP} rowGap={8}>
          <BillField
            width={fieldWidth}
            label="尖值电费"
            value={`${money(chargeOf(row, 'Tip'))}元`}
          />
          <BillField
            width={fieldWidth}
            label="峰值电费"
            value={`${money(chargeOf(row, 'Peak'))}元`}
          />
          <BillField
            width={fieldWidth}
            label="平值电费"
            value={`${money(chargeOf(row, 'Flat'))}元`}
          />
          <BillField
            width={fieldWidth}
            label="谷值电费"
            value={`${money(chargeOf(row, 'Valley'))}元`}
          />
        </XStack>

        {/* 确认人 / 确认时间各占整行：日期时间在窄卡里放不进半列 */}
        <YStack gap={6}>
          <BillField label="客户确认人" value={display(row.customerconfirmername)} />
          <BillField label="确认时间" value={confirmTimeOf(row)} />
        </YStack>

        {/* 参考页 `mt-auto`：同一行卡片被拉齐后，金额贴卡片底部 */}
        <XStack
          width="100%"
          items="baseline"
          justify="flex-end"
          gap={4}
          style={{ marginTop: 'auto' }}
        >
          <Text fontSize={13} color="$gray10">
            实缴电费：
          </Text>
          <Text fontSize={22} lineHeight={28} fontWeight="600" color="$color">
            {money(totalOf(row))}
          </Text>
          <Text fontSize={12} color="$gray10">
            元
          </Text>
        </XStack>
      </YStack>

      <XStack
        width="100%"
        px={CARD_PADDING_X}
        py={8}
        minH={48}
        items="center"
        justify="flex-end"
        gap={6}
        flexWrap="wrap"
        borderTopWidth={1}
        borderColor="$borderColor"
        bg="$gray1"
      >
        <AppButton size="xs" variant="link" onPress={onView}>
          查看
        </AppButton>
        <AppButton size="xs" variant="link" loading={downloading} onPress={onDownload}>
          下载
        </AppButton>
        <AppButton size="xs" variant="link" danger onPress={onDelete}>
          删除
        </AppButton>
        {status === 'A_ToBeConfirmed' ? (
          <AppButton size="xs" variant="primary" onPress={onRemind}>
            提醒客户确认
          </AppButton>
        ) : null}
        {status === 'D_Rejection' ? (
          <AppButton size="xs" variant="primary" onPress={onReSign}>
            重新签
          </AppButton>
        ) : null}
      </XStack>
    </CardBox>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                       */
/* -------------------------------------------------------------------------- */

type PendingKind = 'delete' | 'remind' | 'reSign' | 'systemConfirm'

type PendingAction = { kind: PendingKind; row: BillRow }

const PENDING_TITLES: Record<PendingKind, string> = {
  delete: '删除确认',
  remind: '提醒客户确认',
  reSign: '账单重签',
  systemConfirm: '系统确认账单',
}

const PENDING_CONFIRM_TEXT: Record<PendingKind, string> = {
  delete: '删除',
  remind: '发送提醒',
  reSign: '重新签',
  systemConfirm: '系统确认',
}

const PENDING_SUCCESS: Record<PendingKind, string> = {
  delete: '删除成功',
  remind: '已发送账单确认提醒',
  reSign: '已重新发起签字',
  systemConfirm: '系统确认成功',
}

/** 参考页 Modal.confirm 的文案 */
function pendingMessage({ kind, row }: PendingAction) {
  const station = stationOf(row)
  const month = formatMonth(row.statisticalTime)
  switch (kind) {
    case 'delete':
      return `确认删除【${station}】${month} 的电费账单吗？删除后不可恢复。`
    case 'remind':
      return `确定提醒【${station}】确认 ${month} 的电费账单吗？`
    case 'reSign':
      return `确定对【${station}】${month} 的电费账单重新发起客户签字吗？`
    default:
      return `合同约定 7 日确认已超时，确定由系统确认【${station}】${month} 的电费账单吗？`
  }
}

function BillingContent() {
  const router = useRouter()
  const { isPhone, isTablet } = useBreakpoints()

  // 卡片栅格：手机单列；桌面按实测宽度放 1 / 2 / 3 列，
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

  const [rows, setRows] = useState<BillRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [filters, setFilters] = useState<BillFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<BillFilters>(EMPTY_FILTERS)
  const [organizationOptions, setOrganizationOptions] = useState<AgingOption[]>([])
  const [siteOptions, setSiteOptions] = useState<AgingOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)

  const [viewRow, setViewRow] = useState<BillRow | null>(null)
  const [downloadingId, setDownloadingId] = useState<null | string>(null)
  const [downloadingAll, setDownloadingAll] = useState(false)
  const [pending, setPending] = useState<null | PendingAction>(null)
  const [pendingBusy, setPendingBusy] = useState(false)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextFilters: BillFilters, options?: { append?: boolean }) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getBillPage({
          ...toQuery(nextFilters),
          current: nextPage,
          pageSize: nextSize,
        })
        const list = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...list])
        else setRows(list)
        setTotal(body.total ?? 0)
        setPage(nextPage)
        setPageSize(nextSize)
        return true
      } catch (err) {
        // 保留空列表，避免把上一屏数据误读成当前筛选结果
        setRows([])
        setTotal(0)
        setError(err instanceof Error ? err.message : '加载失败')
        return false
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, PAGE_SIZE, EMPTY_FILTERS)
  }, [load])

  // 从「生成电费账单」向导返回时重查一次：向导会在后台新建账单，
  // 用浏览器后退回来时不能还显示旧列表（首次聚焦由上面的 mount 请求负责）。
  const focusedOnce = useRef(false)
  const queryState = useRef({ applied, page, pageSize })
  queryState.current = { applied, page, pageSize }
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnce.current) {
        focusedOnce.current = true
        return
      }
      const current = queryState.current
      void load(current.page, current.pageSize, current.applied)
    }, [load])
  )

  // 结算组织 / 电站下拉字典（营账字典接口，与账龄统计共用）
  useEffect(() => {
    let cancelled = false
    void Promise.all([
      querySettlementOrganizations().catch(() => [] as AgingOption[]),
      querySiteOptions().catch(() => [] as AgingOption[]),
    ]).then(([organizations, sites]) => {
      if (cancelled) return
      setOrganizationOptions(organizations)
      setSiteOptions(sites)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  /** 详情弹窗「结算组织」：参考页取当前筛选组织，否则默认第一个组织 */
  const organizationLabel = useMemo(() => {
    const selected = organizationOptions.find(
      (option) => option.value === applied.organization
    )
    return selected?.label ?? organizationOptions[0]?.label ?? '-'
  }, [applied.organization, organizationOptions])

  const updateFilter = <K extends keyof BillFilters>(key: K, value: BillFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  const handleSearch = () => {
    setApplied(filters)
    void load(1, pageSize, filters)
  }

  const resetFilters = () => {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setNotice(null)
    void load(1, pageSize, EMPTY_FILTERS)
  }

  const handleRefresh = async () => {
    const ok = await load(page, pageSize, applied)
    if (ok) setNotice({ text: '刷新成功', tone: 'success' })
  }

  const openDetailPage = (row: BillRow) => {
    setViewRow(null)
    router.push({
      pathname: '/charging/billing-detail',
      params: { id: row.id },
    } as any)
  }

  /* ------------------------------ 行操作：下载 ------------------------------ */

  const downloadBill = async (row: BillRow) => {
    if (Platform.OS !== 'web') {
      setNotice({ text: UNAVAILABLE_DOWNLOAD, tone: 'warning' })
      return
    }
    if (downloadingId) return
    setDownloadingId(row.id)
    try {
      const blob = await getBillPdf(row.id)
      saveBlob(
        blob,
        `${safeFilename(`${stationOf(row)}-${normalizeMonth(row.statisticalTime)}-节能电费账单`)}.pdf`
      )
      setNotice({
        text: `已开始下载【${stationOf(row)}】${formatMonth(row.statisticalTime)} 的电费账单`,
        tone: 'success',
      })
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'PDF 下载失败',
        tone: 'error',
      })
    } finally {
      setDownloadingId(null)
    }
  }

  /* ------------------------------ 一键下载 ------------------------------ */

  const handleDownloadAll = async () => {
    if (downloadingAll) return
    if (Platform.OS !== 'web') {
      setNotice({ text: UNAVAILABLE_DOWNLOAD, tone: 'warning' })
      return
    }
    setDownloadingAll(true)
    setNotice({ text: '正在获取电费账单…', tone: 'info' })
    try {
      const bills = await queryAllBills(toQuery(applied))
      if (bills.length === 0) {
        setNotice({ text: '当前筛选条件下没有可下载的电费账单', tone: 'warning' })
        return
      }
      const files: Array<{ blob: Blob; filename: string }> = []
      for (const [index, bill] of bills.entries()) {
        setNotice({
          text: `正在获取电费账单（${index + 1}/${bills.length}）…`,
          tone: 'info',
        })
        try {
          const blob = await getBillPdf(bill.id)
          files.push({
            blob,
            filename: `${safeFilename(
              `${stationOf(bill)}-${normalizeMonth(bill.statisticalTime)}-节能电费账单-${index + 1}`
            )}.pdf`,
          })
        } catch {
          // 单条失败不阻断其它账单，与参考页一致
        }
      }
      if (files.length === 0) {
        setNotice({ text: '电费账单 PDF 获取失败，请稍后重试', tone: 'error' })
        return
      }
      const zip = await zipBlobs(files)
      saveBlob(zip, `节能电费账单-${timestamp()}.zip`)
      setNotice({ text: `已下载 ${files.length} 份电费账单`, tone: 'success' })
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : '一键下载失败',
        tone: 'error',
      })
    } finally {
      setDownloadingAll(false)
    }
  }

  /* ------------------------------ 确认类操作 ------------------------------ */

  const runPending = async () => {
    if (!pending || pendingBusy) return
    setPendingBusy(true)
    try {
      const { kind, row } = pending
      if (kind === 'delete') {
        await deleteBill(row.id)
      } else if (kind === 'remind') {
        await pushBill(row.id)
      } else if (kind === 'reSign') {
        await reSignBill({
          siteUuid: row.siteUuid,
          statisticalTime: normalizeMonth(row.statisticalTime),
        })
      } else {
        await systemConfirmBill({
          siteUuid: row.siteUuid,
          statisticalTime: normalizeMonth(row.statisticalTime),
        })
      }
      setNotice({
        text:
          kind === 'remind'
            ? `已提醒【${stationOf(row)}】确认 ${formatMonth(row.statisticalTime)} 的电费账单`
            : PENDING_SUCCESS[kind],
        tone: 'success',
      })
      if (kind === 'systemConfirm') setViewRow(null)
      setPending(null)
      await load(page, pageSize, applied)
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : '操作失败',
        tone: 'error',
      })
      setPending(null)
    } finally {
      setPendingBusy(false)
    }
  }

  /* ------------------------------ 生成电费账单 ------------------------------ */

  /** 原站右上角「生成电费账单」是独立路由 `/Charge/billing/generate/:id`，本项目同构 */
  const openGenerate = () => {
    router.push('/charging/billing-generate')
  }

  /* ------------------------------ 详情弹窗 ------------------------------ */

  /** 参考页详情弹窗：`a-descriptions bordered :column="2" size="small"` */
  const detailItems = (row: BillRow | null): DescriptionItem[] => {
    if (!row) return []
    const items: DescriptionItem[] = [
      { label: '电站', value: stationOf(row), span: 2 },
      { label: '结算组织', value: organizationLabel, span: 2 },
      { label: '月份', value: formatMonth(row.statisticalTime) },
      {
        label: '状态',
        value: (
          <XStack>
            <Tag variant={statusVariant(row.billStatus)}>{statusLabel(row.billStatus)}</Tag>
          </XStack>
        ),
      },
      { label: '尖值电费', value: `${money(chargeOf(row, 'Tip'))} 元` },
      { label: '峰值电费', value: `${money(chargeOf(row, 'Peak'))} 元` },
      { label: '平值电费', value: `${money(chargeOf(row, 'Flat'))} 元` },
      { label: '谷值电费', value: `${money(chargeOf(row, 'Valley'))} 元` },
      { label: '客户确认人', value: display(row.customerconfirmername) },
      { label: '确认时间', value: confirmTimeOf(row) },
      { label: '合同约定超时', value: timeoutOf(row) },
      {
        label: '实缴电费',
        value: (
          <Text fontSize={13} fontWeight="600" color="$color">
            {money(totalOf(row))} 元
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

  const viewStatus = display(viewRow?.billStatus, '')
  const viewTimeout = viewRow ? timeoutOf(viewRow) : '否'

  return (
    <PageShell
      title="电费账单"
      extra={
        <>
          <AppButton variant="primary" onPress={openGenerate}>
            生成电费账单
          </AppButton>
          <AppButton
            variant="default"
            loading={downloadingAll}
            onPress={() => void handleDownloadAll()}
          >
            一键下载
          </AppButton>
        </>
      }
    >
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
        <FilterGrid>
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
              <Text fontSize={13} color="$gray10" shrink={0}>
                至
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

          <FilterRow label="状态">
            <XStack flex={1} minW={0} gap={8} flexWrap="wrap">
              {STATUS_OPTIONS.map((option) => {
                const active = filters.status === option.value
                return (
                  <AppButton
                    key={option.value || 'all'}
                    size="sm"
                    variant={active ? 'primary' : 'default'}
                    onPress={() => updateFilter('status', option.value)}
                  >
                    {option.label}
                  </AppButton>
                )
              })}
            </XStack>
          </FilterRow>

          <FilterRow label="合同约定超时">
            <XStack flex={1} minW={0} gap={8} flexWrap="wrap" items="center">
              {TIMEOUT_OPTIONS.map((option) => {
                const active = filters.timeout === option.value
                return (
                  <AppButton
                    key={option.value || 'all'}
                    size="sm"
                    variant={active ? 'primary' : 'default'}
                    onPress={() => updateFilter('timeout', option.value)}
                  >
                    {option.label}
                  </AppButton>
                )
              })}
              <AppButton
                size="sm"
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
          variant={notice.tone}
          title={NOTICE_TITLES[notice.tone]}
          message={notice.text}
        />
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => void load(page, pageSize, filters)} /> : null}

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
          rowGap={CARD_GRID_GAP}
          columnGap={CARD_GRID_GAP}
          items="stretch"
          onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
        >
          {rows.map((row) => (
            <BillCard
              key={row.id}
              row={row}
              width={cardWidth}
              downloading={downloadingId === row.id}
              onView={() => setViewRow(row)}
              onDownload={() => void downloadBill(row)}
              onDelete={() => setPending({ kind: 'delete', row })}
              onRemind={() => setPending({ kind: 'remind', row })}
              onReSign={() => setPending({ kind: 'reSign', row })}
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
          onLoadMore={() => void load(page + 1, pageSize, applied, { append: true })}
          loadedCount={rows.length}
          onPageChange={(next) => void load(next, pageSize, applied)}
          onPageSizeChange={(size) => {
            if (size !== pageSize) void load(1, size, applied)
          }}
        />
      ) : null}

      {/* 详情弹窗：字段与底部按钮同参考页 */}
      <AppModal
        open={viewRow !== null}
        title={viewRow ? `${stationOf(viewRow)} - 电费账单` : '电费账单详情'}
        width={720}
        onClose={() => setViewRow(null)}
        footer={
          <>
            <AppButton size="sm" variant="default" onPress={() => setViewRow(null)}>
              关闭
            </AppButton>
            <AppButton
              size="sm"
              variant="default"
              disabled={viewRow === null}
              onPress={() => {
                if (viewRow) openDetailPage(viewRow)
              }}
            >
              查看详情
            </AppButton>
            {viewStatus === 'A_ToBeConfirmed' && viewTimeout === '是' ? (
              <AppButton
                size="sm"
                variant="default"
                disabled={viewRow === null}
                onPress={() => {
                  if (viewRow) setPending({ kind: 'systemConfirm', row: viewRow })
                }}
              >
                系统确认
              </AppButton>
            ) : null}
            {viewStatus === 'D_Rejection' ? (
              <AppButton
                size="sm"
                variant="default"
                disabled={viewRow === null}
                onPress={() => {
                  if (viewRow) setPending({ kind: 'reSign', row: viewRow })
                }}
              >
                重新签
              </AppButton>
            ) : null}
            {viewStatus === 'A_ToBeConfirmed' ? (
              <AppButton
                size="sm"
                variant="primary"
                disabled={viewRow === null}
                onPress={() => {
                  if (viewRow) setPending({ kind: 'remind', row: viewRow })
                }}
              >
                提醒客户确认
              </AppButton>
            ) : null}
          </>
        }
      >
        <Descriptions items={detailItems(viewRow)} columns={2} bordered size="sm" />
      </AppModal>

      <ConfirmModal
        open={pending !== null}
        title={pending ? PENDING_TITLES[pending.kind] : ''}
        message={pending ? pendingMessage(pending) : ''}
        confirmText={pending ? PENDING_CONFIRM_TEXT[pending.kind] : '确定'}
        danger={pending?.kind === 'delete'}
        onCancel={() => {
          if (!pendingBusy) setPending(null)
        }}
        onConfirm={() => void runPending()}
      />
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
