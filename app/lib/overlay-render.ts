/** Shared overlay measurement and painting for preview and export. */
import { alphaMask } from './background-mask'
import { canvas2d, decodeImage, ImageError } from './image-io'
import {
  effectPadding,
  fitDrawSize,
  overlayBoxFromAnchor,
  watermarkTiles,
  type OverlayBox,
  type Size,
} from './overlay-geometry'
import {
  OVERLAY_LIMITS,
  WATERMARK_COPY,
  signatureFont,
  watermarkFont,
  type OverlayTab,
  type PatternMode,
  type SignMode,
  type TextAlign,
} from './watermark'

export interface StrokePoint {
  x: number
  y: number
}

export interface OverlayStyle {
  tab: OverlayTab
  markMode: 'text' | 'logo'
  signMode: SignMode
  pattern: PatternMode
  caption: string
  typed: string
  ink: string
  opacity: number
  scale: number
  margin: number
  rotation: number
  anchorX: number
  anchorY: number
  bold: boolean
  italic: boolean
  align: TextAlign
  font: string
  signFont: string
  outline: boolean
  outlineColor: string
  outlineWidth: number
  shadow: boolean
  shadowColor: string
  shadowBlur: number
  shadowOffset: number
  gapX: number
  gapY: number
  stagger: boolean
  patternRotation: number
  patternOpacity: number
}

export interface TextMetrics {
  width: number
  height: number
  originX: number
  lines: string[]
  lineHeight: number
  ascent: number
}

export interface PreparedOverlay {
  kind: 'text' | 'raster'
  content: Size
  padding: number
  text?: TextMetrics & { font: string; fill: string }
  raster?: CanvasImageSource
}

let measureCanvas: HTMLCanvasElement | undefined

function measureContext() {
  if (!measureCanvas) measureCanvas = canvas2d(8, 8)
  const ctx = measureCanvas.getContext('2d')
  if (!ctx) throw new ImageError('Could not measure the overlay.')
  return ctx
}

export function overlayFontStack(style: OverlayStyle) {
  if (style.tab === 'sign' && style.signMode === 'type') return signatureFont(style.signFont).stack
  return watermarkFont(style.font).stack
}

export function overlayText(style: OverlayStyle) {
  if (style.tab === 'sign') return style.typed
  return style.caption
}

export function cssFont(style: OverlayStyle, size: number) {
  const italic = style.tab === 'sign' && style.signMode === 'type' ? false : style.italic
  const bold = style.tab === 'sign' && style.signMode === 'type' ? false : style.bold
  return (italic ? 'italic ' : '') + (bold ? '700 ' : '400 ') + size + 'px ' + overlayFontStack(style)
}

const MEASURE_SIZE = 256

export async function ensureOverlayFonts(style: OverlayStyle) {
  if (typeof document === 'undefined' || !document.fonts) return
  const text = style.tab === 'watermark' ? style.markMode === 'text' : style.signMode === 'type'
  if (text) await document.fonts.load(cssFont(style, MEASURE_SIZE))
}

export function measureTextBlock(text: string, font: string, align: TextAlign): TextMetrics {
  const ctx = measureContext()
  ctx.font = font
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const sizeMatch = /(\d+(?:\.\d+)?)px/.exec(font)
  const fontSize = sizeMatch ? Number(sizeMatch[1]) : 16
  const lineHeight = Math.round(fontSize * 1.25)
  let left = 0
  let right = 0
  let ascent = 0
  let descent = 0
  for (const line of lines) {
    const metrics = ctx.measureText(line || ' ')
    const offset = align === 'center' ? metrics.width / 2 : align === 'right' ? metrics.width : 0
    left = Math.max(left, metrics.actualBoundingBoxLeft ?? offset)
    right = Math.max(right, metrics.actualBoundingBoxRight ?? metrics.width - offset)
    ascent = Math.max(ascent, metrics.actualBoundingBoxAscent ?? fontSize * 0.8)
    descent = Math.max(descent, metrics.actualBoundingBoxDescent ?? fontSize * 0.2)
  }
  const height = Math.max(1, ascent + descent + (lines.length - 1) * lineHeight)
  return { width: Math.max(1, left + right), height, originX: (left - right) / 2, lines, lineHeight, ascent }
}

