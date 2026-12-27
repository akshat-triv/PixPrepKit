/** Combine Images layout, placement and validation. Coordinates are output pixels. */
import { LimitError, combine, limits, size, type Size } from './image-math'
import type { StillFormat } from './image-io'

export type CombineLayoutMode = 'horizontal' | 'vertical' | 'grid' | 'collage'
export type CombineSizing = 'autofit' | 'original'
export type CombineAlign = 0 | 0.5 | 1
export type CombineFit = 'contain' | 'cover'
export type CombineRotation = 0 | 90 | 180 | 270
export type CombineAspect = 'auto' | '1:1' | '4:5' | '3:4' | '16:9' | '9:16' | 'custom'
export type CombineCellRatio = 'square' | 'portrait' | 'landscape' | 'custom'
export type CombineIncompleteRow = 'center' | 'expand'
export type CombineInteractionMode = 'arrange' | 'adjust'

export interface CombineSource {
  id: string
  width: number
  height: number
}

export interface CombineAdjust {
  fit: CombineFit
  zoom: number
  offsetX: number
  offsetY: number
  rotation: CombineRotation
}

export interface CompositionRegion {
  id: string
  imageId: string
  x: number
  y: number
  width: number
  height: number
  fit: CombineFit
  zoom: number
  offsetX: number
  offsetY: number
  rotation: CombineRotation
}

export interface CombineDivider {
  id: string
  axis: 'x' | 'y'
  x: number
  y: number
  length: number
  index: number
  group: number
}

export interface CombineComposition {
  w: number
  h: number
  regions: CompositionRegion[]
  dividers: CombineDivider[]
  suggestionId: string
}

export interface CollageSuggestion {
  id: string
  label: string
  composition: CombineComposition
}

export interface PlacedImage {
  x: number
  y: number
  width: number
  height: number
  sourceWidth: number
  sourceHeight: number
}

export interface CombineLayoutInput {
  images: CombineSource[]
  layout: CombineLayoutMode
  sizing: CombineSizing
  gap: number
  padding: number
  align: CombineAlign
  autofit: number | null
  columns: number | null
  cellRatio: CombineCellRatio
  customRatioW: number
  customRatioH: number
  incompleteRow: CombineIncompleteRow
  aspect: CombineAspect
  customCanvasW: number | null
  customCanvasH: number | null
  defaultFit: CombineFit
  adjusts: Record<string, CombineAdjust>
  suggestionId: string
  colWeights: number[]
  rowWeights: number[]
  collageWeights: Record<string, number[]>
}

export const COMBINE_MAX_SPACING = 200
export const COMBINE_MIN_CELL = 24
export const COMBINE_MIN_ZOOM = 1
export const COMBINE_MAX_ZOOM = 4
export const COMBINE_HISTORY_LIMIT = 30
export const COMBINE_MAX_FILES = 20

export const COMBINE_DEFAULTS = {
  layout: 'horizontal' as CombineLayoutMode,
  sizing: 'autofit' as CombineSizing,
  gapText: '0',
  paddingText: '0',
  align: 0.5 as CombineAlign,
  format: 'png' as StillFormat,
  quality: 90,
  background: '#ffffff',
  transparent: true,
  autofitText: '',
  columnsText: '',
  cellRatio: 'square' as CombineCellRatio,
  customRatioW: '1',
  customRatioH: '1',
  incompleteRow: 'center' as CombineIncompleteRow,
  aspect: 'auto' as CombineAspect,
  customCanvasW: '',
  customCanvasH: '',
  cornerRadiusText: '0',
  defaultFit: 'contain' as CombineFit,
  interaction: 'arrange' as CombineInteractionMode,
}

export const DEFAULT_ADJUST: CombineAdjust = {
  fit: 'contain',
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
}

const ASPECT_VALUES: Record<Exclude<CombineAspect, 'auto' | 'custom'>, number> = {
  '1:1': 1,
  '4:5': 4 / 5,
  '3:4': 3 / 4,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
}

export function combineAdjust(adjusts: Record<string, CombineAdjust>, id: string, fallbackFit: CombineFit): CombineAdjust {
  const current = adjusts[id]
  if (!current) return { ...DEFAULT_ADJUST, fit: fallbackFit }
  return current
}

export function rotatedSize(width: number, height: number, rotation: CombineRotation): Size {
  return rotation === 90 || rotation === 270 ? { w: height, h: width } : { w: width, h: height }
}

export function nextRotation(rotation: CombineRotation, delta: number): CombineRotation {
  const next = (((rotation + delta) % 360) + 360) % 360
  return next as CombineRotation
}

