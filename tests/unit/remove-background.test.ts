import { expect, test } from 'vitest'
import {
  alphaMask,
  applyBrushStroke,
  DEFAULT_REFINE,
  MaskHistory,
  postprocessU2Net,
  preprocessU2Net,
  refineMask,
  subtractMask,
  U2NET_SIZE,
  upsampleMaskBilinear,
} from '../../app/lib/background-mask'

function ring() {
  const width = 7
  const data = new Uint8ClampedArray(width * width * 4).fill(255)
  for (let y = 2; y <= 4; y++) {
    for (let x = 2; x <= 4; x++) {
      const i = (y * width + x) * 4
      data[i] = 255
      data[i + 1] = 0
      data[i + 2] = 0
    }
  }
  data[(3 * width + 3) * 4] = 255
  data[(3 * width + 3) * 4 + 1] = 255
  data[(3 * width + 3) * 4 + 2] = 255
  return data
}

test('seed isolation removes only the clicked white region', () => {
  const data = ring()
  const seed = alphaMask(data, 7, 7, [255, 255, 255], 0, 0, 3 * 7 + 3)
  expect(seed[3 * 7 + 3]).toBe(0)
  expect(seed[0]).toBe(255)
  expect(seed[2 * 7 + 2]).toBe(255)
})

test('transparent source pixels stay transparent after restore-capable masking', () => {
  const data = new Uint8ClampedArray([255, 255, 255, 0, 255, 0, 0, 80])
  const alpha = alphaMask(data, 2, 1, [255, 255, 255], 0, 0, 'global')
  expect(alpha[0]).toBe(0)
  expect(alpha[1]).toBe(80)
})

test('subtractMask combines incremental removals without restoring removed pixels', () => {
  const a = new Uint8ClampedArray([255, 0, 128, 255])
  const b = new Uint8ClampedArray([0, 255, 64, 255])
  const combined = subtractMask(a, b)
  expect(Array.from(combined)).toEqual([0, 0, 64, 255])
})

test('applyBrushStroke interpolates smoothly and restore recovers original semi-transparent alpha', () => {
  const w = 20
  const h = 10
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 200
    rgba[i * 4 + 1] = 100
    rgba[i * 4 + 2] = 50
    rgba[i * 4 + 3] = 140
  }
  const mask = new Uint8ClampedArray(w * h).fill(140)
  // Fast horizontal stroke across 16 px with radius 2
  applyBrushStroke(mask, rgba, w, h, 2, 5, 18, 5, 2, 1, 'erase')
  for (let x = 2; x <= 18; x++) {
    expect(mask[5 * w + x]).toBe(0)
  }
  // Restore along the same line recovers original 140 alpha, not 255
  applyBrushStroke(mask, rgba, w, h, 2, 5, 18, 5, 2, 1, 'restore')
  for (let x = 2; x <= 18; x++) {
    expect(mask[5 * w + x]).toBe(140)
  }
})

test('refineMask returns original mask untouched for default options and supports expand/contract/feather', () => {
  const w = 9
  const h = 9
  const base = new Uint8ClampedArray(w * h).fill(0)
  for (let y = 3; y <= 5; y++) {
    for (let x = 3; x <= 5; x++) base[y * w + x] = 255
  }
  expect(refineMask(base, w, h, DEFAULT_REFINE)).toBe(base)

  const expanded = refineMask(base, w, h, { feather: 0, smooth: 0, expand: 1 })
  expect(expanded[2 * w + 4]).toBe(255)
  expect(expanded[0]).toBe(0)

  const contracted = refineMask(base, w, h, { feather: 0, smooth: 0, expand: -1 })
  expect(contracted[4 * w + 4]).toBe(255)
  expect(contracted[3 * w + 3]).toBe(0)

  const feathered = refineMask(base, w, h, { feather: 3, smooth: 0, expand: 0 })
  expect(feathered[2 * w + 4]).toBeGreaterThan(0)
  expect(feathered[2 * w + 4]).toBeLessThan(255)
})

test('U2Net preprocess, postprocess and bilinear upsample preserve dimensions and source alpha', () => {
  const w = 10
  const h = 8
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 255
    rgba[i * 4 + 1] = 128
    rgba[i * 4 + 2] = 0
    rgba[i * 4 + 3] = i === 0 ? 0 : i === 1 ? 100 : 255
  }
  const tensor = preprocessU2Net(rgba, w, h)
  expect(tensor.length).toBe(3 * U2NET_SIZE * U2NET_SIZE)

  const raw = new Float32Array(4)
  raw[0] = 0.1
  raw[1] = 0.5
  raw[2] = 0.9
  raw[3] = 0.9
  const norm = postprocessU2Net(raw, 4)
  expect(norm[0]).toBeCloseTo(0, 5)
  expect(norm[1]).toBeCloseTo(0.5, 5)
  expect(norm[2]).toBeCloseTo(1, 5)

  const prob = new Float32Array(4).fill(1)
  const up = upsampleMaskBilinear(prob, 2, 2, w, h, rgba)
  expect(up.length).toBe(w * h)
  expect(up[0]).toBe(0)
  expect(up[1]).toBe(100)
  expect(up[2]).toBe(255)
})

test('MaskHistory records minimal patches and supports undo, redo and bounded capacity', () => {
  const history = new MaskHistory(3)
  const w = 10
  const h = 10
  const mask = new Uint8ClampedArray(w * h).fill(255)

  const s0 = new Uint8ClampedArray(mask)
  mask[12] = 0
  expect(history.push(s0, mask, w, h)).toBe(true)
  expect(history.canUndo).toBe(true)
  expect(history.canRedo).toBe(false)

  // No-op push returns false
  expect(history.push(mask, mask, w, h)).toBe(false)

  const s1 = new Uint8ClampedArray(mask)
  mask[13] = 0
  history.push(s1, mask, w, h)

  expect(history.undo(mask, w)).toBe(true)
  expect(mask[13]).toBe(255)
  expect(mask[12]).toBe(0)
  expect(history.canRedo).toBe(true)

  expect(history.redo(mask, w)).toBe(true)
  expect(mask[13]).toBe(0)

  // Bounded capacity
  const s2 = new Uint8ClampedArray(mask)
  mask[14] = 0
  history.push(s2, mask, w, h)
  const s3 = new Uint8ClampedArray(mask)
  mask[15] = 0
  history.push(s3, mask, w, h)
  expect(history.length).toBe(3)
})
