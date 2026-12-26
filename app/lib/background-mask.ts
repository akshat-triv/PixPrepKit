/** Mask processing, brush strokes, non-destructive edge refinement, U²-Net pre/post-processing, and patch history. */

export const U2NET_SIZE = 320
const IMAGENET_MEAN = [0.485, 0.456, 0.406] as const
const IMAGENET_STD = [0.229, 0.224, 0.225] as const

export interface RefineOptions {
  feather: number
  smooth: number
  expand: number
}

export const DEFAULT_REFINE: RefineOptions = {
  feather: 0,
  smooth: 0,
  expand: 0,
}

/** 4-connected color matching. Run inside a worker for full-size images.
 * Returns original alpha times keep factor, never modifies the source.
 * tolerance and softness are fractions of the RGB cube diagonal. */
export function alphaMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  rgb: readonly [number, number, number],
  tolerance: number,
  softness: number,
  scope: 'edges' | 'global' | number = 'edges',
) {
  const n = width * height
  if (
    ![width, height].every((x) => Number.isInteger(x) && x > 0 && x <= 4096) ||
    n > 8_000_000 ||
    rgba.length !== 4 * n
  )
    throw new RangeError('Invalid mask dimensions.')
  if (![tolerance, softness].every((x) => x >= 0 && x <= 1) || !rgb.every((x) => x >= 0 && x <= 255))
    throw new RangeError('Invalid color or threshold.')
  const out = new Uint8ClampedArray(n)
  const seen = new Uint8Array(n)
  const queue = new Uint32Array(scope === 'global' ? 0 : n)
  let read = 0,
    write = 0
  for (let i = 0; i < n; i++) out[i] = rgba[i * 4 + 3]!
  function visit(i: number) {
    if (seen[i]) return
    seen[i] = 1
    const o = 4 * i
    const d =
      Math.sqrt((rgba[o]! - rgb[0]) ** 2 + (rgba[o + 1]! - rgb[1]) ** 2 + (rgba[o + 2]! - rgb[2]) ** 2) /
      (255 * Math.sqrt(3))
    if (out[i] && d > tolerance + softness) return
    const keep = d <= tolerance ? 0 : softness ? Math.min(1, (d - tolerance) / softness) : 1
    out[i] = out[i]! * keep
    if (scope !== 'global') queue[write++] = i
  }
  if (scope === 'global') {
    for (let i = 0; i < n; i++) visit(i)
    return out
  }
  if (scope === 'edges') {
    for (let x = 0; x < width; x++) {
      visit(x)
      visit(n - width + x)
    }
    for (let y = 0; y < height; y++) {
      visit(y * width)
      visit(y * width + width - 1)
    }
  } else {
    if (!Number.isInteger(scope) || scope < 0 || scope >= n) throw new RangeError('Seed outside image')
    visit(scope)
  }
  while (read < write) {
    const i = queue[read++]!,
      x = i % width
    if (x > 0) visit(i - 1)
    if (x + 1 < width) visit(i + 1)
    if (i >= width) visit(i - width)
    if (i + width < n) visit(i + width)
  }
  return out
}

/** Combine an incremental seed removal onto an existing mask (keeps the minimum alpha). */
export function subtractMask(current: Uint8ClampedArray, next: Uint8ClampedArray) {
  const out = new Uint8ClampedArray(current.length)
  for (let i = 0; i < current.length; i++) {
    out[i] = Math.min(current[i]!, next[i]!)
  }
  return out
}

/** Stamp a circular brush dab onto mask in-place.
 * hardness in [0, 1]: 1 = hard edge, 0 = smooth radial falloff.
 * Restore recovers original source alpha (including semi-transparent pixels). */