export function parseSpacing(text: string) {
  const raw = String(text).trim()
  if (!raw) return { ok: false as const, empty: true, message: 'Enter a pixel value.' }
  const value = Number(raw)
  if (!Number.isFinite(value)) return { ok: false as const, empty: false, message: 'Enter a number of pixels.' }
  if (value < 0) return { ok: false as const, empty: false, message: 'Spacing cannot be negative.' }
  const rounded = Math.round(value)
  if (rounded > COMBINE_MAX_SPACING) {
    return { ok: false as const, empty: false, message: 'Use spacing up to ' + COMBINE_MAX_SPACING + ' px.' }
  }
  return { ok: true as const, value: rounded }
}

export function parsePositivePixels(text: string, label: string) {
  const raw = String(text).trim()
  if (!raw) return { ok: false as const, empty: true, message: 'Enter ' + label + '.' }
  const value = Number(raw)
  if (!Number.isFinite(value)) return { ok: false as const, empty: false, message: 'Enter a valid ' + label + '.' }
  const rounded = Math.round(value)
  if (rounded < 1) return { ok: false as const, empty: false, message: label + ' must be at least 1 px.' }
  if (rounded > limits.side) {
    return { ok: false as const, empty: false, message: 'Use dimensions up to ' + limits.side + ' px per side.' }
  }
  return { ok: true as const, value: rounded }
}

export function parseOptionalPixels(text: string, label: string) {
  if (!String(text).trim()) return { ok: true as const, value: null }
  const parsed = parsePositivePixels(text, label)
  if (!parsed.ok) return parsed
  return { ok: true as const, value: parsed.value }
}

export function parseRatioPart(text: string, label: string) {
  const raw = String(text).trim()
  if (!raw) return { ok: false as const, message: 'Enter a ' + label + '.' }
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) return { ok: false as const, message: 'Enter a positive ' + label + '.' }
  return { ok: true as const, value }
}

export function parseColumns(text: string, count: number) {
  if (!String(text).trim()) return { ok: true as const, value: suggestedColumns(count) }
  const parsed = parsePositivePixels(text, 'a column count')
  if (!parsed.ok) return parsed
  if (parsed.value > Math.max(1, count)) {
    return { ok: false as const, empty: false, message: 'Use at most ' + count + ' columns.' }
  }
  return parsed
}

export function parseCornerRadius(text: string) {
  const raw = String(text).trim()
  if (!raw) return { ok: true as const, value: 0 }
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) {
    return { ok: false as const, message: 'Corner radius cannot be negative.' }
  }
  return { ok: true as const, value: Math.min(200, Math.round(value)) }
}

export function suggestedColumns(count: number) {
  if (count <= 1) return 1
  if (count === 2) return 2
  if (count === 3) return 3
  if (count === 4) return 2
  if (count <= 6) return 3
  if (count <= 9) return 3
  if (count <= 12) return 4
  return Math.min(count, Math.ceil(Math.sqrt(count)))
}

export function defaultAutofit(images: CombineSource[], vertical: boolean) {
  if (!images.length) return 1
  const values = images.map((image) => (vertical ? image.width : image.height))
  return Math.max(1, Math.min(...values))
}

export function cellRatioValue(kind: CombineCellRatio, customW: number, customH: number) {
  if (kind === 'portrait') return 3 / 4
  if (kind === 'landscape') return 4 / 3
  if (kind === 'custom') return customW / customH
  return 1
}

export function canvasAspectValue(
  aspect: CombineAspect,
  customW: number | null,
  customH: number | null,
  fallback: number,
) {
  if (aspect === 'auto') return fallback
  if (aspect === 'custom') {
    if (customW && customH) return customW / customH
    return fallback
  }
  return ASPECT_VALUES[aspect]
}

export function evenWeights(count: number, existing: number[]) {
  if (existing.length === count && existing.every((value) => Number.isFinite(value) && value > 0)) {
    return existing.slice()
  }
  return Array.from({ length: count }, () => 1)
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function roundBox(x: number, y: number, w: number, h: number) {
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.max(1, Math.round(w)),
    height: Math.max(1, Math.round(h)),
  }
}

function regionFrom(
  image: CombineSource,
  box: { x: number; y: number; width: number; height: number },
  adjust: CombineAdjust,
): CompositionRegion {
  return {
    id: 'r-' + image.id,
    imageId: image.id,
    ...box,
    fit: adjust.fit,
    zoom: adjust.zoom,
    offsetX: adjust.offsetX,
    offsetY: adjust.offsetY,
    rotation: adjust.rotation,
  }
}

