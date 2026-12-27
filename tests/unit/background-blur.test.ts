import { expect, test } from 'vitest'
import { blurRgba, boxKernel } from '../../app/lib/background-blur'

type Rgba = [number, number, number, number]

function image(width: number, height: number, at: (x: number, y: number) => Rgba) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4)
  return data
}
const checks = (x: number, y: number): Rgba => ((x >> 2) + (y >> 2)) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]
const pixel = (data: Uint8ClampedArray, width: number, x: number, y: number) => [
  ...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4),
]
/** Mean absolute difference between horizontal neighbours. */
function contrast(data: Uint8ClampedArray) {
  let total = 0
  for (let i = 4; i < data.length; i += 4) total += Math.abs(data[i]! - data[i - 4]!)
  return total / (data.length / 4)
}

test.each([0.5, 0.68, 1, 2, 12, 30])('three passes have the requested spread at sigma %s', (sigma) => {
  const { radius, edge } = boxKernel(sigma)
  let spread = 2 * edge * (radius + 1) ** 2
  for (let k = 1; k <= radius; k++) spread += 2 * k * k
  expect((3 * spread) / (2 * radius + 1 + 2 * edge)).toBeCloseTo(sigma * sigma, 8)
  expect(edge).toBeGreaterThanOrEqual(0)
  expect(edge).toBeLessThan(1)
})

test.each([
  [1, 1],
  [1, 7],
  [5, 3],
  [17, 90],
  [90, 17],
  [64, 64],
])('an opaque %s × %s image stays opaque at every intensity', (width, height) => {
  for (const sigma of [0.5, 2, 12, 30]) {
    const data = blurRgba(image(width, height, checks), width, height, sigma)
    expect(data.length).toBe(width * height * 4)
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255)
  }
})

test('edges repeat the nearest pixel, so a flat image is unchanged', () => {
  const flat = image(40, 30, () => [200, 90, 13, 255])
  expect(blurRgba(flat.slice(), 40, 30, 30)).toEqual(flat)
})

test('a point spreads like a Gaussian and evenly in both directions', () => {
  const sigma = 4
  const data = blurRgba(image(61, 61, (x) => (x === 30 ? [255, 255, 255, 255] : [0, 0, 0, 255])), 61, 61, sigma)
  for (let d = 0; d <= 10; d++) {
    const gaussian = (255 * Math.exp(-(d * d) / (2 * sigma * sigma))) / (sigma * Math.sqrt(2 * Math.PI))
    expect(Math.abs(pixel(data, 61, 30 + d, 30)[0]! - gaussian)).toBeLessThanOrEqual(1.5)
    expect(pixel(data, 61, 30 - d, 30)).toEqual(pixel(data, 61, 30 + d, 30))
  }
  const across = blurRgba(image(20, 33, checks), 20, 33, 3)
  const down = blurRgba(image(33, 20, (x, y) => checks(y, x)), 33, 20, 3)
  for (let y = 0; y < 33; y++)
    for (let x = 0; x < 20; x++)
      expect(Math.abs(pixel(across, 20, x, y)[0]! - pixel(down, 33, y, x)[0]!)).toBeLessThanOrEqual(1)
})

test('higher intensity removes more detail, and sigma 0 changes nothing', () => {
  const source = image(96, 96, checks)
  const levels = [0, 1, 2, 4].map((sigma) => contrast(blurRgba(source.slice(), 96, 96, sigma)))
  expect(levels[0]).toBe(contrast(source))
  for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeLessThan(levels[i - 1]!)
})

test('transparency is kept and hidden colour in clear pixels does not bleed', () => {
  const data = blurRgba(
    image(120, 20, (x) => (x < 60 ? [255, 0, 0, 0] : [0, 0, 255, 255])),
    120,
    20,
    4,
  )
  expect(pixel(data, 120, 0, 10)[3]).toBe(0)
  expect(pixel(data, 120, 119, 10)).toEqual([0, 0, 255, 255])
  const boundary = pixel(data, 120, 60, 10)
  expect(boundary[3]).toBeGreaterThan(100)
  expect(boundary[3]).toBeLessThan(160)
  for (let i = 0; i < data.length; i += 4) expect(data[i]).toBe(0)

  const half = blurRgba(image(30, 30, () => [80, 160, 240, 128]), 30, 30, 12)
  for (const [i, value] of [80, 160, 240, 128].entries())
    expect(Math.abs(pixel(half, 30, 0, 0)[i]! - value)).toBeLessThanOrEqual(1)
})

test('invalid input is rejected', () => {
  expect(() => blurRgba(new Uint8ClampedArray(8), 3, 1, 2)).toThrow(RangeError)
  expect(() => blurRgba(new Uint8ClampedArray(4), 1, 1, Number.NaN)).toThrow(RangeError)
  expect(() => blurRgba(new Uint8ClampedArray(4), 1, 1, -1)).toThrow(RangeError)
  expect(() => blurRgba(new Uint8ClampedArray(16), 2, 2, 2, new Uint8ClampedArray(3))).toThrow(RangeError)
})

test('a foreground mask excludes subject colour from the blurred background', () => {
  const sky: Rgba = [187, 228, 252, 255]
  const orange: Rgba = [255, 102, 0, 255]
  const isSubject = (x: number, y: number) => x >= 20 && x < 40 && y >= 20 && y < 40
  const mask = new Uint8ClampedArray(60 * 60)
  for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) mask[y * 60 + x] = isSubject(x, y) ? 255 : 0

  for (const sigma of [2, 12, 30]) {
    const data = blurRgba(
      image(60, 60, (x, y) => (isSubject(x, y) ? orange : sky)),
      60,
      60,
      sigma,
      mask,
    )
    // Background pixels right next to the subject stay pure sky with no orange bleed.
    for (const [x, y] of [[19, 30], [40, 30], [30, 19], [30, 40], [0, 0], [59, 59]]) {
      const actual = pixel(data, 60, x!, y!)
      for (let c = 0; c < 4; c++) expect(Math.abs(actual[c]! - sky[c]!)).toBeLessThanOrEqual(1)
    }
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255)
  }
})

test('a masked source with real transparency preserves blurred alpha without subject bleed', () => {
  const mask = new Uint8ClampedArray(80 * 20)
  for (let y = 0; y < 20; y++) for (let x = 60; x < 80; x++) mask[y * 80 + x] = 255
  const data = blurRgba(
    image(80, 20, (x) => (x < 30 ? [0, 255, 0, 0] : x < 60 ? [0, 0, 255, 255] : [255, 0, 0, 255])),
    80,
    20,
    4,
    mask,
  )
  // Transparent region stays transparent; blue background near red subject has no red bleed.
  expect(pixel(data, 80, 0, 10)[3]).toBe(0)
  expect(pixel(data, 80, 59, 10)).toEqual([0, 0, 255, 255])
  const boundary = pixel(data, 80, 30, 10)
  expect(boundary[3]).toBeGreaterThan(100)
  expect(boundary[3]).toBeLessThan(160)
  expect(boundary[0]).toBe(0)
  expect(boundary[1]).toBe(0)
})

test('a full-foreground mask produces valid pixels without NaN', () => {
  const mask = new Uint8ClampedArray(20 * 20).fill(255)
  const data = blurRgba(image(20, 20, () => [255, 102, 0, 255]), 20, 20, 12, mask)
  for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255)
})
