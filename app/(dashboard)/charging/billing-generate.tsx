import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react-native'
import { ScrollView, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { PlatformGate } from '@/components/PlatformGate'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { Steps } from '@/components/kit/Steps'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import {
  generateBills,
  generateEnergyConfirmation,
  queryBillGenerateSites,
  queryBillPriceConfiguration,
  queryEnergySavingList,
  type BillEnergySaving,
  type BillPriceConfigRow,
  type BillSiteOption,
  type GeneratedBillRow,
} from '@/lib/api/charging'
import { gray, success } from '@/theme/colors'

/**
 * 营账 · 生成电费账单（四步向导）
 *
 * 直接对照原站 `https://public.aofeine.com/Charge/billing/generate/:id`
 * （umi 打包的 `p__Charge__billing__generate__index` chunk）逐段还原：
 *
 *   Page(生成电费账单)
 *   ├─ 步骤卡：a-steps 四步（选择电站 / 节能量确认 / 参数确认 / 生成账单）
 *   ├─ 内容卡
 *   │   ├─ 步骤 0：说明文案 + 统计月份（默认上个月，不可选未来）+ 电站穿梭框
 *   │   │   （未选择电站 / 已选择电站，各带搜索、全选、15 条/页分页、双向移动）
 *   │   ├─ 步骤 1：节能量确认表格（电站名称 / 状态 / 操作：预览·快速核对·快速生成）
 *   │   ├─ 步骤 2：电价信息表格（电站名称 / 优惠方式 / 优惠折扣(%) /
 *   │   │   是否包含银行转账手续费 / 是否去除政府性基金及附加费用 / 是否执行尖峰电价）
 *   │   └─ 步骤 3：绿色对勾 + 「已成功创建 N 个账单」+ 账单结果表格
 *   └─ 底部操作条：上一步 / 下一步 / 生成账单 / 完成（右对齐）
 *
 * 接口（2026-11-02 抓包实测，与原站完全一致）：
 * - `GET  billing/selectSite?statisticsMonth=YYYY-MM` → 可生成账单的电站
 *   （已生成当月账单的电站不在列表里）
 * - `POST billing/energySaving {siteUuid:[uuid], statisticalTime}` → 确认单状态
 * - `POST energyConfirmation/generatingEnergy {ifinsert, siteUuid, statisticalMonth}`
 * - `POST billing/getPriceConfiguration {siteUuid:[uuid], statisticalTime}`
 * - `POST billing/generateBills {siteUuid:[uuid], statisticalTime}` → 新建账单列表
 *
 * 与原站的差异：原站 `MonthPicker` 直接禁用未来月份，本项目 `DateField` 没有
 * `disabledDate`，改为选到未来月份时提示并保留原值；原站穿梭框的表头折叠箭头
 * 是 AntD 的列表展开，本项目固定展开。
 */

const STEP_TITLES = [
  { title: '选择电站' },
  { title: '节能量确认' },
  { title: '参数确认' },
  { title: '生成账单' },
]

/** 原站 `Transfer` 的 `pagination.pageSize: 15` */
const TRANSFER_PAGE_SIZE = 15
/** 穿梭框列表面板的可视高度（15 行 × 32 + 表头/搜索/分页） */
const DESKTOP_LIST_HEIGHT = 480
const PHONE_LIST_HEIGHT = 360

const ON_BRAND = '#ffffff'

type Notice = { text: string; tone: 'error' | 'info' | 'success' | 'warning' }

const NOTICE_TITLES: Record<Notice['tone'], string> = {
  error: '操作失败',
  info: '提示',
  success: '操作成功',
  warning: '提示',
}

/**
 * 原站文案（`pages.Charge.GenerateBilling.*` 的中文资源）：
 * 「电站不能为空」在步骤 0 校验，「请选择电站」在步骤 1 空表时提示。
 */
const TIP_NOT_SELECT = '电站不能为空'
const TIP_ENERGY_STATUS = '请确认用电量确认单状态是否正常'
const TIP_ENERGY_EMPTY = '请选择电站'
const TIP_ENERGY_GENERATED = '生成用电量确认单成功！'
const TIP_ENERGY_GENERATE_FAILED = '生成用电量确认单失败，请重试！'

/** 原站 `x.kn`：优惠方式枚举 */
const PRICE_MODE_LABELS: Record<string, string> = {
  TouPrice: '分时计价',
  UnifiedPrice: '统一计价',
  UNIQUE_TIME_DIVISION: '独立计价',
}

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
}