function applyAdjustments(
  regions: CompositionRegion[],
  images: CombineSource[],
  adjusts: Record<string, CombineAdjust>,
  fallbackFit: CombineFit,
) {
  const byId = new Map(images.map((image) => [image.id, image]))
  return regions.map((region) => {
    const image = byId.get(region.imageId)
    const adjust = combineAdjust(adjusts, region.imageId, fallbackFit)
    const next = { ...region, ...adjust }
    if (!image) return next
    const placed = placeImage(next, image.width, image.height)
    return { ...next, offsetX: placed.offsetX, offsetY: placed.offsetY, zoom: placed.zoom }
  })
}

export function placeImage(region: CompositionRegion, sourceW: number, sourceH: number) {
  const src = rotatedSize(sourceW, sourceH, region.rotation)
  const zoom = clamp(region.zoom, region.fit === 'cover' ? COMBINE_MIN_ZOOM : 0.25, COMBINE_MAX_ZOOM)
  const base =
    region.fit === 'contain'
      ? Math.min(region.width / src.w, region.height / src.h)
      : Math.max(region.width / src.w, region.height / src.h)
  const scale = base * zoom
  const width = src.w * scale
  const height = src.h * scale
  let offsetX = region.offsetX
  let offsetY = region.offsetY
  if (region.fit === 'cover') {
    const maxX = Math.max(0, (width - region.width) / 2)
    const maxY = Math.max(0, (height - region.height) / 2)
    offsetX = clamp(offsetX, -maxX, maxX)
    offsetY = clamp(offsetY, -maxY, maxY)
  } else {
    const maxX = Math.max(0, (region.width + width) / 2 - 1)
    const maxY = Math.max(0, (region.height + height) / 2 - 1)
    offsetX = clamp(offsetX, -maxX, maxX)
    offsetY = clamp(offsetY, -maxY, maxY)
  }
  return {
    x: region.x + (region.width - width) / 2 + offsetX,
    y: region.y + (region.height - height) / 2 + offsetY,
    width,
    height,
    sourceWidth: src.w,
    sourceHeight: src.h,
    zoom,
    offsetX,
    offsetY,
  }
}

function clampCanvas(w: number, h: number) {
  let width = Math.max(1, w)
  let height = Math.max(1, h)
  const longest = Math.max(width, height)
  if (longest > limits.side) {
    const scale = limits.side / longest
    width *= scale
    height *= scale
  }
  if (width * height > limits.pixels) {
    const scale = Math.sqrt(limits.pixels / (width * height))
    width *= scale
    height *= scale
  }
  return size(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)))
}

function fitCanvas(innerW: number, innerH: number, aspect: number | null, customW: number | null, customH: number | null) {
  if (customW && customH) return size(customW, customH)
  if (!aspect || !Number.isFinite(aspect) || aspect <= 0) {
    return size(Math.max(1, Math.round(innerW)), Math.max(1, Math.round(innerH)))
  }
  let w = innerW
  let h = innerH
  if (w / h > aspect) h = w / aspect
  else w = h * aspect
  const longest = Math.max(w, h)
  if (longest > limits.side) {
    const scale = limits.side / longest
    w *= scale
    h *= scale
  }
  return clampCanvas(w, h)
}

function distribute(total: number, weights: number[], gap: number) {
  const gaps = gap * Math.max(0, weights.length - 1)
  const space = Math.max(weights.length, total - gaps)
  const sum = weights.reduce((acc, value) => acc + value, 0) || weights.length
  const sizes: number[] = []
  let used = 0
  for (let i = 0; i < weights.length; i++) {
    const value = i === weights.length - 1 ? space - used : Math.max(COMBINE_MIN_CELL, Math.round((space * weights[i]!) / sum))
    sizes.push(value)
    used += value
  }
  const overflow = sizes.reduce((acc, value) => acc + value, 0) - space
  if (overflow !== 0 && sizes.length) sizes[sizes.length - 1] = Math.max(COMBINE_MIN_CELL, sizes[sizes.length - 1]! - overflow)
  return sizes
}

function layoutHorizontalOriginal(input: CombineLayoutInput) {
  const boxes = combine(
    input.images.map((image) => ({ w: image.width, h: image.height })),
    false,
    input.gap,
    input.padding,
    input.align,
  )
  return {
    w: boxes.w,
    h: boxes.h,
    regions: input.images.map((image, index) => {
      const box = boxes.boxes[index]!
      return regionFrom(image, { x: box.x, y: box.y, width: box.w, height: box.h }, combineAdjust(input.adjusts, image.id, 'contain'))
    }),
    dividers: [] as CombineDivider[],
    suggestionId: '',
  }
}

