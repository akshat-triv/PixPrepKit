/** Crop transforms operate on oriented pixels, then rotation/flip, then the crop rectangle. */
import { canvas2d } from './image-io'
import { cropRect, size, type Size } from './image-math'

export type RatioName = 'free' | 'original' | '1:1' | '4:3' | '3:2' | '16:9' | '9:16' | '4:5'

export const RATIOS: Record<Exclude<RatioName, 'free' | 'original'>, number> = {
  '1:1': 1,
  '4:3': 4 / 3,
  '3:2': 3 / 2,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '4:5': 4 / 5,
}

export function transformedSize(source: Size, rotation: number): Size {
  const turn = ((rotation % 360) + 360) % 360
  return turn === 90 || turn === 270 ? size(source.h, source.w) : size(source.w, source.h)
}

export function applyTransforms(
  source: CanvasImageSource,
  sourceSize: Size,
  rotation: number,
  flipH: boolean,
  flipV: boolean,
) {
  const out = transformedSize(sourceSize, rotation)
  const canvas = canvas2d(out.w, out.h)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.translate(out.w / 2, out.h / 2)
  ctx.rotate((rotation * Math.PI) / 180)
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1)
  ctx.drawImage(source, -sourceSize.w / 2, -sourceSize.h / 2)
  return canvas
}

export function clampCrop(source: Size, rect: { x: number; y: number; w: number; h: number }) {
  return cropRect(source, {
    x: rect.x,
    y: rect.y,
    w: Math.max(1, Math.round(rect.w)),
    h: Math.max(1, Math.round(rect.h)),
  })
}

export function ratioSize(source: Size, ratio: number) {
  let w = source.w
  let h = Math.max(1, Math.round(w / ratio))
  if (h > source.h) {
    h = source.h
    w = Math.max(1, Math.round(h * ratio))
  }
  return clampCrop(source, { x: Math.round((source.w - w) / 2), y: Math.round((source.h - h) / 2), w, h })
}
