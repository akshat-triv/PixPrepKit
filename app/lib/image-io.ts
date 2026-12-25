/** Shared still-image IO. Header inspection happens before decode allocation. */
import { limits, size, type Size } from './image-math'

export type StillFormat = 'jpeg' | 'png' | 'webp'
export const MIME: Record<StillFormat, 'image/jpeg' | 'image/png' | 'image/webp'> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}
export const EXT: Record<StillFormat, string> = { jpeg: 'jpg', png: 'png', webp: 'webp' }

export class ImageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImageError'
  }
}

export interface HeaderInfo {
  format: StillFormat
  mime: (typeof MIME)[StillFormat]
  width?: number
  height?: number
  orientation: number
  animated: boolean
  alpha: boolean
  mimeFallback: boolean
}

export interface DecodedImage {
  bitmap: ImageBitmap
  format: StillFormat
  mime: HeaderInfo['mime']
  width: number
  height: number
  orientation: number
  alpha: boolean
  bytes: number
  mimeFallback: boolean
}

const STILL = 'Select a still JPG, PNG or WebP image.'
const ANIMATED = 'Please select a still image.'
const UNREADABLE = 'Your browser could not read this image.'
const TOO_LARGE = 'Choose an image under 25 MB.'
const BAD_DIMS = 'Use whole dimensions up to 8192 px per side and 32 megapixels total.'

export function formatBytes(n: number) {
  if (!Number.isFinite(n) || n < 0) return '0 kB'
  return n > 1e6 ? (n / 1e6).toFixed(2) + ' MB' : (n / 1000).toFixed(1) + ' kB'
}

export function publicMessage(error: unknown) {
  if (error instanceof ImageError || error instanceof RangeError) return error.message
  if (error instanceof DOMException && error.name === 'AbortError') return 'Cancelled.'
  return 'Something went wrong. Try again.'
}

export function sniffFormat(bytes: Uint8Array): StillFormat | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
    return 'png'
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return 'webp'
}

function u16be(bytes: Uint8Array, offset: number) {
  return (bytes[offset]! << 8) | bytes[offset + 1]!
}
function u16le(bytes: Uint8Array, offset: number) {
  return bytes[offset]! | (bytes[offset + 1]! << 8)
}
function u32be(bytes: Uint8Array, offset: number) {
  return (
    ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>>
    0
  )
}
function u32le(bytes: Uint8Array, offset: number) {
  return (
    (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>>
    0
  )
}
function fourcc(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!)
}

function jpegOrientation(payload: Uint8Array) {
  if (payload.length < 14) return 1
  const start =
    payload[0] === 0x45 && payload[1] === 0x78 && payload[2] === 0x69 && payload[3] === 0x66 ? 6 : 0
  if (start + 8 > payload.length) return 1
  const le = payload[start] === 0x49 && payload[start + 1] === 0x49
  const be = payload[start] === 0x4d && payload[start + 1] === 0x4d
  if (!le && !be) return 1
  const read16 = (o: number) => (le ? u16le(payload, o) : u16be(payload, o))
  const read32 = (o: number) => (le ? u32le(payload, o) : u32be(payload, o))
  const ifd = start + read32(start + 4)
  if (ifd + 2 > payload.length) return 1
  const count = read16(ifd)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > payload.length) break
    if (read16(entry) === 0x0112) {
      const value = read16(entry + 8)
      return value >= 1 && value <= 8 ? value : 1
    }
  }
  return 1
}

function inspectJpeg(bytes: Uint8Array): Omit<HeaderInfo, 'mimeFallback' | 'mime' | 'format'> {
  if (bytes.length < 4) throw new ImageError(STILL)
  let orientation = 1
  let width: number | undefined
  let height: number | undefined
  let offset = 2
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) throw new ImageError(STILL)
    while (offset < bytes.length && bytes[offset] === 0xff) offset++
    if (offset >= bytes.length) break
    const marker = bytes[offset]!
    offset++
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 2 > bytes.length) throw new ImageError(STILL)
    const length = u16be(bytes, offset)
    if (length < 2 || offset + length > bytes.length) throw new ImageError(STILL)
    const payload = bytes.subarray(offset + 2, offset + length)
    if (marker === 0xe1) orientation = jpegOrientation(payload) || orientation
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (payload.length < 5) throw new ImageError(STILL)
      height = u16be(payload, 1)
      width = u16be(payload, 3)
      break
    }
    if (marker === 0xda) break
    offset += length
  }
  if (width == null || height == null) throw new ImageError(STILL)
  return { width, height, orientation, animated: false, alpha: false }
}

