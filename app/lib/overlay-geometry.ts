/** Overlay placement, rotation bounds, interaction and tiled watermarks. Image pixels. */

export interface Size {
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

export interface Rect extends Point, Size {}

export interface OverlayBox {
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
  drawW: number
  drawH: number
  rotation: number
}

export type OverlayHandle = 'nw' | 'ne' | 'sw' | 'se' | 'rotate' | 'move'

export const OVERLAY_HISTORY_LIMIT = 30
export const MAX_WATERMARK_TILES = 240
export const PRESET_EPSILON = 0.02
export const ROTATION_SNAPS = [0, 45, 90, 135, 180, -45, -90, -135, -180]
export const SNAP_DEGREES = 4

export function finite(n: number, fallback = 0) {
  return Number.isFinite(n) ? n : fallback
}

export function clamp(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min
  if (min > max) return min
  return Math.min(max, Math.max(min, n))
}

export function degToRad(deg: number) {
  return (deg * Math.PI) / 180
}

export function normalizeRotation(deg: number) {
  let value = finite(deg) % 360
  if (value > 180) value -= 360
  if (value < -180) value += 360
  return value
}

export function snapRotation(deg: number, snaps = ROTATION_SNAPS, threshold = SNAP_DEGREES) {
  const value = normalizeRotation(deg)
  for (const snap of snaps) {
    if (Math.abs(value - snap) <= threshold) return snap
  }
  return Math.round(value)
}

export function rotatedAabb(width: number, height: number, rotation: number): Size {
  const rad = degToRad(rotation)
  const c = Math.abs(Math.cos(rad))
  const s = Math.abs(Math.sin(rad))
  return {
    w: width * c + height * s,
    h: width * s + height * c,
  }
}

export function effectPadding(options: {
  outline?: boolean
  outlineWidth?: number
  shadow?: boolean
  shadowBlur?: number
  shadowOffset?: number
  scale?: number
}) {
  const scale = options.scale ?? 1
  const outline = options.outline ? Math.max(0, options.outlineWidth || 0) * scale : 0
  const shadow = options.shadow
    ? (2 * Math.max(0, options.shadowBlur || 0) + Math.SQRT2 * Math.abs(options.shadowOffset || 0)) * scale
    : 0
  return outline / 2 + shadow + 2
}

export function marginPx(target: Size, marginFraction: number) {
  return Math.min(target.w, target.h) * clamp(marginFraction, 0, 0.49)
}

export function fitDrawSize(
  target: Size,
  content: Size,
  desiredWidth: number,
  rotation: number,
  marginFraction: number,
  padding = 0,
): Size {
  const margin = marginPx(target, marginFraction)
  const availW = Math.max(1, target.w - 2 * margin)
  const availH = Math.max(1, target.h - 2 * margin)
  const aspect = Math.max(content.w, 1e-6) / Math.max(content.h, 1e-6)
  const drawW = Math.max(1e-6, desiredWidth)
  const drawH = drawW / aspect
  const box = rotatedAabb(drawW, drawH, rotation)
  const inset = rotatedAabb(padding * 2, padding * 2, rotation)
  const shrink = Math.min(1, Math.max(1e-6, availW - inset.w) / box.w, Math.max(1e-6, availH - inset.h) / box.h)
  return { w: drawW * shrink, h: drawH * shrink }
}

export function overlayBoxFromAnchor(
  target: Size,
  draw: Size,
  anchor: Point,
  rotation: number,
  marginFraction: number,
  padding = 0,
): OverlayBox {
  const margin = marginPx(target, marginFraction)
  const padded = { w: draw.w + padding * 2, h: draw.h + padding * 2 }
  const aabb = rotatedAabb(padded.w, padded.h, rotation)
  const availW = Math.max(0, target.w - 2 * margin - aabb.w)
  const availH = Math.max(0, target.h - 2 * margin - aabb.h)
  const x = margin + availW * clamp(anchor.x, 0, 1)
  const y = margin + availH * clamp(anchor.y, 0, 1)
  return {
    x,
    y,
    w: aabb.w,
    h: aabb.h,
    cx: x + aabb.w / 2,
    cy: y + aabb.h / 2,
    drawW: draw.w,
    drawH: draw.h,
    rotation: normalizeRotation(rotation),
  }
}

export function overlayBoxFromCenter(
  target: Size,
  draw: Size,
  center: Point,
  rotation: number,
  marginFraction: number,
  padding = 0,
): OverlayBox {
  const margin = marginPx(target, marginFraction)
  const padded = { w: draw.w + padding * 2, h: draw.h + padding * 2 }
  const aabb = rotatedAabb(padded.w, padded.h, rotation)
  const halfW = aabb.w / 2
  const halfH = aabb.h / 2
  const minX = margin + halfW
  const maxX = target.w - margin - halfW
  const minY = margin + halfH
  const maxY = target.h - margin - halfH
  const cx = minX > maxX ? target.w / 2 : clamp(center.x, minX, maxX)
  const cy = minY > maxY ? target.h / 2 : clamp(center.y, minY, maxY)
  return {
    x: cx - halfW,
    y: cy - halfH,
    w: aabb.w,
    h: aabb.h,
    cx,
    cy,
    drawW: draw.w,
    drawH: draw.h,
    rotation: normalizeRotation(rotation),
  }
}

export function anchorFromBox(target: Size, box: OverlayBox, marginFraction: number): Point {
  const margin = marginPx(target, marginFraction)
  const availW = target.w - 2 * margin - box.w
  const availH = target.h - 2 * margin - box.h
  return {
    x: availW <= 1e-6 ? 0.5 : clamp((box.x - margin) / availW, 0, 1),
    y: availH <= 1e-6 ? 0.5 : clamp((box.y - margin) / availH, 0, 1),
  }
}

export function matchingPreset(anchor: Point, epsilon = PRESET_EPSILON): string {
  const presets = [
    { id: 'tl', x: 0, y: 0 },
    { id: 'tc', x: 0.5, y: 0 },
    { id: 'tr', x: 1, y: 0 },
    { id: 'ml', x: 0, y: 0.5 },
    { id: 'c', x: 0.5, y: 0.5 },
    { id: 'mr', x: 1, y: 0.5 },
    { id: 'bl', x: 0, y: 1 },
    { id: 'bc', x: 0.5, y: 1 },
    { id: 'br', x: 1, y: 1 },
  ]
  const match = presets.find((preset) => Math.abs(preset.x - anchor.x) <= epsilon && Math.abs(preset.y - anchor.y) <= epsilon)
  return match?.id || 'custom'
}

export function displayToImage(
  image: Size,
  box: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
): Point {
  return {
    x: ((clientX - box.left) / Math.max(1, box.width)) * image.w,
    y: ((clientY - box.top) / Math.max(1, box.height)) * image.h,
  }
}

export function imageToDisplay(rect: Rect, image: Size, display: Size): Rect {
  const sx = display.w / Math.max(1, image.w)
  const sy = display.h / Math.max(1, image.h)
  return { x: rect.x * sx, y: rect.y * sy, w: rect.w * sx, h: rect.h * sy }
}

export function rotatePoint(point: Point, origin: Point, rotation: number): Point {
  const rad = degToRad(rotation)
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const dx = point.x - origin.x
  const dy = point.y - origin.y
  return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c }
}

