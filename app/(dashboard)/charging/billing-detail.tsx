import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Platform } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  getBillDetail,
  getBillPage,
  type BillDetail,
  type BillRow,
} from '@/lib/api/charging'

/**
 * 营账 · 节能电费账单详情
 *
 * 对照 aofeine-yz `src/views/power-station/charge/bill-detail.vue`：
 *
 *   Page(节能电费账单详情)
 *   ├─ 操作条（右对齐）：返回(default) · 下载 PDF(primary) → 本项目为「导出」
 *   ├─ 账单信息：生成时间 / 统计时段 / 核对人 / 核对时间 / 用电量确认单
 *   │   + 账单编号 / 电站名称 / 账单月份 / 客户确认人 / 确认时间
 *   ├─ 电费明细：尖值 / 峰值 / 平值 / 谷值 / 实缴电费（金额（元）+ 说明）
 *   ├─ 费用汇总：电费合计 / 优惠合计 / 节省电费 / 实缴电费
 *   └─ 账单说明（参考页 bill-note 文案）
 *
 * 参考页正文是 794px 的 `bill-document.vue` 打印稿（硬编码 hex 颜色），本项目
 * 按契约改为 kit `Descriptions` + `DataTable` 分组呈现，颜色只用主题 token。
 * 接口保持 `getBillPage` + `getBillDetail` 原参数。
 */

const STATUS_LABELS: Record<string, string> = {
  A_ToBeConfirmed: '待确认',
  B_Unpaid: '已确认',
  C_HasPay: '已确认',
  D_Rejection: '已驳回',
}

/** 参考页 bill-document.vue「电费明细」表：类型 / 说明（金额单独一列） */
const CHARGE_NOTES: Record<string, string> = {
  flat: '平段时段结算金额',
  peak: '高峰时段结算金额',
  tip: '尖峰时段结算金额',
  total: '本期合计应缴金额',
  valley: '低谷时段结算金额',
}

