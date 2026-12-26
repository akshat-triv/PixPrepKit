import { decodePngRgba, encodePngRgba, losslessOptimizePng, optimizePngBytes } from './png-codec'

export type PngWorkerRequest =
  | { id: number; op: 'open'; bytes: ArrayBuffer }
  | { id: number; op: 'close' }
  | { id: number; op: 'lossless'; bytes?: ArrayBuffer }
  | { id: number; op: 'from-png'; bytes?: ArrayBuffer; colors: number; dither: boolean; optimize?: boolean }
  | {
      id: number
      op: 'encode'
      rgba: ArrayBuffer
      width: number
      height: number
      colors: number
      dither: boolean
      optimize?: boolean
    }
  | { id: number; op: 'optimize'; bytes: ArrayBuffer }

let cachedBytes: ArrayBuffer | undefined
let cachedDecoded: ReturnType<typeof decodePngRgba> | undefined

function sourceBytes(requestBytes?: ArrayBuffer) {
  const bytes = requestBytes ?? cachedBytes
  if (!bytes) throw new Error('PNG source is unavailable')
  return bytes
}

function decodedSource(bytes: ArrayBuffer) {
  if (cachedBytes === bytes && cachedDecoded) return cachedDecoded
  const decoded = decodePngRgba(bytes)
  if (cachedBytes === bytes) cachedDecoded = decoded
  return decoded
}

self.onmessage = async (event: MessageEvent<PngWorkerRequest>) => {
  const request = event.data
  try {
    if (request.op === 'open') {
      cachedBytes = request.bytes
      cachedDecoded = undefined
      self.postMessage({ id: request.id, ok: true })
      return
    }
    if (request.op === 'close') {
      cachedBytes = undefined
      cachedDecoded = undefined
      self.postMessage({ id: request.id, ok: true })
      return
    }
    if (request.op === 'lossless') {
      const result = await losslessOptimizePng(sourceBytes(request.bytes))
      const bytes = result.bytes === cachedBytes ? result.bytes.slice(0) : result.bytes
      self.postMessage({ id: request.id, ...result, bytes }, [bytes])
      return
    }
    if (request.op === 'from-png') {
      const bytes = sourceBytes(request.bytes)
      const decoded = decodedSource(bytes)
      if (decoded.depth === 16 && request.colors === 0) {
        const result = await losslessOptimizePng(bytes)
        const kept = result.bytes === cachedBytes ? result.bytes.slice(0) : result.bytes
        self.postMessage({ id: request.id, ...result, bytes: kept }, [kept])
        return
      }
      const encoded = await encodePngRgba(
        decoded.rgba,
        decoded.width,
        decoded.height,
        request.colors,
        request.dither,
        request.optimize !== false,
      )
      self.postMessage({ id: request.id, bytes: encoded, keptOriginal: false }, [encoded])
      return
    }
    if (request.op === 'optimize') {
      const bytes = await optimizePngBytes(request.bytes, 2)
      self.postMessage({ id: request.id, bytes, keptOriginal: false }, [bytes])
      return
    }
    const rgba = new Uint8ClampedArray(request.rgba)
    const bytes = await encodePngRgba(
      rgba,
      request.width,
      request.height,
      request.colors,
      request.dither,
      request.optimize !== false,
    )
    self.postMessage({ id: request.id, bytes, keptOriginal: false }, [bytes])
  } catch (error) {
    self.postMessage({
      id: request.id,
      error: error instanceof Error ? error.message : 'PNG compression failed',
    })
  }
}