function layoutVerticalOriginal(input: CombineLayoutInput) {
  const boxes = combine(
    input.images.map((image) => ({ w: image.width, h: image.height })),
    true,
    input.gap,
    input.padding,
    input.align,
  )
  return {
    w: boxes.w,
    h: boxes.h,
    regions: input.images.map((image, index) => {
      const box = boxes.boxes[index]!
      return regionFrom(image, { x: box.x, y: box.y, width: box.w, height: box.h }, combineAdjust(input.adjusts, image.id, 'contain'))
    }),
    dividers: [] as CombineDivider[],
    suggestionId: '',
  }
}

function layoutHorizontalAutofit(input: CombineLayoutInput) {
  const height = input.autofit ?? defaultAutofit(input.images, false)
  const scaled = input.images.map((image) => {
    const src = rotatedSize(image.width, image.height, combineAdjust(input.adjusts, image.id, 'contain').rotation)
    const width = Math.max(1, Math.round((src.w * height) / src.h))
    return { image, width, height }
  })
  const contentW = scaled.reduce((sum, item) => sum + item.width, 0) + input.gap * (scaled.length - 1)
  const canvas = size(contentW + input.padding * 2, height + input.padding * 2)
  let x = input.padding
  const regions = scaled.map((item) => {
    const region = regionFrom(
      item.image,
      { x, y: input.padding, width: item.width, height: item.height },
      combineAdjust(input.adjusts, item.image.id, 'contain'),
    )
    x += item.width + input.gap
    return region
  })
  return { ...canvas, regions, dividers: [] as CombineDivider[], suggestionId: '' }
}

function layoutVerticalAutofit(input: CombineLayoutInput) {
  const width = input.autofit ?? defaultAutofit(input.images, true)
  const scaled = input.images.map((image) => {
    const src = rotatedSize(image.width, image.height, combineAdjust(input.adjusts, image.id, 'contain').rotation)
    const height = Math.max(1, Math.round((src.h * width) / src.w))
    return { image, width, height }
  })
  const contentH = scaled.reduce((sum, item) => sum + item.height, 0) + input.gap * (scaled.length - 1)
  const canvas = size(width + input.padding * 2, contentH + input.padding * 2)
  let y = input.padding
  const regions = scaled.map((item) => {
    const region = regionFrom(
      item.image,
      { x: input.padding, y, width: item.width, height: item.height },
      combineAdjust(input.adjusts, item.image.id, 'contain'),
    )
    y += item.height + input.gap
    return region
  })
  return { ...canvas, regions, dividers: [] as CombineDivider[], suggestionId: '' }
}

function autoGridCanvas(input: CombineLayoutInput, cols: number, rows: number, ratio: number) {
  const typical = Math.max(
    80,
    Math.round(
      input.images.reduce((sum, image) => sum + Math.min(image.width, image.height), 0) / Math.max(1, input.images.length),
    ),
  )
  const cellW = ratio >= 1 ? Math.round(typical * ratio) : typical
  const cellH = ratio >= 1 ? typical : Math.round(typical / ratio)
  const w = input.padding * 2 + cols * cellW + input.gap * (cols - 1)
  const h = input.padding * 2 + rows * cellH + input.gap * (rows - 1)
  return { w, h, cellW, cellH }
}