type ChargeRow = {
  amount: number
  id: string
  note: string
  total?: boolean
  type: string
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 参考页 money()：`Number(value || 0).toFixed(2)` */
function money(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed.toFixed(2) : '0.00'
}

/** 参考页 formatMonth() + bill-document `YYYY年MM月` */
function formatMonth(value: unknown) {
  const text = display(value, '')
  if (!text) return '-'
  const matched = /^(\d{4})-(\d{1,2})/.exec(text)
  if (!matched) return text
  return `${matched[1]}年${matched[2].padStart(2, '0')}月`
}

/** 参考页 formatPeriod()：`YYYY-MM-DD 至 YYYY-MM-末日` */
function formatPeriod(value: unknown) {
  const text = display(value, '')
  const matched = /^(\d{4})-(\d{1,2})/.exec(text)
  if (!matched) return '-'
  const year = Number(matched[1])
  const month = Number(matched[2])
  if (month < 1 || month > 12) return text
  const monthText = String(month).padStart(2, '0')
  const lastDay = String(new Date(year, month, 0).getDate()).padStart(2, '0')
  return `${year}-${monthText}-01 至 ${year}-${monthText}-${lastDay}`
}

/** 参考页 statusColor：已确认 green / 已驳回 red / 其余 orange */
function statusVariant(code: unknown): TagVariant {
  const key = display(code, '')
  if (key === 'B_Unpaid' || key === 'C_HasPay') return 'success'
  if (key === 'D_Rejection') return 'error'
  return 'warning'
}

function statusLabel(code: unknown) {
  const key = display(code, '')
  return STATUS_LABELS[key] ?? (key || '-')
}

/** 参考页 `bill.total ?? tip+peak+flat+valley` */
function totalOf(row: BillRow) {
  const explicit = row.actualCharge ?? row.electricityCharge
  const parsed = Number(explicit)
  if (explicit !== undefined && explicit !== null && Number.isFinite(parsed)) {
    return parsed
  }
  return (
    Number(row.electricityChargeTip ?? 0) +
    Number(row.electricityChargePeak ?? 0) +
    Number(row.electricityChargeFlat ?? 0) +
    Number(row.electricityChargeValley ?? 0)
  )
}

function safeFilename(value: string) {
  return value.replace(/[\\/:*?"<>|]/g, '-').trim() || '电费账单'
}

function SectionCard({
  children,
  title,
}: {
  children: ReactNode
  title: string
}) {
  return (
    <CardBox p={24} gap={16}>
      <Text fontSize={16} fontWeight="600" color="$color">
        {title}
      </Text>
      {children}
    </CardBox>
  )
}

function BillDetailContent() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const billId = Array.isArray(id) ? (id[0] ?? '') : (id ?? '')

  const [bill, setBill] = useState<BillRow | null>(null)
  const [detail, setDetail] = useState<BillDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<
    null | { message: string; variant: 'success' | 'warning' }
  >(null)
  const [exporting, setExporting] = useState(false)

  const load = useCallback(async () => {
    if (!billId) {
      setError('缺少账单 ID')
      setBill(null)
      setDetail(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const [page, meta] = await Promise.all([
        getBillPage({ current: 1, pageSize: 9999 }),
        getBillDetail(String(billId)).catch(() => null),
      ])
      const row =
        (page.data ?? []).find((item) => String(item.id) === String(billId)) ??
        null
      setBill(row)
      setDetail(meta)
      if (!row) setError('未找到该账单的金额明细')
    } catch (err) {
      setBill(null)
      setDetail(null)
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [billId])

  useEffect(() => {
    void load()
  }, [load])

  const status = bill?.billStatus ?? detail?.billStatus ?? ''
  const siteName = detail?.siteName ?? '-'
  const confirmer =
    bill?.customerconfirmername ?? detail?.checkUsername ?? undefined
  const confirmedAt = bill?.confirmTime ?? bill?.checkTime ?? detail?.checkTime
  const createdAt = bill?.createTime ?? detail?.createTime
  const statisticalTime = detail?.statisticalTime ?? bill?.statisticalTime
  const energyId = bill?.energyId ?? detail?.energyId

  const chargeRows: ChargeRow[] = bill
    ? [
        {
          amount: Number(bill.electricityChargeTip ?? 0),
          id: 'tip',
          note: CHARGE_NOTES.tip,
          type: '尖值电费',
        },
        {
          amount: Number(bill.electricityChargePeak ?? 0),
          id: 'peak',
          note: CHARGE_NOTES.peak,
          type: '峰值电费',
        },
        {
          amount: Number(bill.electricityChargeFlat ?? 0),
          id: 'flat',
          note: CHARGE_NOTES.flat,
          type: '平值电费',
        },
        {
          amount: Number(bill.electricityChargeValley ?? 0),
          id: 'valley',
          note: CHARGE_NOTES.valley,
          type: '谷值电费',
        },
        {
          amount: totalOf(bill),
          id: 'total',
          note: CHARGE_NOTES.total,
          total: true,
          type: '实缴电费',
        },
      ]
    : []

  const chargeColumns: DataTableColumn<ChargeRow>[] = [
    {
      key: 'type',
      title: '电费类型',
      width: 180,
      render: (row) => (
        <Text
          fontSize={14}
          fontWeight={row.total ? '600' : '400'}
          color="$color"
        >
          {row.type}
        </Text>
      ),
    },
    {
      key: 'amount',
      title: '金额（元）',
      width: 180,
      align: 'right',
      render: (row) => (
        <Text
          fontSize={14}
          fontWeight={row.total ? '600' : '400'}
          color={(row.total ? '$yellow10' : '$color') as never}
        >
          {money(row.amount)}
        </Text>
      ),
    },
    {
      key: 'note',
      title: '说明',
      width: 320,
      render: (row) => (
        <Text fontSize={13} color="$gray10" numberOfLines={2}>
          {row.note}
        </Text>
      ),
    },
  ]

  const billItems: DescriptionItem[] = bill
    ? [
        { label: '账单编号', value: `BL-${display(bill.id, '')}` },
        { label: '账单名称', value: display(bill.billingName) },
        { label: '电站名称', value: siteName },
        { label: '账单月份', value: formatMonth(statisticalTime) },
        {
          label: '账单状态',
          value: (
            <XStack>
              <Tag variant={statusVariant(status)}>{statusLabel(status)}</Tag>
            </XStack>
          ),
        },
        { label: '生成时间', value: display(createdAt) },
        { label: '统计时段', value: formatPeriod(statisticalTime) },
        { label: '客户确认人', value: display(confirmer) },
        { label: '确认时间', value: display(confirmedAt) },
        {
          label: '用电量确认单',
          value: energyId ? (
            <AppButton
              size="sm"
              variant="link"
              onPress={() =>
                router.push({
                  pathname: '/charging/energy-detail',
                  params: { id: energyId },
                } as any)
              }
            >
              {detail?.energyName ?? `${siteName}用电量确认单`}
            </AppButton>
          ) : (
            display(detail?.energyName)
          ),
        },
        ...(bill.reasonsForRejection
          ? [
              {
                label: '驳回原因',
                span: 2,
                value: display(bill.reasonsForRejection),
              },
            ]
          : []),
      ]
    : []

  const summaryItems: DescriptionItem[] = bill
    ? [
        { label: '电费合计', value: `${money(bill.electricityCharge)} 元` },
        { label: '优惠合计', value: `${money(bill.discountChargeSum)} 元` },
        { label: '节省电费', value: `${money(bill.saveElectricitySum)} 元` },
        {
          label: '实缴电费',
          value: (
            <Text fontSize={14} fontWeight="600" color="$color">
              {money(totalOf(bill))} 元
            </Text>
          ),
        },
      ]
    : []

  /** 参考页「下载 PDF」：Expo 端无 PDF 生成能力，改为按当前账单导出 CSV */
  const handleExport = () => {
    if (!bill) return
    if (Platform.OS !== 'web') {
      setNotice({
        message: '当前平台不支持导出，请在 Web 端使用',
        variant: 'warning',
      })
      return
    }
    setExporting(true)
    try {
      const rows: string[][] = [
        ['账单编号', `BL-${display(bill.id, '')}`],
        ['账单名称', display(bill.billingName)],
        ['电站名称', siteName],
        ['账单月份', formatMonth(statisticalTime)],
        ['统计时段', formatPeriod(statisticalTime)],
        ['账单状态', statusLabel(status)],
        ['生成时间', display(createdAt)],
        ['客户确认人', display(confirmer)],
        ['确认时间', display(confirmedAt)],
        [],
        ['电费类型', '金额（元）', '说明'],
        ...chargeRows.map((row) => [row.type, money(row.amount), row.note]),
        [],
        ['电费合计', money(bill.electricityCharge)],
        ['优惠合计', money(bill.discountChargeSum)],
        ['节省电费', money(bill.saveElectricitySum)],
        ['实缴电费', money(totalOf(bill))],
      ]
      const csv = rows
        .map((cells) =>
          cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')
        )
        .join('\r\n')
      const blob = new Blob([`\uFEFF${csv}`], {
        type: 'text/csv;charset=utf-8',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = safeFilename(
        `${display(bill.billingName, '电费账单')}-${display(
          statisticalTime,
          ''
        )}.csv`
      )
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice({
        message: `已导出 ${display(bill.billingName)}`,
        variant: 'success',
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <PageShell title="节能电费账单详情">
      {/* 参考页顶部操作条：返回(default) · 下载 PDF(primary) */}
      <XStack width="100%" justify="flex-end" items="center" gap={10} flexWrap="wrap">
        <AppButton variant="default" onPress={() => router.back()}>
          返回
        </AppButton>
        <AppButton
          variant="primary"
          loading={exporting}
          disabled={bill === null}
          onPress={handleExport}
        >
          导出
        </AppButton>
      </XStack>

      {notice ? (
        <Alert
          variant={notice.variant}
          title={notice.variant === 'success' ? '操作成功' : '提示'}
          message={notice.message}
        />
      ) : null}

      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : !bill ? (
        <CardBox p={24}>
          <EmptyState text="未找到电费账单" />
        </CardBox>
      ) : (
        <>
          <SectionCard title="账单信息">
            <Descriptions items={billItems} columns={2} bordered size="sm" />
          </SectionCard>

          <SectionCard title="电费明细">
            <DataTable
              columns={chargeColumns}
              rows={chargeRows}
              rowKey={(row) => row.id}
              emptyText="暂无电费明细"
            />
          </SectionCard>

          <SectionCard title="费用汇总">
            <Descriptions items={summaryItems} columns={3} />
          </SectionCard>

          {/* 参考页 bill-note：账单说明 */}
          <YStack
            width="100%"
            bg="$gray2"
            rounded={8}
            px={16}
            py={14}
            gap={4}
          >
            <Text fontSize={12} lineHeight={20} color="$gray10">
              本账单由光伏智能管家平台根据电站用电数据自动生成，如有异议请在确认期内联系结算组织核对。
            </Text>
            <Text fontSize={12} lineHeight={20} color="$gray10">
              制单人：系统自动生成 · 客户确认人：{display(confirmer, '________')} ·
              确认日期：{display(confirmedAt, '________')}
            </Text>
          </YStack>
        </>
      )}
    </PageShell>
  )
}

export default function BillDetailPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 电费账单详情">
      <BillDetailContent />
    </PlatformGate>
  )
}
