import { expect, test } from 'vitest'
import { fit, scaled, combine, cropRect, size, overlayRect, pageBox } from '../../app/lib/image-math'
import { compressToTarget } from '../../app/lib/target-size'
import { alphaMask } from '../../app/lib/background-mask'
const photo = size(400, 200)
test('decimal budget, dimensions and bounded quality search', async () => {
  const result = await compressToTarget(async (q) => ({ size: Math.round(q * 200000) }), 100000)
  expect(result).toMatchObject({ quality: 50, met: true, file: { size: 100000 } })
  expect(result.attempts).toBeLessThanOrEqual(12)
})
test('infeasible and cancelled compression', async () => {
  expect((await compressToTarget(async () => ({ size: 800 }), 100)).met).toBe(false)
  await expect(compressToTarget(async () => ({ size: 80 }), 100, AbortSignal.abort())).rejects.toThrow()
})
test('fit and percentage never stretch', () => {
  expect(fit(photo, size(150, 150))).toEqual(size(150, 75))
  expect(fit(photo, size(800, 900))).toEqual(photo)
  expect(scaled(photo, 50)).toEqual(size(200, 100))
  expect(scaled(size(1, 8), 5)).toEqual(size(1, 1))
})
test('reject invalid canvases before allocation', () => {
  for (const n of [0, -1, Infinity, NaN, 1.5, 8193]) expect(() => size(n, 10)).toThrow()
  expect(() => size(6000, 6000)).toThrow()
})
test('clamp manual crop to transformed pixels', () => {
  expect(cropRect(photo, { x: 365, y: -10, w: 100, h: 80 })).toEqual({ x: 300, y: 0, w: 100, h: 80 })
})
test('PDF points, margins and orientation', () => {
  const box = pageBox(photo, 'letter', 'auto', 0)
  expect(box).toMatchObject({ w: 792, h: 612, photo: { x: 0, y: 108, w: 792, h: 396 } })
  expect(pageBox(photo, 'fit', 'auto', 0).w).toBe(300)
  expect(() => pageBox(photo, 'a4', 'portrait', 106)).toThrow()
})
test('join geometry and alignment', () => {
  const inputs = [size(100, 50), size(60, 80)]
  expect(combine(inputs, false, 10, 5, 0.5)).toMatchObject({
    w: 180,
    h: 90,
    boxes: [
      { x: 5, y: 20 },
      { x: 115, y: 5 },
    ],
  })
  expect(combine(inputs, true, 10, 5, 0)).toMatchObject({ w: 110, h: 150 })
})
test('relative signature remains inside margin', () => {
  expect(overlayRect(photo, size(200, 100), 0.25, { x: 1, y: 1 }, 0.05)).toEqual({
    x: 290,
    y: 140,
    w: 100,
    h: 50,
  })
})
test('edge selection preserves enclosed white and source alpha', () => {
  const data = new Uint8ClampedArray(5 * 5 * 4).fill(255)
  for (const i of [7, 11, 13, 17]) data.fill(0, i * 4, i * 4 + 3)
  data[12 * 4 + 3] = 123
  const alpha = (s: 'edges' | 'global' | number) => alphaMask(data, 5, 5, [255, 255, 255], 0, 0, s)
  expect(alpha('edges')[12]).toBe(123)
  expect(alpha('global')[12]).toBe(0)
  expect(alpha(12)[0]).toBe(255)
  expect(alpha('edges')[0]).toBe(0)
  expect(data[12 * 4 + 3]).toBe(123)
})
test('feather attenuates existing alpha and flood fill never wraps rows', () => {
  const pixels = new Uint8ClampedArray([
    0, 0, 0, 255, 255, 255, 255, 100, 255, 255, 255, 255, 0, 0, 0, 255,
  ])
  expect([...alphaMask(pixels, 2, 2, [255, 255, 255], 0, 0, 1)]).toEqual([255, 0, 255, 255])
  expect(alphaMask(pixels, 2, 2, [230, 230, 230], 0, 0.2, 'global')[1]).toBe(49)
})