/** 原站 `dayjs().add(-1, 'months')` */
function lastMonthKey() {
  const now = new Date()
  return monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1))
}

function currentMonthKey() {
  return monthKey(new Date())
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error ? error.message : fallback
}

/** 原站 `x.AK`（1 是 / 0 否）与 `x.is`（true 是 / false 否） */
function yesNoOf(value: unknown) {
  if (value === 1 || value === '1' || value === true || value === 'true') return '是'
  if (value === 0 || value === '0' || value === false || value === 'false') return '否'
  return '-'
}

function priceModeOf(value: unknown) {
  const key = display(value, '')
  return PRICE_MODE_LABELS[key] ?? (key || '-')
}

/** 步骤 1 的状态文案与颜色（原站 render 的三分支） */
function energyStatusOf(row: BillEnergySaving) {
  if (!row.energyId) {
    return { color: '$red9' as const, text: '用电量确认单未生成，无法生成电费账单' }
  }
  if (row.statue === 'Errorless') {
    return { color: '$color' as const, text: '用电量确认单核对无误，可生成电费账单' }
  }
  return { color: '$yellow10' as const, text: '用电量确认单等待核对，无法生成电费账单' }
}

/* -------------------------------------------------------------------------- */
/* 电站穿梭框                                                                 */
/* -------------------------------------------------------------------------- */

type TransferItem = { key: string; label: string }

type TransferPanelProps = {
  checkedKeys: string[]
  /** 横向排布（桌面）时用 flex 平分宽度；手机上下堆叠时按内容高度铺满 */
  grow?: boolean
  height: number
  items: TransferItem[]
  onPageChange: (page: number) => void
  onSearchChange: (text: string) => void
  onToggle: (keys: string[], checked: boolean) => void
  page: number
  search: string
  /** 左侧「未选择电站」/ 右侧「已选择电站」 */
  title: string
}

