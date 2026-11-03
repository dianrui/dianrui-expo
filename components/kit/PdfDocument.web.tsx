import { createElement, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Download, ExternalLink, Minus, Plus } from 'lucide-react-native'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import { ScrollView, Spinner, Text, XStack, YStack } from 'tamagui'

import { gray } from '@/theme/colors'

export type PdfDocumentProps = {
  /** `blob:` 地址，由 `getEnergyConfirmationPdf` 取回的原件生成 */
  src?: null | string
  height: number
  /** 原件名（下载用）与读屏名称 */
  title: string
}

/** worker 已随项目放在 public/pdfjs（与 pdfjs-dist 版本同步） */
GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs'

const MIN_ZOOM = 0.5
const MAX_ZOOM = 3
const ZOOM_STEP = 0.2
const PAGE_PADDING = 16
/** 卡片内容窄于该宽度时收起「适合宽度 / 百分比」文案，避免工具栏溢出 */
const COMPACT_WIDTH = 480

function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 10) / 10))
}

function ToolButton({
  label,
  disabled,
  onPress,
  children,
}: {
  children: ReactNode
  disabled?: boolean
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
      cursor={disabled ? 'default' : 'pointer'}
      opacity={disabled ? 0.35 : 1}
      hoverStyle={disabled ? undefined : { bg: '$backgroundHover' }}
      pressStyle={disabled ? undefined : { opacity: 0.6 }}
      onPress={disabled ? undefined : onPress}
      aria-label={label}
    >
      {children}
    </XStack>
  )
}

/**
 * 确认单原件阅读器（Web）。
 *
 * 线上原站把 PDF blob 塞进自带的 `pdfjs/web/viewer.html`。这里直接调用
 * pdfjs-dist 把当前页画到 canvas，工具栏按原站截图复刻（上一页 / 页码 /
 * 下一页 / 缩小 / 放大 / 适合宽度 / 下载 / 新窗口打开），不依赖浏览器内置
 * PDF 阅读器，所以工具栏样式、浅灰底在各浏览器一致。
 */
