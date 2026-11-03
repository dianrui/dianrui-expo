import { Platform } from 'react-native'

export type PdfDocumentProps = {
  /** `blob:` 地址，由 `getEnergyConfirmationPdf` 取回的原件生成 */
  src?: null | string
  height: number
  /** 原件名（下载用）与读屏名称 */
  title: string
}

/**
 * 确认单原件预览（原生端占位）。
 *
 * pdfjs-dist 只能在 Web 的 canvas 上渲染，原生端（iOS / Android App）没有
 * 内置 PDF 阅读器。页面会在原生端改显示「在浏览器中打开」的说明卡片，
 * 因此这里什么都不渲染；保留同名导出是为了平台文件的类型一致。
 */
export function PdfDocument(_props: PdfDocumentProps) {
  if (Platform.OS === 'web') return null
  return null
}