/** 单侧列表面板：全选 + 计数 / 搜索 / 复选列表 / 分页（对应 AntD Transfer 的一列） */
function TransferPanel({
  checkedKeys,
  grow = true,
  height,
  items,
  onPageChange,
  onSearchChange,
  onToggle,
  page,
  search,
  title,
}: TransferPanelProps) {
  const pages = Math.max(1, Math.ceil(items.length / TRANSFER_PAGE_SIZE))
  const safePage = Math.min(Math.max(page, 1), pages)
  const pageItems = items.slice(
    (safePage - 1) * TRANSFER_PAGE_SIZE,
    safePage * TRANSFER_PAGE_SIZE
  )
  const pageKeys = pageItems.map((item) => item.key)
  const allChecked = pageKeys.length > 0 && pageKeys.every((key) => checkedKeys.includes(key))
  const someChecked = !allChecked && pageKeys.some((key) => checkedKeys.includes(key))

  return (
    <YStack
      {...(grow ? { flex: 1, minW: 0 } : { width: '100%' })}
      borderWidth={1}
      borderColor="$borderColor"
      rounded={6}
      bg="$backgroundStrong"
      overflow="hidden"
    >
      <XStack
        width="100%"
        px={12}
        py={8}
        items="center"
        justify="space-between"
        gap={8}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <XStack items="center" gap={8}>
          <Checkbox
            checked={allChecked}
            onChange={(next) => onToggle(pageKeys, next)}
          />
          <Text fontSize={13} color="$color">
            {items.length} 项
          </Text>
          {someChecked ? (
            <Text fontSize={12} color="$gray10">
              已选 {pageKeys.filter((key) => checkedKeys.includes(key)).length}
            </Text>
          ) : null}
        </XStack>
        <Text fontSize={13} color="$gray10" shrink={0}>
          {title}
        </Text>
      </XStack>

      <YStack width="100%" px={12} py={8}>
        <AppInput
          size="sm"
          value={search}
          onChangeText={onSearchChange}
          placeholder="请输入搜索内容"
          allowClear
        />
      </YStack>

      <ScrollView maxH={height} minH={120} showsVerticalScrollIndicator>
        {pageItems.length === 0 ? (
          <EmptyState compact text="暂无数据" />
        ) : (
          pageItems.map((item) => {
            const checked = checkedKeys.includes(item.key)
            return (
              <XStack
                key={item.key}
                width="100%"
                px={12}
                py={7}
                gap={8}
                items="center"
                hoverStyle={{ bg: '$backgroundHover' }}
              >
                <Checkbox
                  checked={checked}
                  onChange={(next) => onToggle([item.key], next)}
                />
                <Text
                  flex={1}
                  minW={0}
                  fontSize={14}
                  color="$color"
                  numberOfLines={1}
                  onPress={() => onToggle([item.key], !checked)}
                >
                  {item.label}
                </Text>
              </XStack>
            )
          })
        )}
      </ScrollView>

      <XStack
        width="100%"
        px={10}
        py={6}
        items="center"
        gap={8}
        borderTopWidth={1}
        borderColor="$borderColor"
      >
        <XStack
          width={24}
          height={24}
          items="center"
          justify="center"
          rounded={4}
          opacity={safePage > 1 ? 1 : 0.35}
          cursor={safePage > 1 ? 'pointer' : 'default'}
          onPress={safePage > 1 ? () => onPageChange(safePage - 1) : undefined}
          aria-label="上一页"
        >
          <ChevronLeft size={14} color={gray[500]} strokeWidth={1.75} />
        </XStack>
        <Text fontSize={13} color="$color">
          {safePage} / {pages}
        </Text>
        <XStack
          width={24}
          height={24}
          items="center"
          justify="center"
          rounded={4}
          opacity={safePage < pages ? 1 : 0.35}
          cursor={safePage < pages ? 'pointer' : 'default'}
          onPress={safePage < pages ? () => onPageChange(safePage + 1) : undefined}
          aria-label="下一页"
        >
          <ChevronRight size={14} color={gray[500]} strokeWidth={1.75} />
        </XStack>
      </XStack>
    </YStack>
  )
}