export function localPoint(point: Point, box: OverlayBox): Point {
  return rotatePoint(point, { x: box.cx, y: box.cy }, -box.rotation)
}

export function pointInOverlay(point: Point, box: OverlayBox) {
  const local = localPoint(point, box)
  return (
    local.x >= box.cx - box.drawW / 2 &&
    local.x <= box.cx + box.drawW / 2 &&
    local.y >= box.cy - box.drawH / 2 &&
    local.y <= box.cy + box.drawH / 2
  )
}

export function overlayCorners(box: OverlayBox, imagePerCss = 1) {
  const hw = box.drawW / 2
  const hh = box.drawH / 2
  const origin = { x: box.cx, y: box.cy }
  return {
    nw: rotatePoint({ x: box.cx - hw, y: box.cy - hh }, origin, box.rotation),
    ne: rotatePoint({ x: box.cx + hw, y: box.cy - hh }, origin, box.rotation),
    sw: rotatePoint({ x: box.cx - hw, y: box.cy + hh }, origin, box.rotation),
    se: rotatePoint({ x: box.cx + hw, y: box.cy + hh }, origin, box.rotation),
    rotate: rotatePoint({ x: box.cx, y: box.cy - hh - 28 * imagePerCss }, origin, box.rotation),
  }
}

export function hitOverlay(point: Point, box: OverlayBox, handleCss: number, imagePerCss: number): OverlayHandle | null {
  const hit = Math.max(8, handleCss) * Math.max(imagePerCss, 0.25)
  const corners = overlayCorners(box, imagePerCss)
  if (Math.hypot(point.x - corners.rotate.x, point.y - corners.rotate.y) <= hit) return 'rotate'
  if (Math.hypot(point.x - box.cx, point.y - box.cy) <= Math.min(hit, box.drawW / 4, box.drawH / 4)) return 'move'
  const order: Array<['nw' | 'ne' | 'sw' | 'se', Point]> = [
    ['nw', corners.nw],
    ['ne', corners.ne],
    ['sw', corners.sw],
    ['se', corners.se],
  ]
  for (const [handle, corner] of order) {
    if (Math.hypot(point.x - corner.x, point.y - corner.y) <= hit) return handle
  }
  if (pointInOverlay(point, box)) return 'move'
  return null
}

