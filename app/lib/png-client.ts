type PngWorkerRequest =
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

export interface PngJobResult {
  blob: Blob
  keptOriginal: boolean
  limitation?: string
}

let worker: Worker | undefined
let serial = 0
const pending = new Map<
  number,
  { resolve: (value: PngJobResult | { ok: true }) => void; reject: (error: Error) => void }
>()

function failAll(message: string) {
  for (const job of pending.values()) job.reject(new Error(message))
  pending.clear()
}

export function stopPngWorker() {
  worker?.terminate()
  worker = undefined
  failAll('PNG compression was cancelled.')
}

function ensureWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./png.worker.ts', import.meta.url), { type: 'module' })
  worker.addEventListener(
    'message',
    (
      event: MessageEvent<{
        id: number
        ok?: boolean
        bytes?: ArrayBuffer
        keptOriginal?: boolean
        limitation?: string
        error?: string
      }>,
    ) => {
      const job = pending.get(event.data.id)
      if (!job) return
      pending.delete(event.data.id)
      if (event.data.error) {
        job.reject(new Error(event.data.error))
        return
      }
      if (event.data.ok) {
        job.resolve({ ok: true })
        return
      }
      if (!event.data.bytes || !event.data.bytes.byteLength) {
        job.reject(new Error('PNG compression returned an empty file'))
        return
      }
      job.resolve({
        blob: new Blob([event.data.bytes], { type: 'image/png' }),
        keptOriginal: Boolean(event.data.keptOriginal),
        limitation: event.data.limitation,
      })
    },
  )
  worker.addEventListener('error', () => {
    failAll('PNG compression failed')
    worker?.terminate()
    worker = undefined
  })
  return worker
}

function run(request: PngWorkerRequest, transfer: Transferable[], signal?: AbortSignal) {
  signal?.throwIfAborted()
  const active = ensureWorker()
  return new Promise<PngJobResult | { ok: true }>((resolve, reject) => {
    const onAbort = () => {
      pending.delete(request.id)
      stopPngWorker()
      reject(new DOMException('Cancelled.', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    pending.set(request.id, {
      resolve: (value) => {
        signal?.removeEventListener('abort', onAbort)
        resolve(value)
      },
      reject: (error) => {
        signal?.removeEventListener('abort', onAbort)
        reject(error)
      },
    })
    active.postMessage(request, transfer)
  })
}

function copyBuffer(bytes: ArrayBuffer) {
  return bytes.slice(0)
}

async function runJob(request: PngWorkerRequest, transfer: Transferable[], signal?: AbortSignal) {
  const result = await run(request, transfer, signal)
  if ('ok' in result) throw new Error('PNG compression failed')
  return result
}

export async function pngOpen(bytes: ArrayBuffer, signal?: AbortSignal) {
  const copy = copyBuffer(bytes)
  const id = ++serial
  await run({ id, op: 'open', bytes: copy }, [copy], signal)
}

export async function pngClose(signal?: AbortSignal) {
  if (!worker) return
  const id = ++serial
  try {
    await run({ id, op: 'close' }, [], signal)
  } catch {
    /* worker may already be gone */
  }
}

export function pngLossless(bytes: ArrayBuffer | undefined, signal?: AbortSignal) {
  const id = ++serial
  if (!bytes) return runJob({ id, op: 'lossless' }, [], signal)
  const copy = copyBuffer(bytes)
  return runJob({ id, op: 'lossless', bytes: copy }, [copy], signal)
}

export function pngFromSource(
  bytes: ArrayBuffer | undefined,
  colors: number,
  dither: boolean,
  signal?: AbortSignal,
  optimize = true,
) {
  const id = ++serial
  if (!bytes) return runJob({ id, op: 'from-png', colors, dither, optimize }, [], signal)
  const copy = copyBuffer(bytes)
  return runJob({ id, op: 'from-png', bytes: copy, colors, dither, optimize }, [copy], signal)
}

export function pngFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  colors: number,
  dither: boolean,
  signal?: AbortSignal,
  optimize = true,
) {
  const copy = rgba.buffer.slice(rgba.byteOffset, rgba.byteOffset + rgba.byteLength) as ArrayBuffer
  const id = ++serial
  return runJob({ id, op: 'encode', rgba: copy, width, height, colors, dither, optimize }, [copy], signal)
}

export function pngOptimize(bytes: ArrayBuffer, signal?: AbortSignal) {
  const copy = copyBuffer(bytes)
  const id = ++serial
  return runJob({ id, op: 'optimize', bytes: copy }, [copy], signal)
}
