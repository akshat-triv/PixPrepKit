import { expect, test } from 'vitest'
import { clampCrop, ratioSize, transformedSize } from '../../app/lib/crop'
import {
  applyNumericSize,
  constrainRectToRatio,
  containImageBox,
  dimensionsForRatio,
  displayToImage,
  flipRectHorizontal,
  flipRectVertical,
  hitTest,
  imageToDisplay,
  largestRatioRect,
  moveRect,
  parseCustomRatio,
  ratioValue,
  rectFromDrag,
  resizeFromHandle,
  rotateRectClockwise,
  rotateRectCounterclockwise,
  rotateRatioPreset,
  swapRatioPreset,
  type CropRect,
  type ImageSize,
} from '../../app/lib/crop-geometry'

const square: ImageSize = { width: 621, height: 621 }
const landscape: ImageSize = { width: 1000, height: 600 }
const sample: CropRect = { x: 100, y: 50, width: 300, height: 200 }

test('rotation swaps sides and crop stays inside bounds', () => {
  expect(transformedSize({ w: 400, h: 200 }, 90)).toEqual({ w: 200, h: 400 })
  expect(clampCrop({ w: 400, h: 200 }, { x: 365, y: -10, w: 100, h: 80 })).toEqual({ x: 300, y: 0, w: 100, h: 80 })
  expect(ratioSize({ w: 400, h: 200 }, 1)).toEqual({ x: 100, y: 0, w: 200, h: 200 })
})

test('fixed ratios produce the expected pixel sizes', () => {
  expect(dimensionsForRatio(square, 1, 'width', 320, 1)).toEqual({ width: 320, height: 320 })
  expect(dimensionsForRatio(square, 16 / 9, 'width', 320, 1)).toEqual({ width: 320, height: 180 })
  expect(dimensionsForRatio({ width: 800, height: 800 }, 4 / 5, 'width', 400, 1)).toEqual({ width: 400, height: 500 })
  expect(dimensionsForRatio({ width: 800, height: 800 }, 9 / 16, 'height', 1, 480)).toEqual({ width: 270, height: 480 })
})

test('changing width with a locked ratio updates height', () => {
  const start = largestRatioRect(square, 1)
  expect(applyNumericSize(square, start, { width: 320 }, 1)).toMatchObject({ width: 320, height: 320 })
  expect(applyNumericSize(square, start, { width: 320 }, 16 / 9)).toMatchObject({ width: 320, height: 180 })
})

test('freeform keeps independent dimensions and original follows the image', () => {
  expect(applyNumericSize(landscape, sample, { width: 320, height: 111 }, null)).toMatchObject({ width: 320, height: 111 })
  expect(ratioValue('original', landscape)).toBeCloseTo(1000 / 600)
  expect(ratioValue('original', { width: 600, height: 1000 })).toBeCloseTo(600 / 1000)
  expect(ratioValue('free', landscape)).toBeNull()
})

test('custom ratios are enforced and invalid values are rejected', () => {
  expect(parseCustomRatio('21', '9').ok).toBe(true)
  expect(parseCustomRatio('0', '9').ok).toBe(false)
  expect(parseCustomRatio('-2', '3').ok).toBe(false)
  expect(parseCustomRatio('Infinity', '3').ok).toBe(false)
  const custom = ratioValue('custom', square, 21, 9)!
  expect(dimensionsForRatio(square, custom, 'width', 210, 1)).toEqual({ width: 210, height: 90 })
})

test('ratio stays valid at image boundaries and after rounding', () => {
  const fitted = constrainRectToRatio(square, { x: 500, y: 500, width: 320, height: 10 }, 16 / 9, 'width')
  expect(fitted.x + fitted.width).toBeLessThanOrEqual(621)
  expect(fitted.y + fitted.height).toBeLessThanOrEqual(621)
  expect(fitted.width / fitted.height).toBeGreaterThan(1.7)
  expect(fitted.width / fitted.height).toBeLessThan(1.85)
  const tiny = dimensionsForRatio({ width: 8, height: 8 }, 16 / 9, 'width', 3, 1)
  expect(tiny.width).toBeGreaterThanOrEqual(1)
  expect(tiny.height).toBeGreaterThanOrEqual(1)
})

test('corner and edge resizing keep the opposite side anchored', () => {
  const start: CropRect = { x: 40, y: 30, width: 80, height: 60 }
  expect(resizeFromHandle(landscape, start, 'se', { x: 160, y: 120 }, null)).toEqual({ x: 40, y: 30, width: 120, height: 90 })
  expect(resizeFromHandle(landscape, start, 'nw', { x: 20, y: 10 }, null)).toEqual({ x: 20, y: 10, width: 100, height: 80 })
  expect(resizeFromHandle(landscape, start, 'e', { x: 150, y: 10 }, null)).toEqual({ x: 40, y: 30, width: 110, height: 60 })
  expect(resizeFromHandle(landscape, start, 'w', { x: 10, y: 80 }, null)).toEqual({ x: 10, y: 30, width: 110, height: 60 })
  expect(resizeFromHandle(landscape, start, 'n', { x: 90, y: 10 }, null)).toEqual({ x: 40, y: 10, width: 80, height: 80 })
  expect(resizeFromHandle(landscape, start, 's', { x: 90, y: 120 }, null)).toEqual({ x: 40, y: 30, width: 80, height: 90 })
})