export function PdfDocument({ src, height, title }: PdfDocumentProps) {
  // PDF 原件本身是白纸，阅读器始终用浅色工具栏（跟原站 pdfjs 一致），
  // 深色主题下也不跟着变，避免图标与纸面撞色。
  const iconColor = gray[700]

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [width, setWidth] = useState(0)
  const [error, setError] = useState<null | string>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const compact = width > 0 && width < COMPACT_WIDTH
  const pageWidth = Math.max(240, width - PAGE_PADDING * 2)

  useEffect(() => {
    if (!src) return
    let cancelled = false
    setDoc(null)
    setError(null)
    setPage(1)
    setZoom(1)
    const task = getDocument({ url: src })
    task.promise
      .then((loaded) => {
        if (cancelled) return
        setDoc(loaded)
        setPages(loaded.numPages)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : '原件解析失败')
      })
    return () => {
      cancelled = true
      void task.destroy()
    }
  }, [src])

  useEffect(() => {
    if (!doc || !canvasRef.current || pageWidth <= 0) return
    let cancelled = false
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null
    ;(async () => {
      const current = await doc.getPage(page)
      if (cancelled || !canvasRef.current) return
      const canvas = canvasRef.current
      const context = canvas.getContext('2d')
      if (!context) return
      const base = current.getViewport({ scale: 1 })
      const fit = pageWidth / base.width
      const viewport = current.getViewport({ scale: fit * zoom })
      const ratio = window.devicePixelRatio || 1
      canvas.width = Math.floor(viewport.width * ratio)
      canvas.height = Math.floor(viewport.height * ratio)
      canvas.style.width = '100%'
      canvas.style.height = 'auto'
      renderTask = current.render({
        canvasContext: context,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
      }) as unknown as { cancel: () => void; promise: Promise<void> }
      await renderTask.promise
    })().catch((err: unknown) => {
      if (cancelled) return
      const name = (err as { name?: string } | null)?.name
      if (name === 'RenderingCancelledException') return
      setError(err instanceof Error ? err.message : '原件渲染失败')
    })
    return () => {
      cancelled = true
      renderTask?.cancel()
    }
  }, [doc, page, zoom, pageWidth])

  const download = () => {
    if (!src) return
    const link = document.createElement('a')
    link.href = src
    link.download = title
    document.body.append(link)
    link.click()
    link.remove()
  }

  const openInNewTab = () => {
    if (!src) return
    window.open(src, '_blank', 'noopener')
  }

  return (
    <YStack
      width="100%"
      rounded={8}
      borderWidth={1}
      borderColor="$borderColor"
      overflow="hidden"
      bg="$gray2"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <XStack
        width="100%"
        height={40}
        px={compact ? 4 : 8}
        gap={2}
        items="center"
        bg="$gray3"
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <ToolButton
          label="上一页"
          disabled={page <= 1}
          onPress={() => setPage((current) => Math.max(1, current - 1))}
        >
          <ChevronLeft size={16} color={iconColor} />
        </ToolButton>
        <Text fontSize={13} color="$color" minW={compact ? 44 : 54} style={{ textAlign: 'center' }}>
          {page} / {pages}
        </Text>
        <ToolButton
          label="下一页"
          disabled={page >= pages}
          onPress={() => setPage((current) => Math.min(pages, current + 1))}
        >
          <ChevronRight size={16} color={iconColor} />
        </ToolButton>

        <YStack width={1} height={18} bg="$borderColor" mx={compact ? 2 : 6} />

        <ToolButton
          label="缩小"
          disabled={zoom <= MIN_ZOOM}
          onPress={() => setZoom((current) => clampZoom(current - ZOOM_STEP))}
        >
          <Minus size={16} color={iconColor} />
        </ToolButton>
        {compact ? null : (
          <Text fontSize={13} color="$color" minW={44} style={{ textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </Text>
        )}
        <ToolButton
          label="放大"
          disabled={zoom >= MAX_ZOOM}
          onPress={() => setZoom((current) => clampZoom(current + ZOOM_STEP))}
        >
          <Plus size={16} color={iconColor} />
        </ToolButton>
        {compact ? null : (
          <Text
            fontSize={13}
            color="$color"
            px={8}
            py={4}
            rounded={4}
            cursor="pointer"
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.6 }}
            onPress={() => setZoom(1)}
          >
            适合宽度
          </Text>
        )}

        <XStack flex={1} />

        <ToolButton label="下载 PDF" onPress={download}>
          <Download size={16} color={iconColor} />
        </ToolButton>
        {compact ? null : (
          <ToolButton label="在新窗口打开" onPress={openInNewTab}>
            <ExternalLink size={16} color={iconColor} />
          </ToolButton>
        )}
      </XStack>

      <ScrollView maxH={height} showsVerticalScrollIndicator>
        <YStack width="100%" p={PAGE_PADDING} items="center" position="relative">
          {!src ? (
            <YStack height={Math.max(200, height - 72)} items="center" justify="center" gap={10}>
              <Spinner size="large" color="$gray9" />
              <Text fontSize={13} color="$gray10">
                正在加载确认单原件…
              </Text>
            </YStack>
          ) : error ? (
            <YStack py={40} items="center" gap={6}>
              <Text fontSize={14} color="$color">
                原件加载失败
              </Text>
              <Text fontSize={12} color="$gray10">
                {error}
              </Text>
            </YStack>
          ) : (
            <>
              {createElement('canvas', {
                ref: canvasRef,
                'aria-label': title,
                role: 'img',
                style: {
                  display: 'block',
                  width: '100%',
                  height: 'auto',
                  background: '#ffffff',
                  boxShadow: '0 2px 10px rgba(15, 23, 42, 0.12)',
                },
              })}
              {doc ? null : (
                <YStack position="absolute" t={0} b={0} l={0} r={0} items="center" justify="center">
                  <Spinner size="large" color="$gray9" />
                </YStack>
              )}
            </>
          )}
        </YStack>
      </ScrollView>
    </YStack>
  )
}
