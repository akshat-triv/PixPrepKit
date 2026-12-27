/** Gaussian-like blur with clamped edges. Pure and synchronous: run it inside a worker for large images. */

const PASSES = 3
/** Columns handled together, so the vertical pass reads memory in short contiguous runs. */
const COLUMN_BLOCK = 16

/** Box radius plus the fractional weight of the two outer samples, so that three passes match sigma exactly. */
export function boxKernel(sigma: number) {
  const variance = (sigma * sigma) / PASSES
  const radius = Math.floor((Math.sqrt(12 * variance + 1) - 1) / 2)
  const width = 2 * radius + 1
  const inner = (radius * (radius + 1) * width) / 3
  const edge = (variance * width - inner) / (2 * (radius + 1) ** 2 - 2 * variance)
  return { radius, edge }
}

/** One sliding-window pass over `count` samples of `lanes` interleaved values. */
function boxPass(
  src: Float32Array,
  dst: Float32Array,
  count: number,
  lanes: number,
  radius: number,
  edge: number,
  sums: Float64Array,
) {
  const last = count - 1
  const norm = 1 / (2 * radius + 1 + 2 * edge)
  sums.fill(0)
  for (let k = -radius; k <= radius; k++) {
    const at = Math.max(0, Math.min(last, k)) * lanes
    for (let c = 0; c < lanes; c++) sums[c]! += src[at + c]!
  }
  for (let i = 0; i < count; i++) {
    const out = i * lanes
    const before = Math.max(0, i - radius - 1) * lanes
    const after = Math.min(last, i + radius + 1) * lanes
    const leaving = Math.max(0, i - radius) * lanes
    for (let c = 0; c < lanes; c++) {
      const next = src[after + c]!
      const sum = sums[c]!
      dst[out + c] = (sum + edge * (src[before + c]! + next)) * norm
      sums[c] = sum + next - src[leaving + c]!
    }
  }
}

/**
 * Blur straight-alpha RGBA in place. Samples outside the image repeat the nearest edge pixel, so an
 * opaque image stays opaque. Colour is weighted by alpha, so hidden colour in clear pixels never shows.
 */
export function blurRgba(data: Uint8ClampedArray, width: number, height: number, sigma: number) {
  if (![width, height].every((n) => Number.isInteger(n) && n > 0) || data.length !== width * height * 4)
    throw new RangeError('Invalid blur dimensions.')
  if (!Number.isFinite(sigma) || sigma < 0) throw new RangeError('Invalid blur intensity.')
  if (sigma === 0) return data

  const { radius, edge } = boxKernel(sigma)
  const size = Math.max(width * 4, height * COLUMN_BLOCK * 4)
  let line = new Float32Array(size)
  let spare = new Float32Array(size)
  const sums = new Float64Array(COLUMN_BLOCK * 4)

  const blurLine = (count: number, lanes: number) => {
    for (let pass = 0; pass < PASSES; pass++) {
      boxPass(line, spare, count, lanes, radius, edge, sums)
      const swap = line
      line = spare
      spare = swap
    }
  }

  // Rows: straight alpha in, premultiplied out.
  for (let y = 0; y < height; y++) {
    const row = y * width * 4
    for (let i = 0; i < width * 4; i += 4) {
      const alpha = data[row + i + 3]!
      const weight = alpha / 255
      line[i] = data[row + i]! * weight
      line[i + 1] = data[row + i + 1]! * weight
      line[i + 2] = data[row + i + 2]! * weight
      line[i + 3] = alpha
    }
    blurLine(width, 4)
    for (let i = 0; i < width * 4; i++) data[row + i] = line[i]!
  }

  // Columns: premultiplied in, straight alpha out.
  for (let x = 0; x < width; x += COLUMN_BLOCK) {
    const lanes = Math.min(COLUMN_BLOCK, width - x) * 4
    for (let y = 0; y < height; y++) {
      const from = (y * width + x) * 4
      const to = y * lanes
      for (let c = 0; c < lanes; c++) line[to + c] = data[from + c]!
    }
    blurLine(height, lanes)
    for (let y = 0; y < height; y++) {
      const from = y * lanes
      const to = (y * width + x) * 4
      for (let c = 0; c < lanes; c += 4) {
        const alpha = line[from + c + 3]!
        const scale = alpha > 0 ? 255 / alpha : 0
        data[to + c] = line[from + c]! * scale
        data[to + c + 1] = line[from + c + 1]! * scale
        data[to + c + 2] = line[from + c + 2]! * scale
        data[to + c + 3] = alpha
      }
    }
  }
  return data
}
