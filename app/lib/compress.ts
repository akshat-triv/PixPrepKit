/** Compressor helpers. Byte targets use decimal KB/MB. */
import { compressToTarget } from './target-size'
import { canvas2d, encodeRaster, type StillFormat } from './image-io'
import { scaled, size, type Size } from './image-math'

export type CompressMode = 'quality' | 'target'
export type SizeUnit = 'KB' | 'MB'
export type PngMode = 'smart' | 'lossless'
export type PngStrength = 'gentle' | 'balanced' | 'strong'

export const TARGET_PRESETS = [
  { label: '20 KB', value: 20, unit: 'KB' as const },
  { label: '50 KB', value: 50, unit: 'KB' as const },
  { label: '100 KB', value: 100, unit: 'KB' as const },
  { label: '200 KB', value: 200, unit: 'KB' as const },
  { label: '500 KB', value: 500, unit: 'KB' as const },
  { label: '1 MB', value: 1, unit: 'MB' as const },
]

export const PNG_STRENGTH_COLORS: Record<PngStrength, number> = {
  gentle: 256,
  balanced: 128,
  strong: 64,
}

export const PNG_TARGET_COLORS = [256, 128, 64] as const
export const MAX_COLOR_TRIALS = 12
export const MAX_RESIZE_SIZES = 8
export const MIN_LONGEST_SIDE = 128
export const MIN_SHORT_SIDE = 8

const DECIMAL_TARGET = /^(?:\d+(?:\.\d+)?|\.\d+)$/

export function parseTargetBytes(raw: string | number, unit: SizeUnit) {
  const text = typeof raw === 'number' ? String(raw) : raw.trim()
  if (!text) throw new RangeError('Enter a positive target size.')
  if (typeof raw !== 'number' && !DECIMAL_TARGET.test(text)) {
    throw new RangeError('Enter a positive target size.')
  }
  const value = Number(text)
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('Enter a positive target size.')
  const exact = unit === 'MB' ? value * 1_000_000 : value * 1000
  if (!Number.isFinite(exact) || exact > Number.MAX_SAFE_INTEGER) throw new RangeError('Enter a smaller target size.')
  const bytes = Math.round(exact)
  if (!Number.isSafeInteger(bytes) || bytes < 1) throw new RangeError('Enter a target of at least 1 byte.')
  return bytes
}

export function targetBytes(value: number, unit: SizeUnit) {
  return parseTargetBytes(value, unit)
}

export function meetsBudget(bytes: number, budget: number) {
  return Number.isSafeInteger(bytes) && Number.isSafeInteger(budget) && bytes <= budget
}

export function savingsPercent(original: number, output: number) {
  if (!Number.isFinite(original) || original <= 0) return null
  return ((original - output) / original) * 100
}

export function sizeChangeLabel(original: number, output: number) {
  const saved = savingsPercent(original, output)
  if (saved == null) return ''
  if (output < original) return saved.toFixed(1) + '% saved'
  if (output > original) {
    const growth = ((output - original) / original) * 100
    if (growth < 0.05) {
      const extra = output - original
      return extra === 1 ? '1 byte larger' : extra.toLocaleString('en-US') + ' bytes larger'
    }
    return growth.toFixed(1) + '% larger'
  }
  return 'Same size'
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
    return { blob: result.file, quality: result.quality, met: result.file.size <= options.target, attempts: result.attempts }
  } finally {
    canvas.width = 0
  }
}

export function reducedSize(source: Size, percent: number) {
  return scaled(source, percent)
}

export function sizeAtLongest(source: Size, longest: number) {
  const current = Math.max(source.w, source.h)
  const cap = Math.max(1, Math.min(current, Math.round(longest)))
  const scale = cap / current
  return size(Math.max(1, Math.round(source.w * scale)), Math.max(1, Math.round(source.h * scale)))
}

