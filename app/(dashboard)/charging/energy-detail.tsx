import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Spinner } from 'tamagui'

import { ConfirmationSheet } from '@/components/charging/ConfirmationSheet'
import { PlatformGate } from '@/components/PlatformGate'
import { EmptyState } from '@/components/kit/EmptyState'
import { ConfirmModal } from '@/components/kit/Modal'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import {
  checkEnergyConfirmation,
  getEnergyConfirmation,
  getEnergyConfirmationPdf,
  type EnergyConfirmationDetail,
} from '@/lib/api/charging'
import { usePdfObjectUrl } from '@/lib/charging/usePdfObjectUrl'

/**
 * 营账 · 用电量确认单详情（线上 `/Charge/energy/look/:id`）
 *
 * 结构与线上 `p__Charge__energy__look__index` 分包一致，卡片部分与
 * 「节能电费账单详情」共用 `ConfirmationSheet`：
 *
 *   PageContainer（面包屑「用电量确认单 / 用电量确认单详情」，标题=电站名）
 *   └─ ProCard（右上角盖章「等待核对 / 核对无误」，`background-size: 100px auto`）
 *      ├─ Descriptions 4 列：生成时间 / 统计时段 / 核对人 / 核对时间
 *      ├─ 第二行整行：电费账单 →「{电站}电费账单」或「前往生成电费账单」
 *      ├─ 原件 PDF（100% × 800，无边框）
 *      └─ SubmitFooter：未核对时右侧「我已核对，确认无误」→ 确认弹窗 → checkingEnergy
 *
 * 数据：`selectEnergyById/{id}`；原件：`getBillsPdf/{id}`。
 */

const STAMP_AWAIT = require('@/assets/images/stamp-await.png')
const STAMP_ERRORLESS = require('@/assets/images/stamp-errorless.png')

const PDF_HEIGHT_DESKTOP = 800
const PDF_HEIGHT_TABLET = 640
const PDF_HEIGHT_PHONE = 460

type Notice = {
  message: string
  title: string
  variant: 'error' | 'info' | 'success'
}

function display(value: unknown, fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 列表页兜底：`2026-09` → `2026年09月01日-2026年09月30日`（与接口格式一致） */
function formatPeriod(value: unknown) {
  const text = String(value ?? '').trim()
  const matched = /^(\d{4})-(\d{1,2})$/.exec(text)
  if (!matched?.[1] || !matched[2]) return text
  const year = Number(matched[1])
  const month = Number(matched[2])
  if (month < 1 || month > 12) return text
  const monthText = String(month).padStart(2, '0')
  const lastDay = String(new Date(year, month, 0).getDate()).padStart(2, '0')
  return `${year}年${monthText}月01日-${year}年${monthText}月${lastDay}日`
}

/** 下载文件名：优先用接口给的原件名 */
function pdfFileName(detail: EnergyConfirmationDetail | null, siteName: string) {
  const name = String(detail?.energyFileUrl ?? '').trim()
  if (name) return name
  return `${siteName || '用电量确认单'}-节能量确认单.pdf`
}

export default function EnergyDetailPage() {
  return (
    <PlatformGate platform="charging" title="用电量确认单详情">
      <EnergyDetailContent />
    </PlatformGate>
  )
}

function EnergyDetailContent() {
  const router = useRouter()
  const { isPhone, isTablet } = useBreakpoints()
  const params = useLocalSearchParams<{
    id?: string
    siteName?: string
    statisticalTime?: string
  }>()
  const id = Array.isArray(params.id) ? params.id[0] : params.id
  const routeSiteName = (Array.isArray(params.siteName) ? params.siteName[0] : params.siteName) ?? ''
  const routePeriod =
    (Array.isArray(params.statisticalTime) ? params.statisticalTime[0] : params.statisticalTime) ?? ''

  const [detail, setDetail] = useState<EnergyConfirmationDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [checking, setChecking] = useState(false)

  const pdf = usePdfObjectUrl(String(id ?? ''), getEnergyConfirmationPdf)

  const loadDetail = useCallback(async () => {
    if (!id) return
    setLoading(true)
    setError(null)
    try {
      setDetail(await getEnergyConfirmation(String(id)))
    } catch (err) {
      setError(err instanceof Error ? err.message : '确认单加载失败')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  const siteName = useMemo(
    () => String(detail?.siteName ?? '') || routeSiteName,
    [detail?.siteName, routeSiteName]
  )
  const fileName = pdfFileName(detail, siteName)
  const checked = Boolean(detail?.checkTime)
  const awaiting = String(detail?.checkStatus ?? '') === 'Await' || !checked
  const period = String(detail?.statisticalTime ?? '') || formatPeriod(routePeriod)
  const stamp = awaiting ? STAMP_AWAIT : STAMP_ERRORLESS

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
    router.replace('/charging/energy' as any)
  }

  const openBill = () => {
    if (detail?.billSetId) {
      router.push({
        pathname: '/charging/billing-detail',
        params: { id: detail.billSetId },
      } as any)
      return
    }
    setNotice({
      variant: 'info',
      title: '电费账单',
      message: '该确认单尚未生成电费账单，生成流程暂未在本客户端提供。',
    })
  }

  const handleCheck = async () => {
    if (!id || checking) return
    setConfirmOpen(false)
    setChecking(true)
    setNotice(null)
    try {
      await checkEnergyConfirmation(String(id))
      setNotice({
        variant: 'success',
        title: '核对成功',
        message: '确认单已核对，状态更新为「核对无误」。',
      })
      await loadDetail()
    } catch (err) {
      setNotice({
        variant: 'error',
        title: '核对失败',
        message: err instanceof Error ? err.message : '核对失败，请稍后重试',
      })
    } finally {
      setChecking(false)
    }
  }

  return (
    <PageShell
      title="用电量确认单详情"
      extra={
        <AppButton variant="default" onPress={goBack}>
          返回
        </AppButton>
      }
    >
      {notice ? (
        <Alert variant={notice.variant} title={notice.title} message={notice.message} />
      ) : null}

      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}

      {loading ? (
        <CardBox p={40} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : !detail ? (
        <CardBox>
          <EmptyState text="未找到用电量确认单" />
        </CardBox>
      ) : (
        <ConfirmationSheet
          siteName={display(siteName, '用电量确认单')}
          stamp={stamp}
          meta={[
            { label: '生成时间', value: display(detail.createTime) },
            { label: '统计时段', value: display(period) },
            { label: '核对人', value: display(detail.checkUsername) },
            { label: '核对时间', value: display(detail.checkTime) },
          ]}
          linkPrefix="电费账单"
          linkLabel={detail.billSetId ? `${display(siteName, '')}电费账单` : '前往生成电费账单'}
          onLinkPress={openBill}
          pdfUrl={pdf.url}
          pdfError={pdf.error}
          pdfHeight={pdfHeight}
          fileName={fileName}
          footer={
            !checked ? (
              <AppButton variant="primary" loading={checking} onPress={() => setConfirmOpen(true)}>
                我已核对，确认无误
              </AppButton>
            ) : null
          }
        />
      )}

      <ConfirmModal
        open={confirmOpen}
        title="提示"
        message="请确认是否核对无误！"
        onConfirm={handleCheck}
        onCancel={() => setConfirmOpen(false)}
      />
    </PageShell>
  )
}
