import {
  defaultFormat,
  drawSource,
  MAX_COLOR_TRIALS,
  MAX_RESIZE_SIZES,
  meetsBudget,
  minResizeSize,
  nextResizeSize,
  originalEligible,
  pickBestCandidate,
  PNG_STRENGTH_COLORS,
  sizeAtLongest,
  type CompressMode,
  type PngMode,
  type PngStrength,
} from './compress'
import {
  decodeImage,
  encodeRaster,
  ImageError,
  verifyRasterBlob,
  type StillFormat,
} from './image-io'
import { size, type Size } from './image-math'
import { compressToTarget } from './target-size'

async function pngCodec() {
  return import('./png-client')
}

export type CompressStage =
  | 'analysing'
  | 'optimizing-png'
  | 'reducing-colours'
  | 'finding-size'
  | 'finalizing'

export interface CompressSettings {
  mode: CompressMode
  formatChoice: 'keep' | StillFormat
  quality: number
  pngMode: PngMode
  pngStrength: PngStrength
  target?: number
  allowSmaller: boolean
  background: string
  webpOk: boolean
}

export interface CompressOutcome {
  blob: Blob
  format: StillFormat
  width: number
  height: number
  met: boolean
  usedOriginal: boolean
  quality: number | null
  limitation?: string
}

interface Trial extends CompressOutcome {
  bytes: number
  fidelity: number
}

function fidelityFor(kind: 'original' | 'lossless' | 'palette' | 'lossy', colors = 0, quality = 0) {
  if (kind === 'original') return 1000
  if (kind === 'lossless') return 900
  if (kind === 'palette') return colors
  return quality
}

async function inspectBlob(blob: Blob, format: StillFormat) {
  const header = await verifyRasterBlob(blob, format)
  if (header.width == null || header.height == null) throw new ImageError('The exported file was empty.')
  return header
}

function addTrial(mode: CompressMode, target: number | undefined, trial: Trial, pool: Trial[]) {
  trial.met = mode === 'quality' || !target ? true : meetsBudget(trial.bytes, target)
  pool.push(trial)
  return trial
}