export function applyBrushStamp(
  mask: Uint8ClampedArray,
  sourceRgba: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  hardness: number,
  mode: 'erase' | 'restore',
) {
  const r = Math.max(1, radius)
  const h = Math.max(0, Math.min(1, hardness))
  const inner = r * h
  const span = Math.max(0.001, r - inner)
  const minX = Math.max(0, Math.floor(cx - r))
  const maxX = Math.min(width - 1, Math.ceil(cx + r))
  const minY = Math.max(0, Math.floor(cy - r))
  const maxY = Math.min(height - 1, Math.ceil(cy + r))
  const rSq = r * r

  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy
    const dySq = dy * dy
    const row = y * width
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx
      const dSq = dx * dx + dySq
      if (dSq > rSq) continue
      const dist = Math.sqrt(dSq)
      let strength = 1
      if (dist > inner) {
        const t = (dist - inner) / span
        // Smoothstep falloff
        strength = 1 - t * t * (3 - 2 * t)
      }
      const idx = row + x
      const cur = mask[idx]!
      if (mode === 'erase') {
        const next = Math.round(cur * (1 - strength))
        if (next < cur) mask[idx] = next
      } else {
        const orig = sourceRgba[idx * 4 + 3]!
        const next = Math.round(cur + (orig - cur) * strength)
        if (next > cur) mask[idx] = Math.min(orig, next)
      }
    }
  }
}

/** Interpolate brush stamps along a segment to prevent gaps during fast pointer movement. */
export function applyBrushStroke(
  mask: Uint8ClampedArray,
  sourceRgba: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  hardness: number,
  mode: 'erase' | 'restore',
) {
  const dx = x1 - x0
  const dy = y1 - y0
  const dist = Math.hypot(dx, dy)
  const step = Math.max(1, radius * 0.25)
  const steps = Math.max(1, Math.ceil(dist / step))
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps
    applyBrushStamp(mask, sourceRgba, width, height, x0 + dx * t, y0 + dy * t, radius, hardness, mode)
  }
}

/** Separable 1D box blur (horizontal + vertical). */
function boxBlur(src: Uint8ClampedArray, width: number, height: number, radius: number): Uint8ClampedArray {
  const r = Math.max(0, Math.round(radius))
  if (r === 0) return new Uint8ClampedArray(src)
  const tmp = new Uint8ClampedArray(src.length)
  const out = new Uint8ClampedArray(src.length)
  const win = 2 * r + 1

  // Horizontal
  for (let y = 0; y < height; y++) {
    const row = y * width
    let sum = src[row]! * (r + 1)
    for (let x = 1; x <= r; x++) sum += src[row + Math.min(width - 1, x)]!
    for (let x = 0; x < width; x++) {
      tmp[row + x] = Math.round(sum / win)
      const addX = Math.min(width - 1, x + r + 1)
      const remX = Math.max(0, x - r)
      sum += src[row + addX]! - src[row + remX]!
    }
  }

  // Vertical
  for (let x = 0; x < width; x++) {
    let sum = tmp[x]! * (r + 1)
    for (let y = 1; y <= r; y++) sum += tmp[Math.min(height - 1, y) * width + x]!
    for (let y = 0; y < height; y++) {
      out[y * width + x] = Math.round(sum / win)
      const addY = Math.min(height - 1, y + r + 1)
      const remY = Math.max(0, y - r)
      sum += tmp[addY * width + x]! - tmp[remY * width + x]!
    }
  }
  return out
}

/** Separable morphological dilate (positive radius) or erode (negative radius). */
function morph(src: Uint8ClampedArray, width: number, height: number, amount: number): Uint8ClampedArray {
  const r = Math.abs(Math.round(amount))
  if (r === 0) return new Uint8ClampedArray(src)
  const dilate = amount > 0
  const tmp = new Uint8ClampedArray(src.length)
  const out = new Uint8ClampedArray(src.length)

  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      let best = dilate ? 0 : 255
      const target = dilate ? 255 : 0
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(width - 1, x + r)
      for (let xx = x0; xx <= x1; xx++) {
        const v = src[row + xx]!
        if (dilate ? v > best : v < best) {
          best = v
          if (best === target) break
        }
      }
      tmp[row + x] = best
    }
  }

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let best = dilate ? 0 : 255
      const target = dilate ? 255 : 0
      const y0 = Math.max(0, y - r)
      const y1 = Math.min(height - 1, y + r)
      for (let yy = y0; yy <= y1; yy++) {
        const v = tmp[yy * width + x]!
        if (dilate ? v > best : v < best) {
          best = v
          if (best === target) break
        }
      }
      out[y * width + x] = best
    }
  }
  return out
}

