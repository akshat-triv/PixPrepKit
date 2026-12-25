/** Compressor helpers. Byte targets use decimal KB/MB. */
import { compressToTarget } from './target-size'
import { canvas2d, encodeRaster, type StillFormat } from './image-io'
import { scaled, size, type Size } from './image-math'

export type CompressMode = 'quality' | 'target'
export type SizeUnit = 'KB' | 'MB'

export const TARGET_PRESETS = [
  { label: '20 KB', value: 20, unit: 'KB' as const },
  { label: '50 KB', value: 50, unit: 'KB' as const },
  { label: '100 KB', value: 100, unit: 'KB' as const },
  { label: '200 KB', value: 200, unit: 'KB' as const },
  { label: '500 KB', value: 500, unit: 'KB' as const },
  { label: '1 MB', value: 1, unit: 'MB' as const },
]

export function targetBytes(value: number, unit: SizeUnit) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('Enter a positive target size.')
  const bytes = Math.round(unit === 'MB' ? value * 1_000_000 : value * 1000)
  if (!Number.isSafeInteger(bytes) || bytes < 1) throw new RangeError('Enter a positive target size.')
  return bytes
}

export function savingsPercent(original: number, output: number) {
  if (!Number.isFinite(original) || original <= 0) return null
  return ((original - output) / original) * 100
}

export function defaultFormat(input: StillFormat, webp: boolean): StillFormat {
  if (input === 'webp' && !webp) return 'jpeg'
  return input
}

export function drawSource(
  bitmap: ImageBitmap,
  output: Size,
  format: StillFormat,
  background: string,
) {
  size(output.w, output.h)
  const canvas = canvas2d(output.w, output.h)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  if (format === 'jpeg') {
    ctx.fillStyle = background || '#ffffff'
    ctx.fillRect(0, 0, output.w, output.h)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, output.w, output.h)
  return canvas
}

export async function encodeCompressed(
  bitmap: ImageBitmap,
  options: {
    format: StillFormat
    quality: number
    mode: CompressMode
    target?: number
    output: Size
    background: string
    signal?: AbortSignal
  },
) {
  const canvas = drawSource(bitmap, options.output, options.format, options.background)
  try {
    options.signal?.throwIfAborted()
    if (options.format === 'png' || options.mode === 'quality') {
      const quality = options.format === 'png' ? 1 : Math.min(1, Math.max(0.1, options.quality / 100))
      const blob = await encodeRaster(canvas, options.format, quality)
      options.signal?.throwIfAborted()
      return {
        blob,
        quality: options.format === 'png' ? null : Math.round(quality * 100),
        met: options.mode === 'quality' || !options.target ? true : blob.size <= options.target,
        attempts: 1,
      }
    }
    if (!options.target) throw new RangeError('Enter a positive target size.')
    const result = await compressToTarget(
      (quality) => encodeRaster(canvas, options.format, quality),
      options.target,
      options.signal,
    )
    return { blob: result.file, quality: result.quality, met: result.met, attempts: result.attempts }
  } finally {
    canvas.width = 0
  }
}

export function reducedSize(source: Size, percent: number) {
  return scaled(source, percent)
}