function inspectPng(bytes: Uint8Array): Omit<HeaderInfo, 'mimeFallback' | 'mime' | 'format'> {
  if (bytes.length < 24) throw new ImageError(STILL)
  let offset = 8
  let width: number | undefined
  let height: number | undefined
  let animated = false
  let alpha = false
  let sawHdr = false
  while (offset + 12 <= bytes.length) {
    const length = u32be(bytes, offset)
    const type = fourcc(bytes, offset + 4)
    const next = offset + 12 + length
    if (length > bytes.length || next > bytes.length) throw new ImageError(STILL)
    if (type === 'IHDR') {
      if (length !== 13) throw new ImageError(STILL)
      width = u32be(bytes, offset + 8)
      height = u32be(bytes, offset + 12)
      const color = bytes[offset + 17]!
      alpha = color === 4 || color === 6
      sawHdr = true
    } else if (type === 'tRNS') alpha = true
    else if (type === 'acTL') animated = true
    else if (type === 'IDAT' || type === 'IEND') break
    offset = next
  }
  if (!sawHdr) throw new ImageError(STILL)
  return { width, height, orientation: 1, animated, alpha }
}

function inspectWebp(bytes: Uint8Array): Omit<HeaderInfo, 'mimeFallback' | 'mime' | 'format'> {
  if (bytes.length < 16) throw new ImageError(STILL)
  let offset = 12
  let width: number | undefined
  let height: number | undefined
  let animated = false
  let alpha = false
  while (offset + 8 <= bytes.length) {
    const type = fourcc(bytes, offset)
    const length = u32le(bytes, offset + 4)
    const data = offset + 8
    const next = data + length + (length & 1)
    if (length > bytes.length || data + length > bytes.length) throw new ImageError(STILL)
    if (type === 'VP8X') {
      if (length < 10) throw new ImageError(STILL)
      const flags = bytes[data]!
      animated = Boolean(flags & 0x02)
      alpha = Boolean(flags & 0x10)
      width = 1 + bytes[data + 4]! + (bytes[data + 5]! << 8) + (bytes[data + 6]! << 16)
      height = 1 + bytes[data + 7]! + (bytes[data + 8]! << 8) + (bytes[data + 9]! << 16)
    } else if (type === 'ANIM' || type === 'ANMF') animated = true
    else if (type === 'ALPH') alpha = true
    else if (type === 'VP8 ' && length >= 10 && width == null) {
      if (bytes[data + 3] === 0x9d && bytes[data + 4] === 0x01 && bytes[data + 5] === 0x2a) {
        width = u16le(bytes, data + 6) & 0x3fff
        height = u16le(bytes, data + 8) & 0x3fff
      }
    } else if (type === 'VP8L' && length >= 5 && width == null) {
      if (bytes[data] !== 0x2f) throw new ImageError(STILL)
      const bits = u32le(bytes, data + 1)
      width = (bits & 0x3fff) + 1
      height = ((bits >> 14) & 0x3fff) + 1
      alpha = alpha || Boolean(bits & 0x10000000)
    }
    offset = next
  }
  if (width == null || height == null) throw new ImageError(STILL)
  return { width, height, orientation: 1, animated, alpha }
}

export function inspectBytes(bytes: Uint8Array, declaredType = ''): HeaderInfo {
  const format = sniffFormat(bytes)
  if (!format) throw new ImageError(STILL)
  const parsed = format === 'jpeg' ? inspectJpeg(bytes) : format === 'png' ? inspectPng(bytes) : inspectWebp(bytes)
  if (parsed.animated) throw new ImageError(ANIMATED)
  if (parsed.width != null && parsed.height != null) {
    try {
      size(parsed.width, parsed.height)
    } catch {
      throw new ImageError(BAD_DIMS)
    }
  }
  const mime = MIME[format]
  const normalized = declaredType === 'image/jpg' ? 'image/jpeg' : declaredType
  return {
    format,
    mime,
    ...parsed,
    mimeFallback: !normalized || normalized !== mime,
  }
}

export function orientedSize(header: Pick<HeaderInfo, 'width' | 'height' | 'orientation'>): Size | undefined {
  if (header.width == null || header.height == null) return
  if (header.orientation >= 5 && header.orientation <= 8) return size(header.height, header.width)
  return size(header.width, header.height)
}