function layoutGrid(input: CombineLayoutInput) {
  const cols = Math.max(1, Math.min(input.images.length, input.columns ?? suggestedColumns(input.images.length)))
  const rows = Math.ceil(input.images.length / cols)
  const ratio = cellRatioValue(input.cellRatio, input.customRatioW, input.customRatioH)
  const auto = autoGridCanvas(input, cols, rows, ratio)
  const fallbackAspect = auto.w / auto.h
  const aspect =
    input.aspect === 'auto' && !(input.customCanvasW && input.customCanvasH)
      ? null
      : canvasAspectValue(input.aspect, input.customCanvasW, input.customCanvasH, fallbackAspect)
  const canvas =
    input.aspect === 'auto' && !input.customCanvasW
      ? clampCanvas(auto.w, auto.h)
      : fitCanvas(auto.w, auto.h, aspect, input.customCanvasW, input.customCanvasH)
  const innerW = canvas.w - input.padding * 2
  const innerH = canvas.h - input.padding * 2
  if (innerW < cols * COMBINE_MIN_CELL || innerH < rows * COMBINE_MIN_CELL) {
    throw new LimitError('Reduce padding or gap, or use a larger canvas.')
  }
  const colWeights = evenWeights(cols, input.colWeights)
  const rowWeights = evenWeights(rows, input.rowWeights)
  const colSizes = distribute(innerW, colWeights, input.gap)
  const rowSizes = distribute(innerH, rowWeights, input.gap)
  const regions: CompositionRegion[] = []
  const dividers: CombineDivider[] = []
  let y = input.padding
  for (let row = 0; row < rows; row++) {
    const start = row * cols
    const count = Math.min(cols, input.images.length - start)
    const rowH = rowSizes[row]!
    const usedW = colSizes.slice(0, count).reduce((sum, value) => sum + value, 0) + input.gap * Math.max(0, count - 1)
    let x = input.padding
    if (count < cols && input.incompleteRow === 'center') x += Math.round((innerW - usedW) / 2)
    const expand = count < cols && input.incompleteRow === 'expand'
    const expandSizes = expand ? distribute(innerW, Array.from({ length: count }, () => 1), input.gap) : colSizes.slice(0, count)
    for (let col = 0; col < count; col++) {
      const image = input.images[start + col]!
      const cellW = expandSizes[col]!
      regions.push(
        regionFrom(
          image,
          roundBox(x, y, cellW, rowH),
          combineAdjust(input.adjusts, image.id, input.defaultFit),
        ),
      )
      x += cellW + input.gap
    }
    y += rowH + input.gap
  }
  let dx = input.padding
  for (let col = 0; col < cols - 1; col++) {
    dx += colSizes[col]!
    dividers.push({
      id: 'gc' + col,
      axis: 'x',
      x: dx + input.gap / 2,
      y: input.padding,
      length: innerH,
      index: col,
      group: 0,
    })
    dx += input.gap
  }
  let dy = input.padding
  for (let row = 0; row < rows - 1; row++) {
    dy += rowSizes[row]!
    dividers.push({
      id: 'gr' + row,
      axis: 'y',
      x: input.padding,
      y: dy + input.gap / 2,
      length: innerW,
      index: row,
      group: 0,
    })
    dy += input.gap
  }
  return { w: canvas.w, h: canvas.h, regions, dividers, suggestionId: '' }
}

interface PackedRow {
  indexes: number[]
}

function packJustified(images: CombineSource[], targetAspect: number): PackedRow[] {
  if (images.length <= 1) return [{ indexes: images.map((_, index) => index) }]
  const aspects = images.map((image) => image.width / Math.max(1, image.height))
  const rows: PackedRow[] = []
  let current: number[] = []
  let sum = 0
  const target = Math.max(1.05, targetAspect)
  images.forEach((_, index) => {
    current.push(index)
    sum += aspects[index]!
    const last = index === images.length - 1
    if (!last && sum >= target) {
      rows.push({ indexes: current })
      current = []
      sum = 0
    }
  })
  if (current.length) {
    if (rows.length && current.length === 1 && rows[rows.length - 1]!.indexes.length > 1) {
      rows[rows.length - 1]!.indexes.push(current[0]!)
    } else rows.push({ indexes: current })
  }
  return rows.length ? rows : [{ indexes: images.map((_, index) => index) }]
}

function regionsFromRows(
  images: CombineSource[],
  rows: PackedRow[],
  canvas: Size,
  gap: number,
  padding: number,
  rowWeights: number[],
  cellWeights: Record<string, number[]>,
  adjusts: Record<string, CombineAdjust>,
  fit: CombineFit,
  suggestionId: string,
) {
  const innerW = canvas.w - padding * 2
  const innerH = canvas.h - padding * 2
  const weights = evenWeights(rows.length, rowWeights)
  const rowSizes = distribute(innerH, weights, gap)
  const regions: CompositionRegion[] = []
  const dividers: CombineDivider[] = []
  let y = padding
  rows.forEach((row, rowIndex) => {
    const rowH = rowSizes[rowIndex]!
    const key = suggestionId + ':r' + rowIndex
    const weightsForRow = evenWeights(
      row.indexes.length,
      cellWeights[key] || row.indexes.map((index) => images[index]!.width / images[index]!.height),
    )
    const colSizes = distribute(innerW, weightsForRow, gap)
    let x = padding
    row.indexes.forEach((imageIndex, col) => {
      const image = images[imageIndex]!
      regions.push(regionFrom(image, roundBox(x, y, colSizes[col]!, rowH), combineAdjust(adjusts, image.id, fit)))
      if (col < row.indexes.length - 1) {
        dividers.push({
          id: suggestionId + '-c' + rowIndex + '-' + col,
          axis: 'x',
          x: x + colSizes[col]! + gap / 2,
          y,
          length: rowH,
          index: col,
          group: rowIndex,
        })
      }
      x += colSizes[col]! + gap
    })
    if (rowIndex < rows.length - 1) {
      dividers.push({
        id: suggestionId + '-r' + rowIndex,
        axis: 'y',
        x: padding,
        y: y + rowH + gap / 2,
        length: innerW,
        index: rowIndex,
        group: 0,
      })
    }
    y += rowH + gap
  })
  return { regions, dividers }
}

