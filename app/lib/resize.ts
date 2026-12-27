/** Per-image resize targets. Oriented source pixels only. */
import { LimitError, limits, size, type Size } from './image-math'

export type ResizeMode = 'pixels' | 'percent'
export type BatchFit = 'fit' | 'stretch'
export type EditedSide = 'width' | 'height'

export const DEFAULT_QUALITY = 90
export const PERCENT_PRESETS = [25, 50, 75, 100, 150, 200] as const
export const ENLARGE_REQUIRED = 'The requested size is larger than your original image. Enable enlargement to continue.'
export const ENLARGE_PERCENT = 'Percentages above 100% need enlargement. Enable enlargement to continue.'
export const ENLARGE_WARNING =
  'Enlarging an image increases its dimensions but cannot restore missing detail. The result may appear blurry.'
export const AREA_LIMIT = 'Output exceeds the 32-megapixel limit.'
export const SIDE_LIMIT = 'Maximum dimension is 8192 pixels.'

export type ParseFailure = {
  ok: false
  empty: boolean
  message: string
}

export type PixelParse = { ok: true; value: number } | ParseFailure
export type PercentParse = { ok: true; value: number } | ParseFailure

export interface ResizePlanOptions {
  mode: ResizeMode
  width: number
  height: number
  percent: number
  lock: boolean
  batchMode: BatchFit
  enlarge: boolean
  single: boolean
  edited: EditedSide
}

export interface ResizePlan {
  ok: boolean
  size?: Size
  unchanged: boolean
  enlarged: boolean
  blocked: boolean
  message?: string
}

const WHOLE = /^-?\d+$/
const SCIENTIFIC = /[eE]/

function fail(message: string, empty = false): ParseFailure {
  return { ok: false, empty, message }
}

export function parsePixelInput(raw: string, field: EditedSide): PixelParse {
  const text = raw.trim()
  const label = field === 'width' ? 'width' : 'height'
  if (!text) return fail(field === 'width' ? 'Enter a width.' : 'Enter a height.', true)
  if (text.includes('.') || text.includes(',')) return fail('Enter a whole number.')
  if (SCIENTIFIC.test(text) || text.startsWith('+') || !WHOLE.test(text)) return fail('Enter a whole number.')
  const value = Number(text)
  if (!Number.isFinite(value) || !Number.isSafeInteger(value)) return fail(SIDE_LIMIT)
  if (value < 1) return fail('Dimensions must be at least 1 pixel.')
  if (value > limits.side) return fail(SIDE_LIMIT)
  void label
  return { ok: true, value }
}

export function parsePercentInput(raw: string): PercentParse {
  const text = raw.trim()
  if (!text) return fail('Enter a percentage.', true)
  if (SCIENTIFIC.test(text) || text.includes('.') || text.includes(',') || text.startsWith('+') || !WHOLE.test(text)) {
    return fail(text.includes('.') || text.includes(',') ? 'Enter a whole number.' : 'Enter a whole number.')
  }
  const value = Number(text)
  if (!Number.isSafeInteger(value) || !Number.isFinite(value)) return fail('Enter a whole-number percentage from 1 to 400.')
  if (value < 1) return fail('Percentage must be at least 1.')
  if (value > 400) return fail('Percentage must be 400 or less.')
  return { ok: true, value }
}

function roundPixel(n: number) {
  return Math.max(1, Math.round(n))
}

function checkedSize(w: number, h: number): { size?: Size; message?: string } {
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1) {
    return { message: 'Dimensions must be at least 1 pixel.' }
  }
  if (w > limits.side || h > limits.side) return { message: SIDE_LIMIT }
  if (w * h > limits.pixels) return { message: AREA_LIMIT }
  return { size: { w, h } }
}

function exceedsSource(source: Size, output: Size) {
  return output.w > source.w || output.h > source.h
}

export function lockedFromSource(source: Size, value: number, edited: EditedSide): Size | undefined {
  if (edited === 'width') {
    const next = checkedSize(value, roundPixel((value * source.h) / source.w))
    return next.size
  }
  const next = checkedSize(roundPixel((value * source.w) / source.h), value)
  return next.size
}