export function trimTransparent(source: HTMLCanvasElement, padding = 8) {
  const ctx = source.getContext('2d', { willReadFrequently: true })
  if (!ctx) return source
  const { width, height } = source
  const data = ctx.getImageData(0, 0, width, height).data
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 8) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return source
  minX = Math.max(0, minX - padding)
  minY = Math.max(0, minY - padding)
  maxX = Math.min(width - 1, maxX + padding)
  maxY = Math.min(height - 1, maxY + padding)
  const canvas = canvas2d(maxX - minX + 1, maxY - minY + 1)
  canvas.getContext('2d')!.drawImage(source, minX, minY, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function decodeOverlayFile(file: File, signal?: AbortSignal) {
  if (file.size > OVERLAY_LIMITS.bytes) throw new ImageError(WATERMARK_COPY.overlayTooLarge)
  const overlay = await decodeImage(file, signal)
  try {
    if (
      overlay.width > OVERLAY_LIMITS.side ||
      overlay.height > OVERLAY_LIMITS.side ||
      overlay.width * overlay.height > OVERLAY_LIMITS.pixels
    ) throw new ImageError(WATERMARK_COPY.overlayTooLarge)
    const canvas = canvas2d(overlay.width, overlay.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(overlay.bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, overlay.width, overlay.height).data
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i]) return canvas
    }
    releaseCanvas(canvas)
    throw new ImageError('The overlay is fully transparent. Choose an image with visible pixels.')
  } finally {
    overlay.bitmap.close()
  }
}