function collageCanvas(input: CombineLayoutInput, fallbackAspect: number) {
  const longSide = Math.min(
    limits.side,
    Math.max(640, Math.max(...input.images.map((image) => Math.max(image.width, image.height))) * 2),
  )
  const aspect = canvasAspectValue(input.aspect, input.customCanvasW, input.customCanvasH, fallbackAspect)
  if (input.customCanvasW && input.customCanvasH) return size(input.customCanvasW, input.customCanvasH)
  if (aspect >= 1) return fitCanvas(longSide, longSide / aspect, aspect, null, null)
  return fitCanvas(longSide * aspect, longSide, aspect, null, null)
}

function collageFromRows(input: CombineLayoutInput, rows: PackedRow[], suggestionId: string, fallbackAspect: number) {
  const canvas = collageCanvas(input, fallbackAspect)
  const packed = regionsFromRows(
    input.images,
    rows,
    canvas,
    input.gap,
    input.padding,
    input.rowWeights,
    input.collageWeights,
    input.adjusts,
    input.defaultFit,
    suggestionId,
  )
  return { w: canvas.w, h: canvas.h, ...packed, suggestionId }
}

function splitColumns(images: CombineSource[]): number[][] {
  const mid = Math.ceil(images.length / 2)
  return [images.slice(0, mid).map((_, index) => index), images.slice(mid).map((_, index) => mid + index)]
}

function layoutFeaturedLeft(input: CombineLayoutInput, suggestionId: string) {
  const canvas = collageCanvas(input, 4 / 3)
  const innerW = canvas.w - input.padding * 2
  const innerH = canvas.h - input.padding * 2
  const heroW = Math.round(innerW * 0.62)
  const sideW = innerW - input.gap - heroW
  const rest = input.images.slice(1)
  const sideWeights = evenWeights(
    rest.length,
    input.collageWeights[suggestionId + ':side'] || rest.map((image) => image.height),
  )
  const sideSizes = distribute(innerH, sideWeights, input.gap)
  const regions: CompositionRegion[] = [
    regionFrom(
      input.images[0]!,
      roundBox(input.padding, input.padding, input.images.length === 1 ? innerW : heroW, innerH),
      combineAdjust(input.adjusts, input.images[0]!.id, input.defaultFit),
    ),
  ]
  const dividers: CombineDivider[] = []
  if (input.images.length > 1) {
    dividers.push({
      id: suggestionId + '-hero',
      axis: 'x',
      x: input.padding + heroW + input.gap / 2,
      y: input.padding,
      length: innerH,
      index: 0,
      group: 0,
    })
    let y = input.padding
    rest.forEach((image, index) => {
      regions.push(
        regionFrom(
          image,
          roundBox(input.padding + heroW + input.gap, y, sideW, sideSizes[index]!),
          combineAdjust(input.adjusts, image.id, input.defaultFit),
        ),
      )
      if (index < rest.length - 1) {
        dividers.push({
          id: suggestionId + '-s' + index,
          axis: 'y',
          x: input.padding + heroW + input.gap,
          y: y + sideSizes[index]! + input.gap / 2,
          length: sideW,
          index,
          group: 1,
        })
      }
      y += sideSizes[index]! + input.gap
    })
  }
  return { w: canvas.w, h: canvas.h, regions, dividers, suggestionId }
}