export async function readHeader(file: Blob, declaredType = '') {
  if (file.size > limits.bytes) throw new ImageError(TOO_LARGE)
  if (file.size < 12) throw new ImageError(STILL)
  const bytes = new Uint8Array(await file.arrayBuffer())
  return inspectBytes(bytes, declaredType)
}

export async function validateInput(file: File, maxBytes = limits.bytes) {
  if (file.size > maxBytes) throw new ImageError(TOO_LARGE)
  return readHeader(file, file.type)
}

function throwIfAborted(signal?: AbortSignal) {
  signal?.throwIfAborted()
}

export async function decodeImage(file: File, signal?: AbortSignal): Promise<DecodedImage> {
  throwIfAborted(signal)
  const header = await validateInput(file)
  throwIfAborted(signal)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new ImageError(UNREADABLE)
  }
  try {
    throwIfAborted(signal)
    size(bitmap.width, bitmap.height)
    const expected = orientedSize(header)
    if (expected && (bitmap.width !== expected.w || bitmap.height !== expected.h)) {
      // Keep the decoded pixels; orientation metadata can be missing or already applied.
      size(bitmap.width, bitmap.height)
    }
  } catch (error) {
    bitmap.close()
    throw error instanceof ImageError ? error : new ImageError(BAD_DIMS)
  }
  return {
    bitmap,
    format: header.format,
    mime: header.mime,
    width: bitmap.width,
    height: bitmap.height,
    orientation: header.orientation,
    alpha: header.alpha,
    bytes: file.size,
    mimeFallback: header.mimeFallback,
  }
}

export function createPreviewUrl(blob: Blob) {
  return URL.createObjectURL(blob)
}

export function revokePreviewUrl(url: string | undefined) {
  if (url) URL.revokeObjectURL(url)
}

export async function verifyRasterBlob(blob: Blob, expected?: StillFormat) {
  if (!blob || blob.size < 12) throw new ImageError('The exported file was empty.')
  const header = inspectBytes(new Uint8Array(await blob.arrayBuffer()), blob.type)
  if (expected && header.format !== expected)
    throw new ImageError('Your browser could not export this format. Try another format or a smaller image.')
  if (blob.type && blob.type !== header.mime && !(header.format === 'jpeg' && blob.type === 'image/jpg'))
    throw new ImageError('Your browser could not export this format. Try another format or a smaller image.')
  return header
}

export async function encodeRaster(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  format: StillFormat,
  quality = 0.92,
) {
  const mime = MIME[format]
  const blob = await new Promise<Blob | null>((resolve) => {
    if ('convertToBlob' in canvas) {
      void canvas.convertToBlob({ type: mime, quality }).then(resolve, () => resolve(null))
      return
    }
    canvas.toBlob(resolve, mime, quality)
  })
  if (!blob) throw new ImageError('Your browser could not export this format. Try another format or a smaller image.')
  await verifyRasterBlob(blob, format)
  return blob
}

export async function detectEncoderSupport() {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const result = { jpeg: false, png: false, webp: false }
  for (const format of ['jpeg', 'png', 'webp'] as const) {
    try {
      await encodeRaster(canvas, format, 0.8)
      result[format] = true
    } catch {
      result[format] = false
    }
  }
  canvas.width = 0
  return result
}

export function canvas2d(width: number, height: number) {
  size(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

export function safeDownloadName(source: string, suffix: string, format: StillFormat | 'pdf') {
  const base =
    source
      .replace(/^.*[/\\]/, '')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'image'
  const ext = format === 'pdf' ? 'pdf' : EXT[format]
  return base + suffix + '.' + ext
}

export function downloadBlob(blob: Blob, filename: string, holdMs = 30000) {
  const url = createPreviewUrl(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  if (import.meta.client) {
    const format = filename.endsWith('.pdf')
      ? 'pdf'
      : filename.endsWith('.webp')
        ? 'webp'
        : filename.endsWith('.jpg') || filename.endsWith('.jpeg')
          ? 'jpeg'
          : filename.endsWith('.zip')
            ? 'zip'
            : 'png'
    try {
      useNuxtApp().$analytics?.download(format)
    } catch {
      /* analytics is optional */
    }
  }
  link.click()
  setTimeout(() => revokePreviewUrl(url), holdMs)
  return url
}