export function cleanupPaper(source: HTMLCanvasElement, tolerance: number) {
  const canvas = canvas2d(source.width, source.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(source, 0, 0)
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const alpha = alphaMask(image.data, canvas.width, canvas.height, [255, 255, 255], tolerance / 100, 0.08, 'global')
  const out = new ImageData(canvas.width, canvas.height)
  let inkPixels = 0
  for (let i = 0; i < alpha.length; i++) {
    out.data[i * 4] = image.data[i * 4]!
    out.data[i * 4 + 1] = image.data[i * 4 + 1]!
    out.data[i * 4 + 2] = image.data[i * 4 + 2]!
    out.data[i * 4 + 3] = alpha[i]!
    if (alpha[i]! > 16) inkPixels++
  }
  if (!inkPixels) {
    canvas.width = 0
    throw new ImageError(WATERMARK_COPY.cleanupLost)
  }
  ctx.putImageData(out, 0, 0)
  return canvas
}

export function prepareTextOverlay(style: OverlayStyle): PreparedOverlay {
  const sign = style.tab === 'sign'
  const size = MEASURE_SIZE
  const font = cssFont(style, size)
  const metrics = measureTextBlock(overlayText(style), font, sign ? 'center' : style.align)
  const padding = effectPadding({
    outline: !sign && style.outline,
    outlineWidth: (style.outlineWidth / 100) * size,
    shadow: !sign && style.shadow,
    shadowBlur: (style.shadowBlur / 100) * size,
    shadowOffset: (style.shadowOffset / 100) * size,
  })
  return {
    kind: 'text',
    content: { w: metrics.width, h: metrics.height },
    padding,
    text: { ...metrics, font, fill: style.ink },
  }
}

export function prepareRasterOverlay(raster: HTMLCanvasElement): PreparedOverlay {
  return {
    kind: 'raster',
    content: { w: raster.width, h: raster.height },
    padding: 0,
    raster,
  }
}

export function layoutOverlay(target: Size, prepared: PreparedOverlay, style: OverlayStyle): OverlayBox {
  const { content, padding } = prepared
  const outer = { w: content.w + padding * 2, h: content.h + padding * 2 }
  const desired = target.w * style.scale / 100
  const rotation = style.pattern === 'repeated' && style.tab === 'watermark' ? style.patternRotation : style.rotation
  const margin = style.pattern === 'repeated' ? 0 : style.margin / 100
  const fitted = fitDrawSize(target, outer, desired * outer.w / content.w, rotation, margin)
  const scale = fitted.w / outer.w
  return overlayBoxFromAnchor(
    target,
    { w: content.w * scale, h: content.h * scale },
    { x: style.anchorX, y: style.anchorY },
    rotation,
    margin,
    padding * scale,
  )
}

function applyEffects(ctx: CanvasRenderingContext2D, style: OverlayStyle, fontSize: number) {
  if (style.tab === 'watermark' && style.shadow) {
    ctx.shadowColor = style.shadowColor
    ctx.shadowBlur = (style.shadowBlur / 100) * fontSize
    ctx.shadowOffsetX = (style.shadowOffset / 100) * fontSize
    ctx.shadowOffsetY = (style.shadowOffset / 100) * fontSize
  } else {
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 0
  }
}

function drawTextMark(ctx: CanvasRenderingContext2D, prepared: PreparedOverlay, style: OverlayStyle, box: OverlayBox) {
  const text = prepared.text
  if (!text) return
  const scale = box.drawW / Math.max(1, prepared.content.w)
  ctx.save()
  ctx.translate(box.cx, box.cy)
  ctx.rotate((box.rotation * Math.PI) / 180)
  ctx.scale(scale, scale)
  ctx.font = text.font
  ctx.textAlign = style.tab === 'sign' ? 'center' : style.align
  ctx.textBaseline = 'alphabetic'
  // Canvas shadow distances are in device pixels, independent of the transform.
  const transform = ctx.getTransform()
  applyEffects(ctx, style, MEASURE_SIZE * Math.hypot(transform.a, transform.b))
  const startY = -text.height / 2 + text.ascent
  const x = text.originX
  text.lines.forEach((line, index) => {
    const y = startY + index * text.lineHeight
    if (style.tab === 'watermark' && style.outline) {
      ctx.lineJoin = 'round'
      ctx.miterLimit = 2
      ctx.lineWidth = (style.outlineWidth / 100) * MEASURE_SIZE
      ctx.strokeStyle = style.outlineColor
      ctx.strokeText(line, x, y)
    }
    ctx.fillStyle = text.fill
    ctx.fillText(line, x, y)
  })
  ctx.restore()
}

function drawRasterMark(ctx: CanvasRenderingContext2D, prepared: PreparedOverlay, box: OverlayBox) {
  if (!prepared.raster) return
  ctx.save()
  ctx.translate(box.cx, box.cy)
  ctx.rotate((box.rotation * Math.PI) / 180)
  ctx.drawImage(prepared.raster, -box.drawW / 2, -box.drawH / 2, box.drawW, box.drawH)
  ctx.restore()
}

export function paintPreparedOverlay(
  ctx: CanvasRenderingContext2D,
  target: Size,
  prepared: PreparedOverlay,
  style: OverlayStyle,
) {
  const opacity = style.pattern === 'repeated' && style.tab === 'watermark' ? style.patternOpacity : style.opacity
  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity / 100))
  if (style.tab === 'watermark' && style.pattern === 'repeated') {
    const box = layoutOverlay(target, prepared, style)
    const tiles = watermarkTiles(target, { w: box.drawW, h: box.drawH }, box.rotation, style.gapX, style.gapY, style.stagger)
    for (const tile of tiles) {
      const tileBox: OverlayBox = {
        x: tile.cx - box.w / 2,
        y: tile.cy - box.h / 2,
        w: box.w,
        h: box.h,
        cx: tile.cx,
        cy: tile.cy,
        drawW: tile.drawW,
        drawH: tile.drawH,
        rotation: tile.rotation,
      }
      if (prepared.kind === 'text') drawTextMark(ctx, prepared, style, tileBox)
      else drawRasterMark(ctx, prepared, tileBox)
    }
  } else {
    const box = layoutOverlay(target, prepared, style)
    if (prepared.kind === 'text') drawTextMark(ctx, prepared, style, box)
    else drawRasterMark(ctx, prepared, box)
  }
  ctx.restore()
}

export function renderSignatureStrokes(
  strokes: { x: number; y: number }[][],
  ink: string,
  thickness: number,
  width = 1200,
  height = 750,
) {
  const canvas = canvas2d(width, height)
  const ctx = canvas.getContext('2d')!
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = ink
  ctx.fillStyle = ink
  ctx.lineWidth = Math.max(1, thickness * (width / 300))
  for (const stroke of strokes) {
    if (!stroke.length) continue
    if (stroke.length === 1) {
      ctx.beginPath()
      ctx.arc(stroke[0]!.x * width, stroke[0]!.y * height, ctx.lineWidth / 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    stroke.forEach((point, index) => {
      const x = point.x * width
      const y = point.y * height
      if (index) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    })
    ctx.stroke()
  }
  const trimmed = trimTransparent(canvas, 12)
  if (trimmed !== canvas) releaseCanvas(canvas)
  return trimmed
}

export function releaseCanvas(canvas: HTMLCanvasElement | undefined) {
  if (canvas) canvas.width = 0
}