function layoutTwoOverWide(input: CombineLayoutInput, suggestionId: string) {
  const canvas = collageCanvas(input, 4 / 3)
  const innerW = canvas.w - input.padding * 2
  const innerH = canvas.h - input.padding * 2
  const topH = Math.round(innerH * 0.55)
  const botH = innerH - input.gap - topH
  const topCount = Math.min(2, input.images.length)
  const topWeights = evenWeights(
    topCount,
    input.collageWeights[suggestionId + ':top'] || input.images.slice(0, topCount).map((image) => image.width / image.height),
  )
  const topSizes = distribute(innerW, topWeights, input.gap)
  const regions: CompositionRegion[] = []
  const dividers: CombineDivider[] = []
  let x = input.padding
  for (let i = 0; i < topCount; i++) {
    const image = input.images[i]!
    regions.push(regionFrom(image, roundBox(x, input.padding, topSizes[i]!, topH), combineAdjust(input.adjusts, image.id, input.defaultFit)))
    x += topSizes[i]! + input.gap
  }
  if (topCount === 2) {
    dividers.push({
      id: suggestionId + '-top',
      axis: 'x',
      x: input.padding + topSizes[0]! + input.gap / 2,
      y: input.padding,
      length: topH,
      index: 0,
      group: 0,
    })
  }
  const rest = input.images.slice(topCount)
  if (rest.length) {
    dividers.push({
      id: suggestionId + '-band',
      axis: 'y',
      x: input.padding,
      y: input.padding + topH + input.gap / 2,
      length: innerW,
      index: 0,
      group: 1,
    })
    const botWeights = evenWeights(
      rest.length,
      input.collageWeights[suggestionId + ':bot'] || rest.map((image) => image.width / image.height),
    )
    const botSizes = distribute(innerW, botWeights, input.gap)
    x = input.padding
    rest.forEach((image, index) => {
      regions.push(
        regionFrom(
          image,
          roundBox(x, input.padding + topH + input.gap, botSizes[index]!, botH),
          combineAdjust(input.adjusts, image.id, input.defaultFit),
        ),
      )
      x += botSizes[index]! + input.gap
    })
  } else {
    regions.forEach((region) => {
      region.height = innerH
    })
  }
  return { w: canvas.w, h: canvas.h, regions, dividers, suggestionId }
}

function layoutColumns(input: CombineLayoutInput, suggestionId: string) {
  const canvas = collageCanvas(input, 1)
  const cols = splitColumns(input.images)
  const innerW = canvas.w - input.padding * 2
  const innerH = canvas.h - input.padding * 2
  const colWeights = evenWeights(cols.length, input.colWeights)
  const colSizes = distribute(innerW, colWeights, input.gap)
  const regions: CompositionRegion[] = []
  const dividers: CombineDivider[] = []
  let x = input.padding
  cols.forEach((indexes, col) => {
    const weights = evenWeights(
      indexes.length,
      input.collageWeights[suggestionId + ':c' + col] || indexes.map((index) => input.images[index]!.height),
    )
    const rowSizes = distribute(innerH, weights, input.gap)
    let y = input.padding
    indexes.forEach((imageIndex, row) => {
      const image = input.images[imageIndex]!
      regions.push(
        regionFrom(image, roundBox(x, y, colSizes[col]!, rowSizes[row]!), combineAdjust(input.adjusts, image.id, input.defaultFit)),
      )
      y += rowSizes[row]! + input.gap
    })
    if (col < cols.length - 1) {
      dividers.push({
        id: suggestionId + '-col',
        axis: 'x',
        x: x + colSizes[col]! + input.gap / 2,
        y: input.padding,
        length: innerH,
        index: col,
        group: 0,
      })
    }
    x += colSizes[col]! + input.gap
  })
  return { w: canvas.w, h: canvas.h, regions, dividers, suggestionId }
}

function collageAspect(images: CombineSource[]) {
  const avg = images.reduce((sum, image) => sum + image.width / image.height, 0) / Math.max(1, images.length)
  if (avg > 1.25) return 16 / 9
  if (avg < 0.85) return 3 / 4
  return 1
}

export function collageSuggestions(input: CombineLayoutInput): CollageSuggestion[] {
  if (input.images.length < 2) return []
  const fallback = collageAspect(input.images)
  const justified = collageFromRows(input, packJustified(input.images, canvasAspectValue(input.aspect, input.customCanvasW, input.customCanvasH, fallback)), 'justified', fallback)
  const featured = layoutFeaturedLeft(input, 'featured')
  const stacked = layoutTwoOverWide(input, 'bands')
  const columns = layoutColumns(input, 'columns')
  const unique: CollageSuggestion[] = []
  const seen = new Set<string>()
  const candidates: CollageSuggestion[] = [
    { id: 'justified', label: 'Balanced rows', composition: justified },
    { id: 'featured', label: 'Featured left', composition: featured },
    { id: 'bands', label: 'Wide base', composition: stacked },
    { id: 'columns', label: 'Two columns', composition: columns },
  ]
  for (const candidate of candidates) {
    const key = candidate.composition.regions.map((region) => region.x + ',' + region.y + ',' + region.width + ',' + region.height).join('|')
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(candidate)
  }
  return unique.slice(0, 4)
}