/** 穿梭框中间的方形移动按钮（对应原站 `.ant-transfer-operation` 的 24px 方按钮） */
function MoveButton({
  disabled,
  label,
  onPress,
  children,
}: {
  children: ReactNode
  disabled: boolean
  label: string
  onPress: () => void
}) {
  return (
    <XStack
      width={28}
      height={28}
      items="center"
      justify="center"
      rounded={4}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      opacity={disabled ? 0.4 : 1}
      cursor={disabled ? 'not-allowed' : 'pointer'}
      hoverStyle={disabled ? undefined : { borderColor: '$borderColorHover' }}
      pressStyle={disabled ? undefined : { opacity: 0.7 }}
      onPress={disabled ? undefined : onPress}
      aria-label={label}
    >
      {children}
    </XStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                       */
/* -------------------------------------------------------------------------- */

function BillingGenerateContent() {
  const router = useRouter()
  const { isPhone } = useBreakpoints()
  const params = useLocalSearchParams<{ month?: string; siteUuid?: string }>()

  const initialMonth = useMemo(() => {
    const raw = Array.isArray(params.month) ? params.month[0] : params.month
    return /^\d{4}-\d{1,2}$/.test(raw ?? '') ? (raw as string) : lastMonthKey()
  }, [params.month])
  const initialSite = Array.isArray(params.siteUuid)
    ? params.siteUuid[0]
    : params.siteUuid

  const [step, setStep] = useState(0)
  const [month, setMonth] = useState(initialMonth)

  const [sites, setSites] = useState<BillSiteOption[]>([])
  const [sitesLoading, setSitesLoading] = useState(true)
  const [selected, setSelected] = useState<string[]>(initialSite ? [initialSite] : [])
  const [leftChecked, setLeftChecked] = useState<string[]>([])
  const [rightChecked, setRightChecked] = useState<string[]>([])
  const [leftSearch, setLeftSearch] = useState('')
  const [rightSearch, setRightSearch] = useState('')
  const [leftPage, setLeftPage] = useState(1)
  const [rightPage, setRightPage] = useState(1)

  const [energyRows, setEnergyRows] = useState<BillEnergySaving[]>([])
  const [priceRows, setPriceRows] = useState<BillPriceConfigRow[]>([])
  const [generated, setGenerated] = useState<GeneratedBillRow[]>([])

  /** 正在进行的请求：'energy'（步骤 1）/ 'price'（步骤 2）/ 'bills'（生成）/ `gen:${uuid}`（快速生成） */
  const [busy, setBusy] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)
  const [error, setError] = useState<null | string>(null)

  const loadSites = useCallback(async (nextMonth: string) => {
    setSitesLoading(true)
    setError(null)
    try {
      const rows = await queryBillGenerateSites(nextMonth)
      setSites(rows)
      // 月份切换后，已选电站若不在新列表里就剔除
      setSelected((prev) =>
        prev.filter((key) => rows.some((row) => row.siteUuid === key))
      )
    } catch (err) {
      setSites([])
      setError(errorMessage(err, '电站列表加载失败'))
    } finally {
      setSitesLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSites(initialMonth)
  }, [initialMonth, loadSites])

  const allItems = useMemo<TransferItem[]>(
    () =>
      sites.map((site) => ({
        key: String(site.siteUuid ?? ''),
        label: display(site.siteName, String(site.siteUuid ?? '')),
      })),
    [sites]
  )

  const selectedItems = useMemo(() => {
    const byKey = new Map(allItems.map((item) => [item.key, item]))
    return selected
      .map((key) => byKey.get(key))
      .filter((item): item is TransferItem => Boolean(item))
  }, [allItems, selected])

  const filterBySearch = (items: TransferItem[], search: string) => {
    const keyword = search.trim().toLowerCase()
    if (!keyword) return items
    return items.filter((item) => item.label.toLowerCase().includes(keyword))
  }

  const leftItems = useMemo(
    () => filterBySearch(allItems.filter((item) => !selected.includes(item.key)), leftSearch),
    [allItems, leftSearch, selected]
  )
  const rightItems = useMemo(
    () => filterBySearch(selectedItems, rightSearch),
    [rightSearch, selectedItems]
  )

  const toggleKeys = (
    setChecked: (updater: (prev: string[]) => string[]) => void,
    keys: string[],
    checked: boolean
  ) => {
    setChecked((prev) => {
      const rest = prev.filter((key) => !keys.includes(key))
      return checked ? [...rest, ...keys] : rest
    })
  }

  const moveToRight = () => {
    if (leftChecked.length === 0) return
    setSelected((prev) => [...prev, ...leftChecked.filter((key) => !prev.includes(key))])
    setLeftChecked([])
    setLeftPage(1)
  }

  const moveToLeft = () => {
    if (rightChecked.length === 0) return
    setSelected((prev) => prev.filter((key) => !rightChecked.includes(key)))
    setRightChecked([])
    setRightPage(1)
  }

  const handleMonthChange = (next: string) => {
    if (!next) return
    if (next > currentMonthKey()) {
      setNotice({ text: '统计月份不能超过当前月份', tone: 'warning' })
      return
    }
    // 原站切月份会清空已选电站并重新拉取列表
    setMonth(next)
    setSelected([])
    setLeftChecked([])
    setRightChecked([])
    setLeftPage(1)
    setRightPage(1)
    setNotice(null)
    void loadSites(next)
  }

  /* ------------------------------ 步骤切换 ------------------------------ */

  const goEnergy = async () => {
    if (selected.length === 0) {
      setNotice({ text: TIP_NOT_SELECT, tone: 'warning' })
      return
    }
    setBusy('energy')
    setError(null)
    setNotice(null)
    try {
      const rows = await queryEnergySavingList({
        siteUuid: selected,
        statisticalTime: month,
      })
      setEnergyRows(rows)
      setStep(1)
    } catch (err) {
      setError(errorMessage(err, '节能量确认加载失败'))
    } finally {
      setBusy(null)
    }
  }

  const goPrice = async () => {
    if (energyRows.length === 0) {
      setNotice({ text: TIP_ENERGY_EMPTY, tone: 'warning' })
      return
    }
    const allReady = energyRows.every(
      (row) => Boolean(row.energyId) && row.statue === 'Errorless'
    )
    if (!allReady) {
      setNotice({ text: TIP_ENERGY_STATUS, tone: 'warning' })
      return
    }
    setBusy('price')
    setError(null)
    setNotice(null)
    try {
      const rows = await queryBillPriceConfiguration({
        siteUuid: selected,
        statisticalTime: month,
      })
      setPriceRows(rows)
      setStep(2)
    } catch (err) {
      setError(errorMessage(err, '电价信息加载失败'))
    } finally {
      setBusy(null)
    }
  }

  const submitGenerate = async () => {
    setBusy('bills')
    setError(null)
    setNotice(null)
    try {
      const rows = await generateBills({ siteUuid: selected, statisticalTime: month })
      setGenerated(rows)
      setStep(3)
    } catch (err) {
      setNotice({ text: errorMessage(err, '生成账单失败，请稍后重试'), tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  /** 步骤 2 的「快速生成」：先补一张用电量确认单，再刷新整张表 */
  const quickGenerateEnergy = async (row: BillEnergySaving) => {
    const siteUuid = String(row.siteUuid ?? '')
    if (!siteUuid) return
    setBusy(`gen:${siteUuid}`)
    setNotice(null)
    try {
      await generateEnergyConfirmation({ siteUuid, statisticalMonth: month })
      setNotice({ text: TIP_ENERGY_GENERATED, tone: 'success' })
      const rows = await queryEnergySavingList({
        siteUuid: selected,
        statisticalTime: month,
      })
      setEnergyRows(rows)
    } catch {
      setNotice({ text: TIP_ENERGY_GENERATE_FAILED, tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const openEnergy = (row: BillEnergySaving, from?: string) => {
    if (!row.energyId) return
    router.push({
      pathname: '/charging/energy-detail',
      params: from ? { from, id: row.energyId } : { id: row.energyId },
    } as any)
  }

  const handlePrev = () => {
    if (busy) return
    setNotice(null)
    setError(null)
    setStep((current) => Math.max(0, current - 1))
  }

  /* ------------------------------ 表格列 ------------------------------ */

  const energyColumns: DataTableColumn<BillEnergySaving>[] = [
    {
      key: 'siteName',
      title: '电站名称',
      width: 320,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'statue',
      title: '状态',
      width: 420,
      // 手机卡片里状态文案较长，放到标题下面整行显示，别把电站名挤成省略号
      mobile: 'secondary',
      render: (row) => {
        const status = energyStatusOf(row)
        return (
          <Text fontSize={14} color={status.color} numberOfLines={2}>
            {status.text}
          </Text>
        )
      },
    },
    {
      key: 'operation',
      title: '操作',
      width: 120,
      render: (row) => {
        if (!row.energyId) {
          return (
            <AppButton
              size="xs"
              variant="link"
              loading={busy === `gen:${row.siteUuid}`}
              onPress={() => void quickGenerateEnergy(row)}
            >
              快速生成
            </AppButton>
          )
        }
        if (row.statue === 'Errorless') {
          return (
            <AppButton size="xs" variant="link" onPress={() => openEnergy(row)}>
              预览
            </AppButton>
          )
        }
        return (
          <AppButton
            size="xs"
            variant="link"
            onPress={() => openEnergy(row, 'createBilling')}
          >
            快速核对
          </AppButton>
        )
      },
    },
  ]

  const priceColumns: DataTableColumn<BillPriceConfigRow>[] = [
    {
      key: 'siteName',
      title: '电站名称',
      width: 260,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'electricityPriceChargeMode',
      title: '优惠方式',
      width: 130,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {priceModeOf(row.electricityPriceChargeMode)}
        </Text>
      ),
    },
    {
      key: 'disCount',
      title: '优惠折扣(%)',
      width: 130,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.disCount)}
        </Text>
      ),
    },
    {
      key: 'billServiceCharge',
      title: '是否包含银行转账手续费',
      width: 220,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {yesNoOf(row.billServiceCharge)}
        </Text>
      ),
    },
    {
      key: 'hasAdditionalSubsidies',
      title: '是否去除政府性基金及附加费用',
      width: 260,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {yesNoOf(row.hasAdditionalSubsidies)}
        </Text>
      ),
    },
    {
      key: 'whetherToExecute',
      title: '是否执行尖峰电价',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {yesNoOf(row.whetherToExecute)}
        </Text>
      ),
    },
  ]

  const generatedColumns: DataTableColumn<GeneratedBillRow>[] = [
    {
      key: 'name',
      title: '账单名称',
      width: 360,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'statisticalPeriod',
      title: '统计时段',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.statisticalPeriod)}
        </Text>
      ),
    },
    {
      key: 'createBy',
      title: '创建人',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.createBy)}
        </Text>
      ),
    },
  ]

  /* ------------------------------ 步骤内容 ------------------------------ */

  const listHeight = isPhone ? PHONE_LIST_HEIGHT : DESKTOP_LIST_HEIGHT

  const stepTransfer = (
    <YStack width="100%" gap={16}>
      <YStack gap={6}>
        <Text fontSize={16} fontWeight="600" color="$color">
          请选择您要生成的电费账单的统计月份及和光伏电站
        </Text>
        <Text fontSize={13} color="$gray10">
          可批量勾选电站，批量生成电费账单
        </Text>
      </YStack>

      <XStack items="center" gap={8} flexWrap="wrap">
        <Text fontSize={14} color="$color" shrink={0}>
          统计月份：
        </Text>
        <YStack width={160} maxW="100%">
          <DateField
            mode="month"
            value={month}
            onChange={handleMonthChange}
            placeholder="请选择月份"
          />
        </YStack>
      </XStack>

      {isPhone ? (
        <YStack width="100%" gap={12}>
          <TransferPanel
            grow={false}
            title="未选择电站"
            items={leftItems}
            checkedKeys={leftChecked}
            onToggle={(keys, checked) => toggleKeys(setLeftChecked, keys, checked)}
            search={leftSearch}
            onSearchChange={(text) => {
              setLeftSearch(text)
              setLeftPage(1)
            }}
            page={leftPage}
            onPageChange={setLeftPage}
            height={listHeight}
          />
          <XStack items="center" justify="center" gap={12}>
            <MoveButton
              label="移入已选择电站"
              disabled={leftChecked.length === 0}
              onPress={moveToRight}
            >
              <ChevronRight size={14} color={gray[500]} strokeWidth={1.75} />
            </MoveButton>
            <MoveButton
              label="移出已选择电站"
              disabled={rightChecked.length === 0}
              onPress={moveToLeft}
            >
              <ChevronLeft size={14} color={gray[500]} strokeWidth={1.75} />
            </MoveButton>
          </XStack>
          <TransferPanel
            grow={false}
            title="已选择电站"
            items={rightItems}
            checkedKeys={rightChecked}
            onToggle={(keys, checked) => toggleKeys(setRightChecked, keys, checked)}
            search={rightSearch}
            onSearchChange={(text) => {
              setRightSearch(text)
              setRightPage(1)
            }}
            page={rightPage}
            onPageChange={setRightPage}
            height={listHeight}
          />
        </YStack>
      ) : (
        <XStack width="100%" gap={16} items="stretch">
          <TransferPanel
            title="未选择电站"
            items={leftItems}
            checkedKeys={leftChecked}
            onToggle={(keys, checked) => toggleKeys(setLeftChecked, keys, checked)}
            search={leftSearch}
            onSearchChange={(text) => {
              setLeftSearch(text)
              setLeftPage(1)
            }}
            page={leftPage}
            onPageChange={setLeftPage}
            height={listHeight}
          />
          <YStack width={36} items="center" justify="center" gap={8}>
            <MoveButton
              label="移入已选择电站"
              disabled={leftChecked.length === 0}
              onPress={moveToRight}
            >
              <ChevronRight size={14} color={gray[500]} strokeWidth={1.75} />
            </MoveButton>
            <MoveButton
              label="移出已选择电站"
              disabled={rightChecked.length === 0}
              onPress={moveToLeft}
            >
              <ChevronLeft size={14} color={gray[500]} strokeWidth={1.75} />
            </MoveButton>
          </YStack>
          <TransferPanel
            title="已选择电站"
            items={rightItems}
            checkedKeys={rightChecked}
            onToggle={(keys, checked) => toggleKeys(setRightChecked, keys, checked)}
            search={rightSearch}
            onSearchChange={(text) => {
              setRightSearch(text)
              setRightPage(1)
            }}
            page={rightPage}
            onPageChange={setRightPage}
            height={listHeight}
          />
        </XStack>
      )}

      {sitesLoading ? (
        <Text fontSize={12} color="$gray10">
          电站列表加载中…
        </Text>
      ) : null}
    </YStack>
  )

  const stepEnergy = (
    <YStack width="100%" gap={12}>
      <DataTable
        columns={energyColumns}
        rows={energyRows}
        rowKey={(row) => String(row.siteUuid ?? row.energyId ?? '')}
        loading={busy === 'energy'}
        emptyText="暂无数据"
        fill
      />
    </YStack>
  )

  const stepPrice = (
    <YStack width="100%" gap={12}>
      <Text fontSize={16} fontWeight="600" color="$color">
        电价信息
      </Text>
      <DataTable
        columns={priceColumns}
        rows={priceRows}
        rowKey={(row) => String(row.siteUuid ?? row.siteName ?? '')}
        loading={busy === 'price'}
        emptyText="暂无数据"
        fill
      />
    </YStack>
  )

  const stepResult = (
    <YStack width="100%" gap={20}>
      <YStack width="100%" items="center" gap={12} py={16}>
        <YStack
          width={64}
          height={64}
          rounded={999}
          items="center"
          justify="center"
          bg={success[500] as never}
        >
          <Check size={32} color={ON_BRAND} strokeWidth={2.5} />
        </YStack>
        <Text fontSize={22} lineHeight={30} fontWeight="600" color="$color">
          已成功创建{generated.length}个账单
        </Text>
      </YStack>

      <DataTable
        columns={generatedColumns}
        rows={generated}
        rowKey={(row) => String(row.name ?? '')}
        emptyText="暂无数据"
        fill
      />
    </YStack>
  )

  /* ------------------------------ 底部操作条 ------------------------------ */

  const footer = (
    <XStack
      width="100%"
      items="center"
      justify="flex-end"
      gap={8}
      flexWrap="wrap"
      pt={16}
      borderTopWidth={1}
      borderColor="$borderColor"
    >
      {step > 0 ? (
        <AppButton variant="default" disabled={busy !== null} onPress={handlePrev}>
          上一步
        </AppButton>
      ) : null}

      {step === 0 ? (
        <AppButton
          variant="primary"
          loading={busy === 'energy'}
          onPress={() => void goEnergy()}
        >
          下一步
        </AppButton>
      ) : null}

      {step === 1 ? (
        <AppButton
          variant="primary"
          loading={busy === 'price'}
          onPress={() => void goPrice()}
        >
          下一步
        </AppButton>
      ) : null}

      {step === 2 ? (
        <AppButton
          variant="primary"
          loading={busy === 'bills'}
          onPress={() => void submitGenerate()}
        >
          生成账单
        </AppButton>
      ) : null}

      {step === 3 ? (
        <AppButton variant="primary" onPress={() => router.replace('/charging/billing')}>
          完成
        </AppButton>
      ) : null}
    </XStack>
  )

  return (
    <PageShell title="生成电费账单">
      <CardBox px={isPhone ? 20 : 44} py={isPhone ? 20 : 36}>
        <Steps items={STEP_TITLES} current={step} compact={isPhone} />
      </CardBox>

      {notice ? (
        <Alert
          variant={notice.tone}
          title={NOTICE_TITLES[notice.tone]}
          message={notice.text}
        />
      ) : null}

      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}

      <CardBox p={isPhone ? 16 : 20} gap={20}>
        {step === 0 ? stepTransfer : null}
        {step === 1 ? stepEnergy : null}
        {step === 2 ? stepPrice : null}
        {step === 3 ? stepResult : null}
        {footer}
      </CardBox>
    </PageShell>
  )
}

export default function ChargingBillingGeneratePage() {
  return (
    <PlatformGate platform="charging" title="营账 · 生成电费账单">
      <BillingGenerateContent />
    </PlatformGate>
  )
}
