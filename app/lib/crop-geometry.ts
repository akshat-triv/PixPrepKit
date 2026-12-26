/** Pure crop geometry in transformed full-resolution image pixels. */

export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

export interface ImageSize {
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

export interface DisplayBox {
  left: number
  top: number
  width: number
  height: number
}

export type CropRotation = 0 | 90 | 180 | 270
export type CropHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export type CropHit = CropHandle | 'move' | 'create'
export type RatioPreset =
  | 'free'
  | 'original'
  | '1:1'
  | '4:3'
  | '3:4'
  | '3:2'
  | '2:3'
  | '16:9'
  | '9:16'
  | '4:5'
  | '5:4'
  | 'custom'

export const MIN_CROP = 1
export const DRAW_THRESHOLD_CSS = 4
export const HISTORY_LIMIT = 30

export const RATIO_PRESETS: RatioPreset[] = [
  'free',
  'original',
  '1:1',
  '4:3',
  '3:2',
  '16:9',
  '9:16',
  '4:5',
  'custom',
]

const SWAP: Partial<Record<RatioPreset, RatioPreset>> = {
  '4:3': '3:4',
  '3:4': '4:3',
  '3:2': '2:3',
  '2:3': '3:2',
  '16:9': '9:16',
  '9:16': '16:9',
  '4:5': '5:4',
  '5:4': '4:5',
}

const FIXED: Partial<Record<RatioPreset, number>> = {
  '1:1': 1,
  '4:3': 4 / 3,
  '3:4': 3 / 4,
  '3:2': 3 / 2,
  '2:3': 2 / 3,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '4:5': 4 / 5,
  '5:4': 5 / 4,
}

export function finite(n: number, fallback = 0) {
  return Number.isFinite(n) ? n : fallback
}

export function clampNumber(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min
  if (min > max) return min
  return Math.min(max, Math.max(min, n))
}

export function asImageSize(width: number, height: number): ImageSize {
  return {
    width: Math.max(1, Math.round(finite(width, 1))),
    height: Math.max(1, Math.round(finite(height, 1))),
  }
}

export function transformedImageSize(source: ImageSize, rotation: number): ImageSize {
  const turn = normalizeRotation(rotation)
  return turn === 90 || turn === 270
    ? { width: source.height, height: source.width }
    : { width: source.width, height: source.height }
}

export function normalizeRotation(rotation: number): CropRotation {
  const turn = ((Math.round(finite(rotation)) % 360) + 360) % 360
  if (turn === 90 || turn === 180 || turn === 270) return turn
  return 0
}

export function fullImageRect(image: ImageSize): CropRect {
  return { x: 0, y: 0, width: image.width, height: image.height }
}

export function cloneRect(rect: CropRect): CropRect {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
}

export function rectsEqual(a: CropRect, b: CropRect) {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

export function roundRect(rect: CropRect): CropRect {
  return {
    x: Math.round(finite(rect.x)),
    y: Math.round(finite(rect.y)),
    width: Math.max(MIN_CROP, Math.round(finite(rect.width, MIN_CROP))),
    height: Math.max(MIN_CROP, Math.round(finite(rect.height, MIN_CROP))),
  }
}

export function clampRect(image: ImageSize, rect: CropRect): CropRect {
  const width = clampNumber(Math.round(finite(rect.width, MIN_CROP)), MIN_CROP, image.width)
  const height = clampNumber(Math.round(finite(rect.height, MIN_CROP)), MIN_CROP, image.height)
  return {
    width,
    height,
    x: clampNumber(Math.round(finite(rect.x)), 0, image.width - width),
    y: clampNumber(Math.round(finite(rect.y)), 0, image.height - height),
  }
}

export function parsePositiveNumber(text: string) {
  const value = Number(String(text).trim())
  if (!String(text).trim() || !Number.isFinite(value) || value <= 0) return null
  return value
}

export function parsePixelField(text: string, max: number) {
  const raw = String(text).trim()
  if (!raw) return { ok: false as const, empty: true, message: 'Enter a pixel value.' }
  const value = Number(raw)
  if (!Number.isFinite(value)) return { ok: false as const, empty: false, message: 'Enter a finite pixel value.' }
  const rounded = Math.round(value)
  if (rounded < 0) return { ok: false as const, empty: false, message: 'Pixel values cannot be negative.' }
  return { ok: true as const, value: clampNumber(rounded, 0, max) }
}

export function parseCustomRatio(widthText: string, heightText: string) {
  const width = parsePositiveNumber(widthText)
  const height = parsePositiveNumber(heightText)
  if (width == null || height == null) {
    return { ok: false as const, message: 'Enter two positive numbers for the custom ratio.' }
  }
  return { ok: true as const, width, height }
}

export function ratioValue(
  preset: RatioPreset,
  image: ImageSize,
  customWidth = 1,
  customHeight = 1,
): number | null {
  if (preset === 'free') return null
  if (preset === 'original') return image.width / image.height
  if (preset === 'custom') {
    if (!Number.isFinite(customWidth) || !Number.isFinite(customHeight) || customWidth <= 0 || customHeight <= 0) {
      return null
    }
    return customWidth / customHeight
  }
  return FIXED[preset] ?? null
}

export function canSwapRatio(preset: RatioPreset) {
  return preset === 'custom' || Boolean(SWAP[preset])
}

export function swapRatioPreset(preset: RatioPreset): RatioPreset {
  return SWAP[preset] ?? preset
}

export function rotateRatioPreset(preset: RatioPreset): RatioPreset {
  if (preset === 'free' || preset === 'original' || preset === '1:1' || preset === 'custom') return preset
  return swapRatioPreset(preset)
}

export function ratioLabel(preset: RatioPreset, customWidth = 1, customHeight = 1) {
  if (preset === 'free') return 'Freeform'
  if (preset === 'original') return 'Original'
  if (preset === 'custom') return customWidth + ':' + customHeight
  return preset
}

export function dimensionsForRatio(
  image: ImageSize,
  ratio: number,
  prefer: 'width' | 'height',
  width: number,
  height: number,
) {
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 1
  if (prefer === 'width') {
    let w = clampNumber(Math.round(finite(width, MIN_CROP)), MIN_CROP, image.width)
    let h = clampNumber(Math.max(MIN_CROP, Math.round(w / r)), MIN_CROP, image.height)
    if (h === image.height && w / h > r + 1e-9) {
      w = clampNumber(Math.max(MIN_CROP, Math.round(h * r)), MIN_CROP, image.width)
    }
    if (w === image.width && h < Math.round(w / r) && Math.round(w / r) <= image.height) {
      h = clampNumber(Math.round(w / r), MIN_CROP, image.height)
    }
    return { width: w, height: h }
  }
  let h = clampNumber(Math.round(finite(height, MIN_CROP)), MIN_CROP, image.height)
  let w = clampNumber(Math.max(MIN_CROP, Math.round(h * r)), MIN_CROP, image.width)
  if (w === image.width && w / h < r - 1e-9) {
    h = clampNumber(Math.max(MIN_CROP, Math.round(w / r)), MIN_CROP, image.height)
  }
  if (h === image.height && w < Math.round(h * r) && Math.round(h * r) <= image.width) {
    w = clampNumber(Math.round(h * r), MIN_CROP, image.width)
  }
  return { width: w, height: h }
}

export function largestRatioRect(image: ImageSize, ratio: number, center?: Point): CropRect {
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 1
  const size =
    image.width / image.height > r
      ? dimensionsForRatio(image, r, 'height', image.width, image.height)
      : dimensionsForRatio(image, r, 'width', image.width, image.height)
  const cx = center ? center.x : image.width / 2
  const cy = center ? center.y : image.height / 2
  return clampRect(image, {
    x: Math.round(cx - size.width / 2),
    y: Math.round(cy - size.height / 2),
    width: size.width,
    height: size.height,
  })
}

export function constrainRectToRatio(
  image: ImageSize,
  rect: CropRect,
  ratio: number | null,
  prefer: 'width' | 'height' = 'width',
): CropRect {
  const current = clampRect(image, rect)
  if (ratio == null) return current
  const size = dimensionsForRatio(image, ratio, prefer, current.width, current.height)
  return clampRect(image, { x: current.x, y: current.y, width: size.width, height: size.height })
}

export function applyNumericSize(
  image: ImageSize,
  rect: CropRect,
  next: { width?: number; height?: number },
  ratio: number | null,
): CropRect {
  const width = next.width ?? rect.width
  const height = next.height ?? rect.height
  if (ratio == null) return clampRect(image, { x: rect.x, y: rect.y, width, height })
  const prefer = next.width != null && next.height == null ? 'width' : next.height != null && next.width == null ? 'height' : 'width'
  const size = dimensionsForRatio(image, ratio, prefer, width, height)
  return clampRect(image, { x: rect.x, y: rect.y, width: size.width, height: size.height })
}

export function applyNumericPosition(image: ImageSize, rect: CropRect, next: { x?: number; y?: number }): CropRect {
  return clampRect(image, {
    x: next.x ?? rect.x,
    y: next.y ?? rect.y,
    width: rect.width,
    height: rect.height,
  })
}

export function moveRect(image: ImageSize, rect: CropRect, dx: number, dy: number): CropRect {
  return clampRect(image, { x: rect.x + dx, y: rect.y + dy, width: rect.width, height: rect.height })
}

export function rectCenter(rect: CropRect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

function handleSigns(handle: CropHandle) {
  return {
    x: handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
    y: handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0,
  }
}

function oppositeCorner(rect: CropRect, handle: CropHandle): Point {
  const east = handle.includes('e')
  const south = handle.includes('s')
  return {
    x: east ? rect.x : rect.x + rect.width,
    y: south ? rect.y : rect.y + rect.height,
  }
}

function fitRatioSize(width: number, height: number, ratio: number, maxW: number, maxH: number) {
  let w = Math.max(MIN_CROP, width)
  let h = Math.max(MIN_CROP, height)
  if (w / h > ratio) w = h * ratio
  else h = w / ratio
  if (w > maxW) {
    w = maxW
    h = w / ratio
  }
  if (h > maxH) {
    h = maxH
    w = h * ratio
  }
  if (w > maxW) w = maxW
  if (h > maxH) h = maxH
  return {
    width: clampNumber(Math.max(MIN_CROP, w), MIN_CROP, maxW),
    height: clampNumber(Math.max(MIN_CROP, h), MIN_CROP, maxH),
  }
}

export function resizeFromHandle(
  image: ImageSize,
  start: CropRect,
  handle: CropHandle,
  point: Point,
  ratio: number | null,
): CropRect {
  const origin = clampRect(image, start)
  const px = clampNumber(finite(point.x), 0, image.width)
  const py = clampNumber(finite(point.y), 0, image.height)
  const signs = handleSigns(handle)
  const isCorner = signs.x !== 0 && signs.y !== 0

  if (ratio == null) {
    let left = origin.x
    let top = origin.y
    let right = origin.x + origin.width
    let bottom = origin.y + origin.height
    if (signs.x < 0) left = Math.min(px, right - MIN_CROP)
    if (signs.x > 0) right = Math.max(px, left + MIN_CROP)
    if (signs.y < 0) top = Math.min(py, bottom - MIN_CROP)
    if (signs.y > 0) bottom = Math.max(py, top + MIN_CROP)
    return clampRect(image, { x: left, y: top, width: right - left, height: bottom - top })
  }

  if (isCorner) {
    const anchor = oppositeCorner(origin, handle)
    const maxW = signs.x > 0 ? image.width - anchor.x : anchor.x
    const maxH = signs.y > 0 ? image.height - anchor.y : anchor.y
    const rawW = Math.max(MIN_CROP, Math.abs(px - anchor.x))
    const rawH = Math.max(MIN_CROP, Math.abs(py - anchor.y))
    const size = fitRatioSize(rawW, rawH, ratio, Math.max(MIN_CROP, maxW), Math.max(MIN_CROP, maxH))
    const width = Math.max(MIN_CROP, Math.round(size.width))
    const height = Math.max(MIN_CROP, Math.round(size.height))
    const x = signs.x > 0 ? anchor.x : anchor.x - width
    const y = signs.y > 0 ? anchor.y : anchor.y - height
    return constrainRectToRatio(image, { x, y, width, height }, ratio, 'width')
  }

  if (signs.x !== 0) {
    const left = signs.x > 0 ? origin.x : origin.x + origin.width
    const maxW = signs.x > 0 ? image.width - left : left
    const rawW = Math.max(MIN_CROP, signs.x > 0 ? px - left : left - px)
    const cy = origin.y + origin.height / 2
    const maxH = Math.max(MIN_CROP, 2 * Math.min(cy, image.height - cy))
    const size = fitRatioSize(Math.min(rawW, maxW), Math.min(rawW, maxW) / ratio, ratio, Math.max(MIN_CROP, maxW), maxH)
    const width = Math.max(MIN_CROP, Math.round(size.width))
    const height = Math.max(MIN_CROP, Math.round(size.height))
    const x = signs.x > 0 ? left : left - width
    const y = Math.round(cy - height / 2)
    return constrainRectToRatio(image, { x, y, width, height }, ratio, 'width')
  }

  const top = signs.y > 0 ? origin.y : origin.y + origin.height
  const maxH = signs.y > 0 ? image.height - top : top
  const rawH = Math.max(MIN_CROP, signs.y > 0 ? py - top : top - py)
  const cx = origin.x + origin.width / 2
  const maxW = Math.max(MIN_CROP, 2 * Math.min(cx, image.width - cx))
  const size = fitRatioSize(Math.min(rawH, maxH) * ratio, Math.min(rawH, maxH), ratio, maxW, Math.max(MIN_CROP, maxH))
  const width = Math.max(MIN_CROP, Math.round(size.width))
  const height = Math.max(MIN_CROP, Math.round(size.height))
  const y = signs.y > 0 ? top : top - height
  const x = Math.round(cx - width / 2)
  return constrainRectToRatio(image, { x, y, width, height }, ratio, 'height')
}

export function rectFromDrag(image: ImageSize, origin: Point, point: Point, ratio: number | null): CropRect {
  const start = {
    x: clampNumber(finite(origin.x), 0, image.width),
    y: clampNumber(finite(origin.y), 0, image.height),
  }
  const end = {
    x: clampNumber(finite(point.x), 0, image.width),
    y: clampNumber(finite(point.y), 0, image.height),
  }
  const handle = ((end.x >= start.x ? 'e' : 'w') + (end.y >= start.y ? 's' : 'n')) as CropHandle
  const seed: CropRect = { x: start.x, y: start.y, width: MIN_CROP, height: MIN_CROP }
  if (ratio == null) {
    const x = Math.min(start.x, end.x)
    const y = Math.min(start.y, end.y)
    return clampRect(image, {
      x,
      y,
      width: Math.max(MIN_CROP, Math.abs(end.x - start.x)),
      height: Math.max(MIN_CROP, Math.abs(end.y - start.y)),
    })
  }
  return resizeFromHandle(image, seed, handle, end, ratio)
}

export function containImageBox(container: ImageSize, image: ImageSize, padding = 0) {
  const innerW = Math.max(1, container.width - padding * 2)
  const innerH = Math.max(1, container.height - padding * 2)
  const scale = Math.min(innerW / image.width, innerH / image.height)
  const displayWidth = image.width * scale
  const displayHeight = image.height * scale
  return {
    scale,
    displayWidth,
    displayHeight,
    offsetX: padding + (innerW - displayWidth) / 2,
    offsetY: padding + (innerH - displayHeight) / 2,
  }
}

export function displayToImage(image: ImageSize, box: DisplayBox, clientX: number, clientY: number): Point {
  const width = Math.max(1, finite(box.width, 1))
  const height = Math.max(1, finite(box.height, 1))
  return {
    x: clampNumber(((clientX - box.left) / width) * image.width, 0, image.width),
    y: clampNumber(((clientY - box.top) / height) * image.height, 0, image.height),
  }
}

export function imageToDisplay(rect: CropRect, image: ImageSize, display: ImageSize): CropRect {
  const sx = display.width / image.width
  const sy = display.height / image.height
  return {
    x: rect.x * sx,
    y: rect.y * sy,
    width: rect.width * sx,
    height: rect.height * sy,
  }
}

export function hitTest(rect: CropRect, point: Point, handleCss: number): CropHit {
  const size = Math.max(8, handleCss)
  const minSide = Math.min(rect.width, rect.height)
  const hit = Math.min(size, Math.max(8, minSide / 3))
  const corners: Array<[CropHandle, number, number]> = [
    ['nw', rect.x, rect.y],
    ['ne', rect.x + rect.width, rect.y],
    ['sw', rect.x, rect.y + rect.height],
    ['se', rect.x + rect.width, rect.y + rect.height],
  ]
  for (const [handle, x, y] of corners) {
    if (Math.abs(point.x - x) <= hit && Math.abs(point.y - y) <= hit) return handle
  }
  const edges: Array<[CropHandle, boolean]> = [
    ['n', Math.abs(point.y - rect.y) <= hit && point.x >= rect.x + hit && point.x <= rect.x + rect.width - hit],
    ['s', Math.abs(point.y - (rect.y + rect.height)) <= hit && point.x >= rect.x + hit && point.x <= rect.x + rect.width - hit],
    ['w', Math.abs(point.x - rect.x) <= hit && point.y >= rect.y + hit && point.y <= rect.y + rect.height - hit],
    ['e', Math.abs(point.x - (rect.x + rect.width)) <= hit && point.y >= rect.y + hit && point.y <= rect.y + rect.height - hit],
  ]
  for (const [handle, matches] of edges) {
    if (matches) return handle
  }
  if (point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height) {
    return 'move'
  }
  return 'create'
}

export function flipRectHorizontal(image: ImageSize, rect: CropRect): CropRect {
  return clampRect(image, {
    x: image.width - rect.x - rect.width,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  })
}

export function flipRectVertical(image: ImageSize, rect: CropRect): CropRect {
  return clampRect(image, {
    x: rect.x,
    y: image.height - rect.y - rect.height,
    width: rect.width,
    height: rect.height,
  })
}

export function rotateRectClockwise(image: ImageSize, rect: CropRect) {
  const next = { width: image.height, height: image.width }
  return {
    image: next,
    rect: clampRect(next, {
      x: image.height - rect.y - rect.height,
      y: rect.x,
      width: rect.height,
      height: rect.width,
    }),
  }
}

export function rotateRectCounterclockwise(image: ImageSize, rect: CropRect) {
  const next = { width: image.height, height: image.width }
  return {
    image: next,
    rect: clampRect(next, {
      x: rect.y,
      y: image.width - rect.x - rect.width,
      width: rect.height,
      height: rect.width,
    }),
  }
}

export function storedFlipAxis(rotation: CropRotation, displayAxis: 'h' | 'v'): 'h' | 'v' {
  if (rotation === 90 || rotation === 270) return displayAxis === 'h' ? 'v' : 'h'
  return displayAxis
}

export function ratioIsClose(rect: CropRect, ratio: number, tolerance = 0.04) {
  if (!Number.isFinite(ratio) || ratio <= 0 || rect.height < 1) return false
  return Math.abs(rect.width / rect.height - ratio) <= Math.max(tolerance, 1 / Math.min(rect.width, rect.height))
}