/** Non-destructive edge refinement computed from the underlying editable mask.
 * Default values (0, 0, 0) return the original mask untouched. */
export function refineMask(
  baseMask: Uint8ClampedArray,
  width: number,
  height: number,
  options: RefineOptions,
): Uint8ClampedArray {
  const expand = Math.max(-10, Math.min(10, Math.round(options.expand)))
  const smooth = Math.max(0, Math.min(10, Math.round(options.smooth)))
  const feather = Math.max(0, Math.min(15, Math.round(options.feather)))
  if (expand === 0 && smooth === 0 && feather === 0) return baseMask

  let cur = baseMask
  if (expand !== 0) cur = morph(cur, width, height, expand)
  if (smooth > 0) {
    cur = boxBlur(cur, width, height, smooth)
    // Gentle S-curve to re-crisp smoothed boundaries without jaggedness
    for (let i = 0; i < cur.length; i++) {
      const t = cur[i]! / 255
      cur[i] = Math.round((t * t * (3 - 2 * t)) * 255)
    }
  }
  if (feather > 0) {
    cur = boxBlur(boxBlur(cur, width, height, Math.max(1, Math.round(feather * 0.6))), width, height, Math.max(1, Math.round(feather * 0.6)))
  }
  return cur
}

/** Preprocess RGBA image to U²-NetP NCHW Float32Array [1, 3, 320, 320]. */
export function preprocessU2Net(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const size = U2NET_SIZE
  const plane = size * size
  const tensor = new Float32Array(3 * plane)
  const scaleX = width / size
  const scaleY = height / size

  for (let y = 0; y < size; y++) {
    const sy = Math.min(height - 1, (y + 0.5) * scaleY - 0.5)
    const y0 = Math.max(0, Math.floor(sy))
    const y1 = Math.min(height - 1, y0 + 1)
    const fy = sy - y0
    const row0 = y0 * width
    const row1 = y1 * width

    for (let x = 0; x < size; x++) {
      const sx = Math.min(width - 1, (x + 0.5) * scaleX - 0.5)
      const x0 = Math.max(0, Math.floor(sx))
      const x1 = Math.min(width - 1, x0 + 1)
      const fx = sx - x0

      const i00 = (row0 + x0) * 4
      const i10 = (row0 + x1) * 4
      const i01 = (row1 + x0) * 4
      const i11 = (row1 + x1) * 4

      const w00 = (1 - fx) * (1 - fy)
      const w10 = fx * (1 - fy)
      const w01 = (1 - fx) * fy
      const w11 = fx * fy

      const r = (rgba[i00]! * w00 + rgba[i10]! * w10 + rgba[i01]! * w01 + rgba[i11]! * w11) / 255
      const g = (rgba[i00 + 1]! * w00 + rgba[i10 + 1]! * w10 + rgba[i01 + 1]! * w01 + rgba[i11 + 1]! * w11) / 255
      const b = (rgba[i00 + 2]! * w00 + rgba[i10 + 2]! * w10 + rgba[i01 + 2]! * w01 + rgba[i11 + 2]! * w11) / 255

      const dst = y * size + x
      tensor[dst] = (r - IMAGENET_MEAN[0]) / IMAGENET_STD[0]
      tensor[plane + dst] = (g - IMAGENET_MEAN[1]) / IMAGENET_STD[1]
      tensor[2 * plane + dst] = (b - IMAGENET_MEAN[2]) / IMAGENET_STD[2]
    }
  }
  return tensor
}

/** Normalize raw U²-NetP output tensor to [0, 1] foreground probabilities. */
export function postprocessU2Net(raw: Float32Array, length = U2NET_SIZE * U2NET_SIZE): Float32Array {
  const out = new Float32Array(length)
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < length; i++) {
    const v = raw[i]!
    if (v < min) min = v
    if (v > max) max = v
  }
  const span = max - min
  if (span <= 1e-6) return out
  for (let i = 0; i < length; i++) {
    out[i] = Math.max(0, Math.min(1, (raw[i]! - min) / span))
  }
  return out
}

