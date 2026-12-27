import type { BlurReply, BlurRequest } from './blur.worker'

interface Pending {
  width: number
  height: number
  resolve: (image: ImageData) => void
  reject: (error: Error) => void
}

/** Owns one blur worker, started on first use and stopped by `dispose` or a worker failure. */
export function createBlurClient() {
  let worker: Worker | undefined
  let serial = 0
  const pending = new Map<number, Pending>()

  function stop(error: Error) {
    worker?.terminate()
    worker = undefined
    const jobs = [...pending.values()]
    pending.clear()
    for (const job of jobs) job.reject(error)
  }

  function ensureWorker() {
    if (worker) return worker
    const active = new Worker(new URL('./blur.worker.ts', import.meta.url), { type: 'module' })
    active.onmessage = (event: MessageEvent<BlurReply>) => {
      const job = pending.get(event.data.id)
      if (!job) return
      if (!event.data.rgba) return stop(new Error('Blur failed'))
      pending.delete(event.data.id)
      try {
        job.resolve(new ImageData(event.data.rgba, job.width, job.height))
      } catch {
        job.reject(new Error('Blur failed'))
      }
    }
    active.onerror = () => stop(new Error('Blur failed'))
    active.onmessageerror = () => stop(new Error('Blur failed'))
    worker = active
    return active
  }

  return {
    /** Takes ownership of `rgba` (and optional `mask`): their buffers are moved to the worker and empty afterwards. */
    async blur(
      rgba: Uint8ClampedArray<ArrayBuffer>,
      width: number,
      height: number,
      sigma: number,
      mask?: Uint8ClampedArray<ArrayBuffer>,
    ) {
      const active = ensureWorker()
      const id = ++serial
      return new Promise<ImageData>((resolve, reject) => {
        pending.set(id, { width, height, resolve, reject })
        try {
          const transfer: Transferable[] = mask ? [rgba.buffer, mask.buffer] : [rgba.buffer]
          active.postMessage({ id, rgba, mask, width, height, sigma } satisfies BlurRequest, transfer)
        } catch {
          pending.delete(id)
          reject(new Error('Blur failed'))
        }
      })
    },
    dispose() {
      stop(new DOMException('Cancelled', 'AbortError'))
    },
  }
}
