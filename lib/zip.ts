/**
 * 无依赖的 ZIP 打包（store 模式，不压缩）。
 *
 * 「一键下载」要把多份官方账单 PDF 合成一个压缩包，项目里没有引入 JSZip，
 * 而 PDF 本身已经是压缩过的二进制，再 deflate 一次收益极小。这里按 PKZIP
 * 规范只写 local file header + 文件内容 + central directory + EOCD，文件名
 * 用 UTF-8（置通用标志位 bit 11），任何解压工具都能打开。
 *
 * 仅 Web 端使用（`URL.createObjectURL` 下载）。
 */

const LOCAL_HEADER_SIGNATURE = 0x04034b50
const CENTRAL_HEADER_SIGNATURE = 0x02014b50
const EOCD_SIGNATURE = 0x06054b50
/** 通用标志位 bit 11：文件名为 UTF-8 */
const UTF8_FILENAME_FLAG = 0x0800
/** 压缩方式：0 = 不压缩（store） */
const STORE_METHOD = 0
/** 解压所需版本 2.0（store + UTF-8 文件名） */
const ZIP_VERSION = 20
const LOCAL_HEADER_SIZE = 30
const CENTRAL_HEADER_SIZE = 46
const EOCD_SIZE = 22

let crcTable: Uint32Array | null = null

function crc32Table(): Uint32Array {
  if (crcTable) return crcTable
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  crcTable = table
  return table
}

/** PKZIP CRC-32（多项式 0xEDB88320，初值/结果取反） */
export function crc32(bytes: Uint8Array): number {
  const table = crc32Table()
  let crc = 0xffffffff
  for (let index = 0; index < bytes.length; index += 1) {
    crc = table[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** JS Date -> MS-DOS 时间 / 日期（1980 纪元，2 秒粒度） */
function dosTimestamp(date: Date) {
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    (Math.floor(date.getSeconds() / 2) & 0x1f)
  const day =
    (((date.getFullYear() - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f)
  return { date: day, time }
}

export type ZipEntry = {
  data: Uint8Array<ArrayBuffer>
  filename: string
}

/** 按给定顺序打包成 ZIP Blob */
export function createZip(entries: ZipEntry[], now = new Date()): Blob {
  const encoder = new TextEncoder()
  const stamp = dosTimestamp(now)
  const body: Uint8Array<ArrayBuffer>[] = []
  const central: Uint8Array<ArrayBuffer>[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.filename)
    const size = entry.data.length
    const checksum = crc32(entry.data)

    const header = new Uint8Array(LOCAL_HEADER_SIZE + nameBytes.length)
    const headerView = new DataView(header.buffer)
    headerView.setUint32(0, LOCAL_HEADER_SIGNATURE, true)
    headerView.setUint16(4, ZIP_VERSION, true)
    headerView.setUint16(6, UTF8_FILENAME_FLAG, true)
    headerView.setUint16(8, STORE_METHOD, true)
    headerView.setUint16(10, stamp.time, true)
    headerView.setUint16(12, stamp.date, true)
    headerView.setUint32(14, checksum, true)
    headerView.setUint32(18, size, true)
    headerView.setUint32(22, size, true)
    headerView.setUint16(26, nameBytes.length, true)
    headerView.setUint16(28, 0, true)
    header.set(nameBytes, LOCAL_HEADER_SIZE)

    body.push(header, entry.data)

    const centralEntry = new Uint8Array(CENTRAL_HEADER_SIZE + nameBytes.length)
    const centralView = new DataView(centralEntry.buffer)
    centralView.setUint32(0, CENTRAL_HEADER_SIGNATURE, true)
    centralView.setUint16(4, ZIP_VERSION, true)
    centralView.setUint16(6, ZIP_VERSION, true)
    centralView.setUint16(8, UTF8_FILENAME_FLAG, true)
    centralView.setUint16(10, STORE_METHOD, true)
    centralView.setUint16(12, stamp.time, true)
    centralView.setUint16(14, stamp.date, true)
    centralView.setUint32(16, checksum, true)
    centralView.setUint32(20, size, true)
    centralView.setUint32(24, size, true)
    centralView.setUint16(28, nameBytes.length, true)
    centralView.setUint16(30, 0, true)
    centralView.setUint16(32, 0, true)
    centralView.setUint16(34, 0, true)
    centralView.setUint16(36, 0, true)
    centralView.setUint32(38, 0, true)
    centralView.setUint32(42, offset, true)
    centralEntry.set(nameBytes, CENTRAL_HEADER_SIZE)
    central.push(centralEntry)

    offset += header.length + size
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0)
  const eocd = new Uint8Array(EOCD_SIZE)
  const eocdView = new DataView(eocd.buffer)
  eocdView.setUint32(0, EOCD_SIGNATURE, true)
  eocdView.setUint16(4, 0, true)
  eocdView.setUint16(6, 0, true)
  eocdView.setUint16(8, entries.length, true)
  eocdView.setUint16(10, entries.length, true)
  eocdView.setUint32(12, centralSize, true)
  eocdView.setUint32(16, offset, true)
  eocdView.setUint16(20, 0, true)

  return new Blob([...body, ...central, eocd], { type: 'application/zip' })
}

/** 把多份 Blob 打包成 ZIP（逐个读取，避免一次性占满内存） */
export async function zipBlobs(
  entries: Array<{ blob: Blob; filename: string }>,
  now = new Date()
): Promise<Blob> {
  const resolved: ZipEntry[] = []
  for (const entry of entries) {
    resolved.push({
      data: new Uint8Array(await entry.blob.arrayBuffer()),
      filename: entry.filename,
    })
  }
  return createZip(resolved, now)
}
