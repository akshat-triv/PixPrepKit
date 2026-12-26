import { encodePngFromBytes, encodePngRgba, losslessOptimizePng } from './png-codec'

export type PngWorkerRequest =
  | { id: number; op: 'lossless'; bytes: ArrayBuffer }
  | { id: number; op: 'from-png'; bytes: ArrayBuffer; colors: number; dither: boolean }
  | {
      id: number
      op: 'encode'
      rgba: ArrayBuffer
      width: number
      height: number
      colors: number
      dither: boolean
    }

self.onmessage = async (event: MessageEvent<PngWorkerRequest>) => {
  const request = event.data
  try {
    if (request.op === 'lossless') {
      const result = await losslessOptimizePng(request.bytes)
      self.postMessage({ id: request.id, ...result }, [result.bytes])
      return
    }
    if (request.op === 'from-png') {
      const result = await encodePngFromBytes(request.bytes, request.colors, request.dither)
      self.postMessage({ id: request.id, ...result }, [result.bytes])
      return
    }
    const rgba = new Uint8ClampedArray(request.rgba)
    const bytes = await encodePngRgba(rgba, request.width, request.height, request.colors, request.dither)
    self.postMessage({ id: request.id, bytes, keptOriginal: false }, [bytes])
  } catch (error) {
    self.postMessage({
      id: request.id,
      error: error instanceof Error ? error.message : 'PNG compression failed',
    })
  }
}