export function moveOverlay(target: Size, box: OverlayBox, dx: number, dy: number, marginFraction: number, padding = 0) {
  return overlayBoxFromCenter(
    target,
    { w: box.drawW, h: box.drawH },
    { x: box.cx + dx, y: box.cy + dy },
    box.rotation,
    marginFraction,
    padding,
  )
}

export function resizeOverlay(
  target: Size,
  start: OverlayBox,
  handle: 'nw' | 'ne' | 'sw' | 'se',
  pointer: Point,
  marginFraction: number,
  padding = 0,
) {
  const corners = overlayCorners(start)
  const opposite = handle === 'nw' ? corners.se : handle === 'ne' ? corners.sw : handle === 'sw' ? corners.ne : corners.nw
  const current = handle === 'nw' ? corners.nw : handle === 'ne' ? corners.ne : handle === 'sw' ? corners.sw : corners.se
  const startDist = Math.max(8, Math.hypot(current.x - opposite.x, current.y - opposite.y))
  const nextDist = Math.hypot(pointer.x - opposite.x, pointer.y - opposite.y)
  const desired = clamp(start.drawW * nextDist / startDist, target.w * 0.05, target.w * 0.9)
  const fitted = fitDrawSize(target, { w: start.drawW, h: start.drawH }, desired, start.rotation, marginFraction, padding)
  const factor = fitted.w / start.drawW
  const nextCenter = {
    x: opposite.x + (start.cx - opposite.x) * factor,
    y: opposite.y + (start.cy - opposite.y) * factor,
  }
  return overlayBoxFromCenter(target, fitted, nextCenter, start.rotation, marginFraction, padding)
}

export function rotateOverlay(box: OverlayBox, pointer: Point, startPointer: Point, startRotation: number, snap: boolean) {
  const startAngle = Math.atan2(startPointer.y - box.cy, startPointer.x - box.cx)
  const nextAngle = Math.atan2(pointer.y - box.cy, pointer.x - box.cx)
  const delta = ((nextAngle - startAngle) * 180) / Math.PI
  const rotation = normalizeRotation(startRotation + delta)
  return snap ? snapRotation(rotation) : rotation
}

export function scaleFromDrawWidth(targetW: number, drawW: number) {
  return clamp((drawW / Math.max(1, targetW)) * 100, 5, 90)
}

export interface TileSpec {
  cx: number
  cy: number
  drawW: number
  drawH: number
  rotation: number
}

export function watermarkTiles(
  target: Size,
  draw: Size,
  rotation: number,
  gapXPercent: number,
  gapYPercent: number,
  stagger: boolean,
  maxTiles = MAX_WATERMARK_TILES,
): TileSpec[] {
  const cap = clamp(Math.floor(maxTiles), 0, MAX_WATERMARK_TILES)
  if (!cap) return []
  const aabb = rotatedAabb(draw.w, draw.h, rotation)
  const stepX = Math.max(8, aabb.w + (target.w * clamp(gapXPercent, 0, 80)) / 100)
  const stepY = Math.max(8, aabb.h + (target.h * clamp(gapYPercent, 0, 80)) / 100)
  // Include the outer edges and always keep a full interior row, even for large marks.
  let cols = clamp(Math.round(target.w / stepX), 2, cap)
  let rows = clamp(Math.round(target.h / stepY), 2, cap)
  while ((cols + 1) * (rows + 1) > cap && (cols > 2 || rows > 2)) {
    if (cols > rows) cols--
    else rows--
  }
  const tiles: TileSpec[] = []
  for (let row = 0; row <= rows; row++) {
    const y = target.h * row / rows
    const offset = stagger && row % 2 === 1 && row !== rows ? 0.5 : 0
    for (let col = 0; col + offset <= cols; col++) {
      const x = target.w * (col + offset) / cols
      tiles.push({ cx: x, cy: y, drawW: draw.w, drawH: draw.h, rotation })
      if (tiles.length >= cap) return tiles
    }
  }
  return tiles
}

export function boxesClose(a: OverlayBox, b: OverlayBox, epsilon = 0.51) {
  return (
    Math.abs(a.cx - b.cx) <= epsilon &&
    Math.abs(a.cy - b.cy) <= epsilon &&
    Math.abs(a.drawW - b.drawW) <= epsilon &&
    Math.abs(a.rotation - b.rotation) <= 0.2
  )
}
