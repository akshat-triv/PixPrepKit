/** Local PNG encode, quantize and lossless optimize. Browser worker only. */
import UPNG from './vendor/upng.js'
import initOxipng, { optimise as optimiseFn } from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js'
import { inspectPngMeta, pngFidelityIssue } from './png-meta'

export interface PngEncodeResult {
  bytes: ArrayBuffer
  keptOriginal: boolean
  limitation?: string
}

let ready: Promise<void> | undefined

async function ensureOxipng() {
  if (!ready) {
    ready = initOxipng().then(() => undefined)
  }
  await ready
}

function asBuffer(bytes: Uint8Array | ArrayBuffer): ArrayBuffer {
  if (bytes instanceof ArrayBuffer) return bytes.slice(0)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

function sliceBuffer(view: ArrayBufferView): ArrayBuffer {
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer
}

export async function optimizePngBytes(input: ArrayBuffer, level = 2): Promise<ArrayBuffer> {
  await ensureOxipng()
  const out = optimiseFn(new Uint8Array(input), level, false, false)
  return asBuffer(out)
}

function paletteColor(entry: { est?: { rgba?: number } }) {
  const packed = entry.est?.rgba ?? 0
  return {
    r: packed & 255,
    g: (packed >> 8) & 255,
    b: (packed >> 16) & 255,
    a: (packed >> 24) & 255,
  }
}

function nearest(palette: ReturnType<typeof paletteColor>[], r: number, g: number, b: number, a: number) {
  let best = 0
  let dist = Infinity
  for (let i = 0; i < palette.length; i++) {
    const c = palette[i]!
    const d = (c.r - r) ** 2 + (c.g - g) ** 2 + (c.b - b) ** 2 + (c.a - a) ** 2
    if (d < dist) {
      dist = d
      best = i
    }
  }
  return palette[best]!
}

export function ditherRgba(source: Uint8ClampedArray, width: number, height: number, paletteRgba: number[]) {
  const palette = paletteRgba.map((packed) => paletteColor({ est: { rgba: packed } }))
  const work = Float32Array.from(source)
  const out = new Uint8ClampedArray(source.length)
  const at = (x: number, y: number) => (y * width + x) * 4
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = at(x, y)
      const r = Math.max(0, Math.min(255, work[i]!))
      const g = Math.max(0, Math.min(255, work[i + 1]!))
      const b = Math.max(0, Math.min(255, work[i + 2]!))
      const a = Math.max(0, Math.min(255, work[i + 3]!))
      const chosen = nearest(palette, r, g, b, a)
      out[i] = chosen.r
      out[i + 1] = chosen.g
      out[i + 2] = chosen.b
      out[i + 3] = chosen.a
      const er = r - chosen.r
      const eg = g - chosen.g
      const eb = b - chosen.b
      const ea = a - chosen.a
      const spread = (dx: number, dy: number, factor: number) => {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) return
        const j = at(nx, ny)
        work[j] = (work[j] ?? 0) + er * factor
        work[j + 1] = (work[j + 1] ?? 0) + eg * factor
        work[j + 2] = (work[j + 2] ?? 0) + eb * factor
        work[j + 3] = (work[j + 3] ?? 0) + ea * factor
      }
      spread(1, 0, 7 / 16)
      spread(-1, 1, 3 / 16)
      spread(0, 1, 5 / 16)
      spread(1, 1, 1 / 16)
    }
  }
  return out
}

export function decodePngRgba(bytes: ArrayBuffer) {
  const decoded = UPNG.decode(bytes)
  const frames = UPNG.toRGBA8(decoded)
  const rgba = new Uint8ClampedArray(frames[0]!)
  return { width: decoded.width, height: decoded.height, depth: decoded.depth, rgba }
}

export async function encodePngRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  colors = 0,
  dither = false,
  optimize = true,
) {
  let pixels = rgba
  if (colors > 0) {
    const quantized = UPNG.quantize([sliceBuffer(rgba)], colors)
    const mapped = new Uint8ClampedArray(quantized.bufs[0]!)
    pixels = dither
      ? ditherRgba(
          rgba,
          width,
          height,
          quantized.plte.map((entry: { est?: { rgba?: number } }) => entry.est?.rgba ?? 0),
        )
      : mapped
  }
  const encoded = UPNG.encode([sliceBuffer(pixels)], width, height, 0)
  return optimize ? optimizePngBytes(encoded, 2) : encoded
}

export async function encodePngFromBytes(input: ArrayBuffer, colors = 0, dither = false) {
  const decoded = decodePngRgba(input)
  if (decoded.depth === 16 && colors === 0) {
    return losslessOptimizePng(input)
  }
  const bytes = await encodePngRgba(decoded.rgba, decoded.width, decoded.height, colors, dither)
  return { bytes, keptOriginal: false }
}

export async function losslessOptimizePng(input: ArrayBuffer): Promise<PngEncodeResult> {
  const source = inspectPngMeta(new Uint8Array(input))
  try {
    const optimized = await optimizePngBytes(input, 2)
    const output = inspectPngMeta(new Uint8Array(optimized))
    const issue = pngFidelityIssue(source, output)
    if (issue) return { bytes: input, keptOriginal: true, limitation: issue }
    if (source.bitDepth === 8) {
      const before = decodePngRgba(input)
      const after = decodePngRgba(optimized)
      if (before.rgba.length !== after.rgba.length) {
        return { bytes: input, keptOriginal: true, limitation: 'Lossless mode kept the original PNG.' }
      }
      for (let i = 0; i < before.rgba.length; i++) {
        if (before.rgba[i] !== after.rgba[i]) {
          return { bytes: input, keptOriginal: true, limitation: 'Lossless mode kept the original PNG.' }
        }
      }
    }
    if (optimized.byteLength >= input.byteLength) {
      return {
        bytes: input,
        keptOriginal: true,
        limitation: source.bitDepth === 16 ? 'This 16-bit PNG is already as small as lossless optimization allowed.' : undefined,
      }
    }
    return { bytes: optimized, keptOriginal: false }
  } catch {
    return {
      bytes: input,
      keptOriginal: true,
      limitation:
        source.bitDepth === 16 || source.hasIcc
          ? 'Lossless mode kept the original PNG because this variant could not be optimized safely.'
          : 'Lossless optimization was unavailable, so the original PNG was kept.',
    }
  }
}