export function planResize(source: Size, options: ResizePlanOptions): ResizePlan {
  size(source.w, source.h)
  let target: Size | undefined
  if (options.mode === 'percent') {
    if (!Number.isSafeInteger(options.percent) || options.percent < 1 || options.percent > 400) {
      return { ok: false, unchanged: false, enlarged: false, blocked: true, message: 'Enter a whole-number percentage from 1 to 400.' }
    }
    const checked = checkedSize(roundPixel((source.w * options.percent) / 100), roundPixel((source.h * options.percent) / 100))
    if (!checked.size) return { ok: false, unchanged: false, enlarged: false, blocked: true, message: checked.message }
    target = checked.size
  } else if (options.single && options.lock) {
    const control = options.edited === 'height' ? options.height : options.width
    if (!Number.isSafeInteger(control) || control < 1) {
      return { ok: false, unchanged: false, enlarged: false, blocked: true, message: 'Enter a width.' }
    }
    const locked = lockedFromSource(source, control, options.edited)
    const checked = locked ? checkedSize(locked.w, locked.h) : { message: AREA_LIMIT }
    if (!checked.size) return { ok: false, unchanged: false, enlarged: false, blocked: true, message: checked.message }
    target = checked.size
  } else if (options.single || options.batchMode === 'stretch') {
    const checked = checkedSize(options.width, options.height)
    if (!checked.size) return { ok: false, unchanged: false, enlarged: false, blocked: true, message: checked.message }
    target = checked.size
  } else {
    const box = checkedSize(options.width, options.height)
    if (!box.size) return { ok: false, unchanged: false, enlarged: false, blocked: true, message: box.message }
    const k = Math.min(box.size.w / source.w, box.size.h / source.h, options.enlarge ? Infinity : 1)
    const checked = checkedSize(roundPixel(source.w * k), roundPixel(source.h * k))
    if (!checked.size) return { ok: false, unchanged: false, enlarged: false, blocked: true, message: checked.message }
    target = checked.size
  }

  const enlarged = exceedsSource(source, target)
  const unchanged = target.w === source.w && target.h === source.h
  if (enlarged && !options.enlarge) {
    return {
      ok: false,
      size: target,
      unchanged: false,
      enlarged: true,
      blocked: true,
      message: options.mode === 'percent' ? ENLARGE_PERCENT : ENLARGE_REQUIRED,
    }
  }
  return { ok: true, size: target, unchanged, enlarged, blocked: false }
}

export function lockedSize(source: Size, next: Partial<Size>, changed: EditedSide) {
  size(source.w, source.h)
  if (changed === 'width') {
    const w = next.w ?? source.w
    return size(w, roundPixel((w * source.h) / source.w))
  }
  const h = next.h ?? source.h
  return size(roundPixel((h * source.w) / source.h), h)
}

export function outputSize(
  source: Size,
  options: {
    mode: ResizeMode
    width: number
    height: number
    percent: number
    lock: boolean
    stretch: boolean
    enlarge: boolean
    single: boolean
    edited?: EditedSide
  },
) {
  const plan = planResize(source, {
    mode: options.mode,
    width: options.width,
    height: options.height,
    percent: options.percent,
    lock: options.lock,
    batchMode: options.stretch ? 'stretch' : 'fit',
    enlarge: options.enlarge,
    single: options.single,
    edited: options.edited || 'width',
  })
  if (!plan.ok || !plan.size) throw new LimitError(plan.message || 'Use dimensions up to 8192 px per side and 32 megapixels total.')
  return plan.size
}

export function canReuseOriginal(options: {
  sourceFormat: string
  outputFormat: string
  sameSize: boolean
  quality: number
  formatChoice: 'keep' | string
  orientation: number
  backgroundChanged: boolean
}) {
  if (!options.sameSize) return false
  if (options.sourceFormat !== options.outputFormat) return false
  if (options.orientation !== 1) return false
  if (options.outputFormat !== 'png' && options.quality !== DEFAULT_QUALITY) return false
  if (options.backgroundChanged) return false
  return options.formatChoice === 'keep' || options.formatChoice === options.sourceFormat
}