/** Bilinearly upsample a [0, 1] probability mask back to full source resolution
 * and multiply by the source image's existing alpha channel. */
export function upsampleMaskBilinear(
  probMask: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  sourceRgba: Uint8ClampedArray,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dstW * dstH)
  const scaleX = srcW / dstW
  const scaleY = srcH / dstH

  for (let y = 0; y < dstH; y++) {
    const sy = Math.max(0, Math.min(srcH - 1, (y + 0.5) * scaleY - 0.5))
    const y0 = Math.floor(sy)
    const y1 = Math.min(srcH - 1, y0 + 1)
    const fy = sy - y0
    const row0 = y0 * srcW
    const row1 = y1 * srcW
    const dstRow = y * dstW

    for (let x = 0; x < dstW; x++) {
      const sx = Math.max(0, Math.min(srcW - 1, (x + 0.5) * scaleX - 0.5))
      const x0 = Math.floor(sx)
      const x1 = Math.min(srcW - 1, x0 + 1)
      const fx = sx - x0

      const v00 = probMask[row0 + x0]!
      const v10 = probMask[row0 + x1]!
      const v01 = probMask[row1 + x0]!
      const v11 = probMask[row1 + x1]!

      const p = v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy
      const idx = dstRow + x
      out[idx] = Math.round(sourceRgba[idx * 4 + 3]! * Math.max(0, Math.min(1, p)))
    }
  }
  return out
}

/** Memory-conscious patch-based mask history (stores only the changed bounding box). */
export interface MaskPatch {
  x: number
  y: number
  w: number
  h: number
  before: Uint8ClampedArray
  after: Uint8ClampedArray
}

export class MaskHistory {
  private entries: MaskPatch[] = []
  private index = -1
  private readonly maxEntries: number

  constructor(maxEntries = 25) {
    this.maxEntries = maxEntries
  }

  get canUndo() {
    return this.index >= 0
  }

  get canRedo() {
    return this.index < this.entries.length - 1
  }

  get length() {
    return this.entries.length
  }

  clear() {
    this.entries = []
    this.index = -1
  }

  /** Record minimal changed bounding box between `before` and `after`. Returns true if any pixel changed. */
  push(before: Uint8ClampedArray, after: Uint8ClampedArray, width: number, height: number): boolean {
    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1

    for (let y = 0; y < height; y++) {
      const row = y * width
      for (let x = 0; x < width; x++) {
        if (before[row + x] !== after[row + x]) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }

    if (maxX < minX) return false

    const w = maxX - minX + 1
    const h = maxY - minY + 1
    const beforePatch = new Uint8ClampedArray(w * h)
    const afterPatch = new Uint8ClampedArray(w * h)

    for (let py = 0; py < h; py++) {
      const srcOffset = (minY + py) * width + minX
      const dstOffset = py * w
      beforePatch.set(before.subarray(srcOffset, srcOffset + w), dstOffset)
      afterPatch.set(after.subarray(srcOffset, srcOffset + w), dstOffset)
    }

    if (this.index < this.entries.length - 1) {
      this.entries = this.entries.slice(0, this.index + 1)
    }
    this.entries.push({ x: minX, y: minY, w, h, before: beforePatch, after: afterPatch })
    if (this.entries.length > this.maxEntries) {
      this.entries.shift()
    }
    this.index = this.entries.length - 1
    return true
  }

  undo(mask: Uint8ClampedArray, width: number): boolean {
    if (!this.canUndo) return false
    const patch = this.entries[this.index--]!
    applyPatch(mask, width, patch.x, patch.y, patch.w, patch.h, patch.before)
    return true
  }

  redo(mask: Uint8ClampedArray, width: number): boolean {
    if (!this.canRedo) return false
    const patch = this.entries[++this.index]!
    applyPatch(mask, width, patch.x, patch.y, patch.w, patch.h, patch.after)
    return true
  }
}

function applyPatch(
  mask: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  w: number,
  h: number,
  data: Uint8ClampedArray,
) {
  for (let py = 0; py < h; py++) {
    const dstOffset = (y + py) * width + x
    const srcOffset = py * w
    mask.set(data.subarray(srcOffset, srcOffset + w), dstOffset)
  }
}