export function minResizeSize(source: Size) {
  const longest = Math.max(source.w, source.h)
  const shortest = Math.min(source.w, source.h)
  const longFloor = Math.min(longest, MIN_LONGEST_SIDE)
  const shortFloor = Math.min(shortest, MIN_SHORT_SIDE)
  const fromShort = shortest === 0 ? 1 : Math.ceil((shortFloor * longest) / shortest)
  return sizeAtLongest(source, Math.max(longFloor, fromShort, 1))
}

export function nextResizeSize(source: Size, current: Size, measured: number, target: number) {
  const min = minResizeSize(source)
  const minLongest = Math.max(min.w, min.h)
  const currentLongest = Math.max(current.w, current.h)
  if (currentLongest <= minLongest) return
  const ratio = measured > 0 ? Math.sqrt(target / measured) * 0.95 : 0.7
  let nextLongest = Math.floor(currentLongest * Math.min(0.95, Math.max(0.05, ratio)))
  if (nextLongest >= currentLongest) nextLongest = currentLongest - 1
  nextLongest = Math.max(minLongest, nextLongest)
  let next = sizeAtLongest(source, nextLongest)
  if (next.w === current.w && next.h === current.h) {
    if (currentLongest - 1 < minLongest) return
    next = sizeAtLongest(source, currentLongest - 1)
  }
  if (next.w === current.w && next.h === current.h) return
  return next
}

export function resizeLadder(source: Size, measured: number, target: number) {
  const sizes: Size[] = []
  let current = source
  let bytes = measured
  const seen = new Set([source.w + 'x' + source.h])
  while (sizes.length < MAX_RESIZE_SIZES) {
    const next = nextResizeSize(source, current, bytes, target)
    if (!next) break
    const key = next.w + 'x' + next.h
    if (seen.has(key)) break
    seen.add(key)
    sizes.push(next)
    current = next
    bytes = Math.max(1, Math.round(bytes * (next.w / source.w) * (next.h / source.h)))
  }
  const floor = minResizeSize(source)
  const floorKey = floor.w + 'x' + floor.h
  if (!seen.has(floorKey) && (floor.w !== source.w || floor.h !== source.h)) {
    if (sizes.length >= MAX_RESIZE_SIZES) sizes[sizes.length - 1] = floor
    else sizes.push(floor)
  }
  return sizes.slice(0, MAX_RESIZE_SIZES)
}

export interface RankedCandidate {
  bytes: number
  width: number
  height: number
  fidelity: number
  met: boolean
}

export function compareCandidates(mode: CompressMode, a: RankedCandidate, b: RankedCandidate) {
  if (a.met !== b.met) return a.met ? -1 : 1
  if (mode === 'target' && a.met && b.met) {
    const areaA = a.width * a.height
    const areaB = b.width * b.height
    if (areaA !== areaB) return areaB - areaA
    if (a.fidelity !== b.fidelity) return b.fidelity - a.fidelity
    return a.bytes - b.bytes
  }
  if (mode === 'quality') {
    if (a.bytes !== b.bytes) return a.bytes - b.bytes
    return b.fidelity - a.fidelity
  }
  if (a.bytes !== b.bytes) return a.bytes - b.bytes
  return b.fidelity - a.fidelity
}

export function pickBestCandidate<T extends RankedCandidate>(mode: CompressMode, candidates: T[]) {
  return [...candidates].sort((a, b) => compareCandidates(mode, a, b))[0]
}

export function originalEligible(options: {
  sourceFormat: StillFormat
  outputFormat: StillFormat
  resized: boolean
  quantized: boolean
}) {
  return options.sourceFormat === options.outputFormat && !options.resized && !options.quantized
}

export function uniqueDownloadName(name: string, used: Set<string>) {
  if (!used.has(name)) {
    used.add(name)
    return name
  }
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let i = 2
  let next = base + '-' + i + ext
  while (used.has(next)) {
    i += 1
    next = base + '-' + i + ext
  }
  used.add(next)
  return next
}
