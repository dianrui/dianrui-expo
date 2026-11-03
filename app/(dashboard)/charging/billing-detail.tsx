import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Spinner } from 'tamagui'

import { ConfirmationSheet } from '@/components/charging/ConfirmationSheet'
import { toast, useNotice } from '@/context/ToastContext'
import { PlatformGate } from '@/components/PlatformGate'
import { EmptyState } from '@/components/kit/EmptyState'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { getBillDetail, getBillPdf, type BillDetail } from '@/lib/api/charging'
import { usePdfObjectUrl } from '@/lib/charging/usePdfObjectUrl'

/**
 * 营账 · 节能电费账单详情（线上 `/Charge/billing/look/:id`）
 *
 * 与「用电量确认单详情」共用 `ConfirmationSheet`，线上两页结构完全相同：
 *
 *   PageContainer（面包屑「电费账单 / 节能电费账单详情」，标题=电站名）
 *   └─ ProCard（右上角盖章：待确认 / 已确认 / 已驳回）
 *      ├─ Descriptions 4 列：生成时间 / 统计时段 / 核对人 / 核对时间
 *      ├─ 第二行整行：用电量确认单 → 确认单名称（跳到确认单详情）
 *      └─ 原件 PDF（100% × 800，无边框）
 *
 * 数据：`billing/selectBillingById/{id}`；原件：`billing/getBillsPdf/{id}`。
 * 原站的账单金额明细只在 PDF 里，页面本身不再单独铺表格。
 */

const STAMP_UNCONFIRMED = require('@/assets/images/stamp-bill-unconfirmed.png')
const STAMP_CONFIRMED = require('@/assets/images/stamp-bill-confirmed.png')
const STAMP_REJECTED = require('@/assets/images/stamp-bill-rejected.png')

const PDF_HEIGHT_DESKTOP = 800
const PDF_HEIGHT_TABLET = 640
const PDF_HEIGHT_PHONE = 460

/** 原站 `{A_ToBeConfirmed: 待确认, B_Unpaid / C_HasPay: 已确认, D_Rejection: 已驳回}` */
const STAMPS: Record<string, typeof STAMP_CONFIRMED> = {
  A_ToBeConfirmed: STAMP_UNCONFIRMED,
  B_Unpaid: STAMP_CONFIRMED,
  C_HasPay: STAMP_CONFIRMED,
  D_Rejection: STAMP_REJECTED,
}

function display(value: unknown, fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

export default function BillDetailPage() {
  return (
    <PlatformGate platform="charging" title="节能电费账单详情">
      <BillDetailContent />
    </PlatformGate>
  )
}

function BillDetailContent() {
  const router = useRouter()
  const { isPhone, isTablet } = useBreakpoints()
  const params = useLocalSearchParams<{ id?: string }>()
  const id = Array.isArray(params.id) ? params.id[0] : params.id

  const [detail, setDetail] = useState<BillDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [, setNotice] = useNotice()

  const pdf = usePdfObjectUrl(String(id ?? ''), getBillPdf)

  const loadDetail = useCallback(async () => {
    if (!id) {
      setError('缺少账单 ID')
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      setDetail(await getBillDetail(String(id)))
    } catch (err) {
      setError(err instanceof Error ? err.message : '账单加载失败')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  const siteName = useMemo(() => String(detail?.siteName ?? ''), [detail?.siteName])
  const fileName = `${siteName || '电费账单'}-节能电费账单.pdf`
  const stamp = STAMPS[String(detail?.billStatus ?? '')] ?? null

  const pdfHeight = isPhone
    ? PDF_HEIGHT_PHONE
    : isTablet
      ? PDF_HEIGHT_TABLET
      : PDF_HEIGHT_DESKTOP

  const goBack = () => {
    if (router.canGoBack()) {
      router.back()
      return
    }
    router.replace('/charging/billing' as any)
  }

  const openEnergy = () => {
    if (detail?.energyId) {
      router.push({
        pathname: '/charging/energy-detail',
        params: { id: detail.energyId },
      } as any)
      return
    }
    setNotice('该账单未关联用电量确认单。')
  }

  return (
    <PageShell
      title="节能电费账单详情"
      extra={
        <AppButton variant="default" onPress={goBack}>
          返回
        </AppButton>
      }
    >
      
      { error ? <ErrorState title="加载失败" message={error} /> : null }

      {loading ? (
        <CardBox p={40} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : !detail ? (
        <CardBox>
          <EmptyState text="未找到电费账单" />
        </CardBox>
      ) : (
        <ConfirmationSheet
          siteName={siteName}
          stamp={stamp}
          meta={[
            { label: '生成时间', value: display(detail.createTime) },
            { label: '统计时段', value: display(detail.statisticalTime) },
            { label: '核对人', value: display(detail.checkUsername) },
            { label: '核对时间', value: display(detail.checkTime) },
          ]}
          linkPrefix="用电量确认单"
          linkLabel={display(detail.energyName, '查看用电量确认单')}
          onLinkPress={openEnergy}
          pdfUrl={pdf.url}
          pdfError={pdf.error}
          pdfHeight={pdfHeight}
          fileName={fileName}
        />
      )}
    </PageShell>
  )
}