test('fixed-ratio corner resize preserves the ratio and opposite corner', () => {
  const start: CropRect = { x: 100, y: 80, width: 160, height: 90 }
  const next = resizeFromHandle(landscape, start, 'se', { x: 420, y: 400 }, 16 / 9)
  expect(next.x).toBe(100)
  expect(next.y).toBe(80)
  expect(next.width / next.height).toBeGreaterThan(1.7)
  expect(next.width / next.height).toBeLessThan(1.85)
})

test('resizing cannot invert, go negative or leave the image', () => {
  const start: CropRect = { x: 40, y: 30, width: 80, height: 60 }
  const inverted = resizeFromHandle(landscape, start, 'se', { x: 10, y: 10 }, null)
  expect(inverted.width).toBeGreaterThanOrEqual(1)
  expect(inverted.height).toBeGreaterThanOrEqual(1)
  const overflow = resizeFromHandle(landscape, start, 'se', { x: 4000, y: 4000 }, null)
  expect(overflow.x + overflow.width).toBeLessThanOrEqual(1000)
  expect(overflow.y + overflow.height).toBeLessThanOrEqual(600)
  const moved = moveRect(landscape, start, 5000, -40)
  expect(moved).toEqual({ x: 920, y: 0, width: 80, height: 60 })
})

test('drawing works in all four directions', () => {
  expect(rectFromDrag(landscape, { x: 10, y: 10 }, { x: 40, y: 50 }, null)).toEqual({ x: 10, y: 10, width: 30, height: 40 })
  expect(rectFromDrag(landscape, { x: 40, y: 10 }, { x: 10, y: 50 }, null)).toEqual({ x: 10, y: 10, width: 30, height: 40 })
  expect(rectFromDrag(landscape, { x: 10, y: 50 }, { x: 40, y: 10 }, null)).toEqual({ x: 10, y: 10, width: 30, height: 40 })
  expect(rectFromDrag(landscape, { x: 40, y: 50 }, { x: 10, y: 10 }, null)).toEqual({ x: 10, y: 10, width: 30, height: 40 })
})

test('display conversion accounts for scale, letterboxing and device pixels', () => {
  const half = imageToDisplay({ x: 100, y: 50, width: 200, height: 100 }, landscape, { width: 500, height: 300 })
  expect(half).toEqual({ x: 50, y: 25, width: 100, height: 50 })
  const back = displayToImage(landscape, { left: 20, top: 10, width: 500, height: 300 }, 70, 35)
  expect(back.x).toBeCloseTo(100)
  expect(back.y).toBeCloseTo(50)
  const fractional = displayToImage({ width: 300, height: 200 }, { left: 0, top: 0, width: 100, height: 66.666 }, 50, 33.333)
  expect(fractional.x).toBeCloseTo(150, 0)
  const squareBox = containImageBox({ width: 400, height: 400 }, landscape)
  expect(squareBox.displayWidth).toBeCloseTo(400)
  expect(squareBox.displayHeight).toBeCloseTo(240)
  expect(squareBox.offsetY).toBeCloseTo(80)
  const portrait = containImageBox({ width: 600, height: 300 }, { width: 400, height: 800 })
  expect(portrait.displayHeight).toBeCloseTo(300)
  expect(portrait.offsetX).toBeGreaterThan(0)
  const dpr = displayToImage(landscape, { left: 0, top: 0, width: 250, height: 150 }, 125, 75)
  expect(dpr).toEqual({ x: 500, y: 300 })
})

test('selection transforms match the documented pixel mapping', () => {
  expect(flipRectHorizontal(landscape, sample)).toEqual({ x: 600, y: 50, width: 300, height: 200 })
  expect(flipRectVertical(landscape, sample)).toEqual({ x: 100, y: 350, width: 300, height: 200 })
  expect(rotateRectClockwise(landscape, sample)).toEqual({
    image: { width: 600, height: 1000 },
    rect: { x: 350, y: 100, width: 200, height: 300 },
  })
  expect(rotateRectCounterclockwise(landscape, sample)).toEqual({
    image: { width: 600, height: 1000 },
    rect: { x: 50, y: 600, width: 200, height: 300 },
  })
})

test('repeated transforms restore the original selection', () => {
  let image = landscape
  let rect = sample
  for (let i = 0; i < 4; i++) {
    const next = rotateRectClockwise(image, rect)
    image = next.image
    rect = next.rect
  }
  expect(image).toEqual(landscape)
  expect(rect).toEqual(sample)
  expect(flipRectHorizontal(landscape, flipRectHorizontal(landscape, sample))).toEqual(sample)
  expect(flipRectVertical(landscape, flipRectVertical(landscape, sample))).toEqual(sample)
  const mixed = rotateRectClockwise(landscape, flipRectHorizontal(landscape, sample))
  const restored = flipRectHorizontal(mixed.image, rotateRectCounterclockwise(mixed.image, mixed.rect).rect)
  expect(rotateRectCounterclockwise(mixed.image, mixed.rect).image).toEqual(landscape)
  expect(restored.width).toBe(300)
})

test('orientation swap and hit testing prefer handles over the interior', () => {
  expect(swapRatioPreset('16:9')).toBe('9:16')
  expect(rotateRatioPreset('4:5')).toBe('5:4')
  expect(rotateRatioPreset('1:1')).toBe('1:1')
  const box = { x: 40, y: 40, width: 120, height: 80 }
  expect(hitTest(box, { x: 40, y: 40 }, 22)).toBe('nw')
  expect(hitTest(box, { x: 100, y: 40 }, 12)).toBe('n')
  expect(hitTest(box, { x: 80, y: 70 }, 12)).toBe('move')
  expect(hitTest(box, { x: 10, y: 10 }, 12)).toBe('create')
})