export async function compressOne(
  file: File,
  settings: CompressSettings,
  signal?: AbortSignal,
  onStage?: (stage: CompressStage) => void,
): Promise<CompressOutcome> {
  onStage?.('analysing')
  const decoded = await decodeImage(file, signal)
  const rgbaCache = new Map<string, Uint8ClampedArray>()
  let scratch: HTMLCanvasElement | undefined
  let pngOpened = false
  try {
    const format =
      settings.formatChoice === 'keep' ? defaultFormat(decoded.format, settings.webpOk) : settings.formatChoice
    const target = settings.mode === 'target' ? settings.target : undefined
    if (settings.mode === 'target' && !target) throw new RangeError('Enter a positive target size.')
    const losslessPng = format === 'png' && settings.pngMode === 'lossless'
    const resizeAllowed = Boolean(settings.allowSmaller && settings.mode === 'target' && !losslessPng)
    const sameFormat = originalEligible({
      sourceFormat: decoded.format,
      outputFormat: format,
      resized: false,
      quantized: false,
    })
    const sourceBytes = decoded.format === 'png' ? await file.arrayBuffer() : undefined
    const pool: Trial[] = []
    const full = size(decoded.width, decoded.height)

    if (sameFormat) {
      addTrial(
        settings.mode,
        target,
        {
          blob: file,
          format: decoded.format,
          width: decoded.width,
          height: decoded.height,
          met: false,
          usedOriginal: true,
          quality: null,
          bytes: file.size,
          fidelity: fidelityFor('original'),
        },
        pool,
      )
      if (settings.mode === 'target' && target && meetsBudget(file.size, target)) return pool[0]!
    }

    const rgbaAt = (output: Size) => {
      const key = output.w + 'x' + output.h
      const cached = rgbaCache.get(key)
      if (cached) return cached
      if (!scratch) scratch = drawSource(decoded.bitmap, output, 'png', '#ffffff')
      else {
        scratch.width = output.w
        scratch.height = output.h
        const ctx = scratch.getContext('2d')
        if (!ctx) throw new Error('canvas')
        ctx.clearRect(0, 0, output.w, output.h)
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(decoded.bitmap, 0, 0, output.w, output.h)
      }
      const ctx = scratch.getContext('2d')
      if (!ctx) throw new Error('canvas')
      const pixels = ctx.getImageData(0, 0, output.w, output.h).data
      rgbaCache.set(key, pixels)
      return pixels
    }

    const runPng = async (output: Size) => {
      let used = 0
      const fromSource = Boolean(sourceBytes && output.w === full.w && output.h === full.h)
      const seen = new Set<string>()
      const pushPng = async (colors: number, dither: boolean) => {
        const trialKey = colors + ':' + Number(dither)
        if (seen.has(trialKey) || used >= MAX_COLOR_TRIALS) return
        seen.add(trialKey)
        used += 1
        signal?.throwIfAborted()
        onStage?.(colors === 0 ? 'optimizing-png' : 'reducing-colours')
        let result
        try {
          const png = await pngCodec()
          signal?.throwIfAborted()
          if (fromSource && !pngOpened && sourceBytes) {
            await png.pngOpen(sourceBytes, signal)
            pngOpened = true
          }
          if (colors === 0 && fromSource) {
            result = await png.pngLossless(undefined, signal)
          } else {
            const optimizeNow = settings.mode !== 'target'
            result = fromSource
              ? await png.pngFromSource(undefined, colors, dither, signal, optimizeNow)
              : await png.pngFromRgba(rgbaAt(output), output.w, output.h, colors, dither, signal, optimizeNow)
            if (settings.mode === 'target' && target && result.blob.size > target) {
              const optimized = await png.pngOptimize(await result.blob.arrayBuffer(), signal)
              if (optimized.blob.size < result.blob.size) result = optimized
            }
          }
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') throw error
          throw new ImageError('PNG compression failed. Try Lossless, or choose JPG or WebP.')
        }
        const header = await inspectBlob(result.blob, 'png')
        if (header.width !== output.w || header.height !== output.h) {
          throw new ImageError('The PNG encoder returned unexpected dimensions.')
        }
        addTrial(
          settings.mode,
          target,
          {
            blob: result.keptOriginal && fromSource ? file : result.blob,
            format: 'png',
            width: output.w,
            height: output.h,
            met: false,
            usedOriginal: Boolean(result.keptOriginal && fromSource),
            quality: null,
            limitation: result.limitation,
            bytes: result.keptOriginal && fromSource ? file.size : result.blob.size,
            fidelity: result.keptOriginal ? fidelityFor('original') : colors === 0 ? fidelityFor('lossless') : fidelityFor('palette', colors),
          },
          pool,
        )
      }

      await pushPng(0, false)
      if (settings.pngMode !== 'smart') return
      const losslessBest = pickBestCandidate(
        settings.mode,
        pool.filter((item) => item.width === output.w && item.height === output.h && item.fidelity >= 900),
      )
      if (settings.mode === 'target' && target && losslessBest?.met) return
      const dither = settings.mode === 'quality' ? settings.pngStrength !== 'gentle' : true
      if (settings.mode === 'quality') {
        await pushPng(PNG_STRENGTH_COLORS[settings.pngStrength], dither)
        const latest = pool[pool.length - 1]
        if (losslessBest && latest && latest.bytes >= losslessBest.bytes) pool.pop()
      } else {
        await pushPng(256, dither)
        let latest = pool[pool.length - 1]
        if (!(target && latest?.met)) {
          await pushPng(64, dither)
          latest = pool[pool.length - 1]
          if (target && latest?.met) {
            await pushPng(128, dither)
          }
        }
      }
    }

    const runLossy = async (output: Size) => {
      onStage?.(settings.mode === 'target' ? 'finding-size' : 'finalizing')
      const canvas = drawSource(decoded.bitmap, output, format, settings.background)
      try {
        signal?.throwIfAborted()
        let encoded
        if (settings.mode === 'quality' || !target) {
          const q = Math.min(1, Math.max(0.1, settings.quality / 100))
          const blob = await encodeRaster(canvas, format, q)
          signal?.throwIfAborted()
          encoded = { blob, quality: Math.round(q * 100) }
        } else {
          const result = await compressToTarget((q) => encodeRaster(canvas, format, q), target, signal)
          signal?.throwIfAborted()
          encoded = { blob: result.file, quality: result.quality }
        }
        const header = await inspectBlob(encoded.blob, format)
        addTrial(
          settings.mode,
          target,
          {
            blob: encoded.blob,
            format,
            width: header.width || output.w,
            height: header.height || output.h,
            met: false,
            usedOriginal: false,
            quality: encoded.quality,
            bytes: encoded.blob.size,
            fidelity: fidelityFor('lossy', 0, encoded.quality),
          },
          pool,
        )
      } finally {
        canvas.width = 0
      }
    }

    const runSize = async (output: Size) => {
      if (format === 'png') await runPng(output)
      else await runLossy(output)
    }

    await runSize(full)
    signal?.throwIfAborted()

    let best = pickBestCandidate(settings.mode, pool)
    if (resizeAllowed && target && best && !best.met) {
      onStage?.('finding-size')
      let current = full
      let measured = best.bytes
      const seen = new Set([full.w + 'x' + full.h])
      let passing: Size | undefined
      let failing = full
      const floor = minResizeSize(full)
      const floorKey = floor.w + 'x' + floor.h
      const resizeCount = () => seen.size - 1
      const trySize = async (next: Size) => {
        const key = next.w + 'x' + next.h
        if (seen.has(key) || resizeCount() >= MAX_RESIZE_SIZES) return
        seen.add(key)
        await runSize(next)
        const sizedBest = pickBestCandidate(
          settings.mode,
          pool.filter((item) => item.width === next.w && item.height === next.h),
        )
        measured = sizedBest?.bytes || measured
        current = next
        if (sizedBest?.met) passing = next
        else failing = next
        return sizedBest
      }
      for (let i = 0; i < MAX_RESIZE_SIZES; i++) {
        signal?.throwIfAborted()
        const remaining = MAX_RESIZE_SIZES - resizeCount()
        if (remaining <= 0) break
        const next =
          remaining === 1 && !seen.has(floorKey) ? floor : nextResizeSize(full, current, measured, target)
        if (!next) break
        const sizedBest = await trySize(next)
        if (sizedBest?.met) break
      }
      if (!seen.has(floorKey) && resizeCount() < MAX_RESIZE_SIZES) await trySize(floor)
      if (passing) {
        let lo = Math.max(passing.w, passing.h)
        let hi = Math.max(failing.w, failing.h)
        while (hi - lo > 8 && resizeCount() < MAX_RESIZE_SIZES) {
          const midLongest = Math.floor((lo + hi) / 2)
          const mid = sizeAtLongest(full, midLongest)
          const key = mid.w + 'x' + mid.h
          if (seen.has(key) || (mid.w === passing.w && mid.h === passing.h)) break
          const midBest = await trySize(mid)
          if (!midBest) break
          if (midBest.met) {
            passing = mid
            lo = Math.max(mid.w, mid.h)
          } else {
            failing = mid
            hi = Math.max(mid.w, mid.h)
          }
        }
      }
    }

    signal?.throwIfAborted()
    onStage?.('finalizing')
    const ranked = sameFormat ? pool : pool.filter((item) => !item.usedOriginal)
    best = pickBestCandidate(settings.mode, ranked)
    if (!best) throw new ImageError('Could not compress this image.')
    if (best.usedOriginal) return best
    if (best.format === 'png' && settings.mode === 'target' && best.fidelity < 900) {
      try {
        const png = await pngCodec()
        const optimized = await png.pngOptimize(await best.blob.arrayBuffer(), signal)
        if (optimized.blob.size < best.blob.size) {
          const header = await inspectBlob(optimized.blob, 'png')
          if (header.width === best.width && header.height === best.height) {
            best = {
              ...best,
              blob: optimized.blob,
              bytes: optimized.blob.size,
              met: !target || meetsBudget(optimized.blob.size, target),
            }
          }
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') throw error
      }
    }
    await verifyRasterBlob(best.blob, best.format)
    signal?.throwIfAborted()
    return best
  } finally {
    rgbaCache.clear()
    if (scratch) scratch.width = 0
    if (pngOpened) {
      try {
        const png = await pngCodec()
        await png.pngClose()
      } catch {
        /* cache release is best-effort */
      }
    }
    decoded.bitmap.close()
  }
}
