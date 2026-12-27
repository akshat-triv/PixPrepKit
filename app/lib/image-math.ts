/** Pure functions for the upgraded editors. All dimensions refer to oriented source pixels. */
export interface Size {
  w: number
  h: number
}
export type Point = { x: number; y: number }
export const limits = {
  side: 8192,
  pixels: 32_000_000,
  bytes: 25_000_000,
  batch: 20,
  batchBytes: 100_000_000,
}
/** A limit or input problem whose message is written for the user. Other RangeErrors stay internal. */
export class LimitError extends RangeError {}

export function size(w: number, h: number): Size {
  if (
    ![w, h].every((n) => Number.isSafeInteger(n) && n > 0 && n <= limits.side) ||
    w * h > limits.pixels
  )
    throw new LimitError(
      'Use dimensions up to ' + limits.side + ' px per side and ' + limits.pixels / 1e6 + ' megapixels total.',
    )
  return { w, h }
}
const round = (n: number) => Math.max(1, Math.round(n))
export function scaled(source: Size, percent: number) {
  if (!Number.isFinite(percent) || percent <= 0) throw new LimitError('Choose a positive percentage.')
  return size(round((source.w * percent) / 100), round((source.h * percent) / 100))
}
export function fit(source: Size, box: Size, enlarge = false) {
  size(source.w, source.h)
  if (![box.w, box.h].every((n) => Number.isSafeInteger(n) && n > 0)) throw new RangeError('Invalid box')
  const k = Math.min(box.w / source.w, box.h / source.h, enlarge ? Infinity : 1)
  return size(round(source.w * k), round(source.h * k))
}
export function cropRect(source: Size, rect: Point & Size) {
  const w = Math.min(size(rect.w, rect.h).w, source.w),
    h = Math.min(rect.h, source.h)
  if (!Number.isFinite(rect.x + rect.y)) throw new RangeError('Invalid position')
  return {
    w,
    h,
    x: Math.max(0, Math.min(source.w - w, Math.round(rect.x))),
    y: Math.max(0, Math.min(source.h - h, Math.round(rect.y))),
  }
}
export function combine(
  images: Size[],
  vertical: boolean,
  gap: number,
  padding: number,
  align: 0 | 0.5 | 1,
) {
  if (
    images.length < 2 ||
    images.length > limits.batch ||
    ![gap, padding].every((n) => Number.isInteger(n) && n >= 0 && n <= 200)
  )
    throw new LimitError('Check image count and spacing.')
  const items = images.map((a) => size(a.w, a.h))
  const cross = Math.max(...items.map((a) => (vertical ? a.w : a.h)))
  let offset = padding
  const boxes = items.map(({ w, h }) => {
    const inset = padding + Math.round((cross - (vertical ? w : h)) * align)
    const box = { w, h, x: vertical ? inset : offset, y: vertical ? offset : inset }
    offset += (vertical ? h : w) + gap
    return box
  })
  const length = offset - gap + padding,
    breadth = cross + padding * 2
  return { ...size(vertical ? breadth : length, vertical ? length : breadth), boxes }
}
export function pageBox(
  image: Size,
  paper: 'a4' | 'letter' | 'fit',
  orientation: 'auto' | 'portrait' | 'landscape',
  marginMm: number,
) {
  size(image.w, image.h)
  const margin = (marginMm * 72) / 25.4
  let w = paper === 'a4' ? (210 * 72) / 25.4 : 612,
    h = paper === 'a4' ? (297 * 72) / 25.4 : 792
  if (paper === 'fit') {
    w = image.w * 0.75 + 2 * margin
    h = image.h * 0.75 + 2 * margin
  } else if (orientation === 'landscape' || (orientation === 'auto' && image.w > image.h))
    [w, h] = [h, w]
  if (!Number.isFinite(margin) || margin < 0 || 2 * margin >= Math.min(w, h) || Math.max(w, h) > 14400)
    throw new RangeError('Invalid page margin.')
  const k = Math.min((w - 2 * margin) / image.w, (h - 2 * margin) / image.h)
  const iw = k * image.w,
    ih = k * image.h
  return { w, h, photo: { w: iw, h: ih, x: (w - iw) / 2, y: (h - ih) / 2 } }
}
export function overlayRect(
  target: Size,
  mark: Size,
  fraction: number,
  anchor: Point,
  marginFraction: number,
) {
  size(target.w, target.h)
  size(mark.w, mark.h)
  if (
    !(
      marginFraction >= 0 &&
      marginFraction < 0.5 &&
      fraction > 0 &&
      fraction <= 1 &&
      anchor.x >= 0 &&
      anchor.x <= 1 &&
      anchor.y >= 0 &&
      anchor.y <= 1
    )
  )
    throw new RangeError('Invalid placement.')
  const margin = Math.min(target.w, target.h) * marginFraction
  const k = Math.min(
    (target.w * fraction) / mark.w,
    (target.w - 2 * margin) / mark.w,
    (target.h - 2 * margin) / mark.h,
  )
  const w = k * mark.w,
    h = k * mark.h
  return {
    w,
    h,
    x: margin + (target.w - 2 * margin - w) * anchor.x,
    y: margin + (target.h - 2 * margin - h) * anchor.y,
  }
}