function layoutCollage(input: CombineLayoutInput) {
  const suggestions = collageSuggestions(input)
  const selected = suggestions.find((item) => item.id === input.suggestionId) || suggestions[0]
  if (!selected) {
    return layoutHorizontalAutofit(input)
  }
  return selected.composition
}

export function buildComposition(input: CombineLayoutInput): CombineComposition {
  if (input.images.length < 2) {
    throw new LimitError('Add at least two valid images.')
  }
  if (![input.gap, input.padding].every((n) => Number.isInteger(n) && n >= 0 && n <= COMBINE_MAX_SPACING)) {
    throw new LimitError('Check image count and spacing.')
  }
  let composition: CombineComposition
  if (input.layout === 'horizontal' && input.sizing === 'original') composition = layoutHorizontalOriginal(input)
  else if (input.layout === 'vertical' && input.sizing === 'original') composition = layoutVerticalOriginal(input)
  else if (input.layout === 'horizontal') composition = layoutHorizontalAutofit(input)
  else if (input.layout === 'vertical') composition = layoutVerticalAutofit(input)
  else if (input.layout === 'grid') composition = layoutGrid(input)
  else composition = layoutCollage(input)
  const fitted = applyAdjustments(composition.regions, input.images, input.adjusts, input.layout === 'horizontal' || input.layout === 'vertical' ? 'contain' : input.defaultFit)
  size(composition.w, composition.h)
  return { ...composition, regions: fitted }
}

export function tryBuildComposition(input: CombineLayoutInput) {
  try {
    return { ok: true as const, composition: buildComposition(input) }
  } catch (error) {
    return {
      ok: false as const,
      message: error instanceof LimitError ? error.message : 'Could not combine these images.',
    }
  }
}

export function hitRegion(composition: CombineComposition, x: number, y: number) {
  for (let i = composition.regions.length - 1; i >= 0; i--) {
    const region = composition.regions[i]!
    if (x >= region.x && y >= region.y && x <= region.x + region.width && y <= region.y + region.height) return region
  }
  return null
}

export function hitDivider(composition: CombineComposition, x: number, y: number, slop: number) {
  let best: CombineDivider | null = null
  let bestDist = slop
  for (const divider of composition.dividers) {
    const dist =
      divider.axis === 'x'
        ? Math.abs(x - divider.x) + (y < divider.y - slop || y > divider.y + divider.length + slop ? slop + 1 : 0)
        : Math.abs(y - divider.y) + (x < divider.x - slop || x > divider.x + divider.length + slop ? slop + 1 : 0)
    if (dist <= bestDist) {
      best = divider
      bestDist = dist
    }
  }
  return best
}

export function moveDividerWeights(
  weights: number[],
  index: number,
  delta: number,
  total: number,
) {
  const next = evenWeights(weights.length, weights)
  if (index < 0 || index >= next.length - 1) return next
  const pair = next[index]! + next[index + 1]!
  const minShare = Math.max(0.08, COMBINE_MIN_CELL / Math.max(total, 1))
  const shift = delta / Math.max(total, 1)
  const left = clamp(next[index]! / pair + shift, minShare, 1 - minShare) * pair
  next[index] = left
  next[index + 1] = pair - left
  return next
}

export function displayToOutput(
  canvas: { w: number; h: number },
  box: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
) {
  const x = ((clientX - box.left) / Math.max(1, box.width)) * canvas.w
  const y = ((clientY - box.top) / Math.max(1, box.height)) * canvas.h
  return { x, y }
}

export function alignmentVisible(images: CombineSource[], layout: CombineLayoutMode, sizing: CombineSizing) {
  if (sizing !== 'original') return false
  if (layout !== 'horizontal' && layout !== 'vertical') return false
  if (images.length < 2) return false
  const values = images.map((image) => (layout === 'vertical' ? image.width : image.height))
  return values.some((value) => value !== values[0])
}

export function combineCapacityMessage(existing: number, incoming: number) {
  const space = COMBINE_MAX_FILES - existing
  if (incoming <= space) return ''
  if (space <= 0) return 'You can combine up to ' + COMBINE_MAX_FILES + ' images.'
  return 'You can combine up to ' + COMBINE_MAX_FILES + ' images. There is space for ' + space + ' more.'
}

export function outputUsesAlpha(format: StillFormat, transparent: boolean) {
  return format !== 'jpeg' && transparent
}
