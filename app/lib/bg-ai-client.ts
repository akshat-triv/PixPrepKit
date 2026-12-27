import { upsampleMaskBilinear } from './background-mask'
import { AI_COPY, type AiFailure } from './bg-ai-copy'
import { ImageError } from './image-io'

export type AiStage = 'loading' | 'inferring' | 'preparing'

export interface AiProgress {
  loaded: number
  total: number
}

export interface AiRunOptions {
  signal?: AbortSignal
  onStage?: (stage: AiStage) => void
  onProgress?: (progress: AiProgress) => void
}

let worker: Worker | undefined
let modelLoaded = false
let requestSerial = 0

/** The smallest module that uses a SIMD instruction. The bundled runtime needs SIMD. */
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
])

/** The visitor sees the message for the failure; the technical detail stays in development consoles. */
function aiError(code: AiFailure, detail = '') {
  if (import.meta.dev) console.warn('Background removal failed (' + code + ')', detail)
  return new ImageError(AI_COPY[code])
}

export function isWasmSupported(): boolean {
  try {
    return typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && WebAssembly.validate(SIMD_PROBE)
  } catch {
    return false
  }
}

export function isAiModelLoaded(): boolean {
  return modelLoaded
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./bg-ai.worker.ts', import.meta.url), { type: 'module' })
  }
  return worker
}

export function disposeAiWorker() {
  if (worker) {
    try {
      worker.postMessage({ type: 'dispose' })
    } catch {
      /* ignore */
    }
    worker.terminate()
    worker = undefined
    modelLoaded = false
  }
}

export async function runAiBackgroundRemoval(
  source: ImageData,
  options: AiRunOptions = {},
): Promise<Uint8ClampedArray> {
  if (!isWasmSupported()) {
    throw aiError('unsupported')
  }
  if (options.signal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError')
  }

  const id = ++requestSerial
  const active = getWorker()
  const rgbaCopy = new Uint8ClampedArray(source.data)

  const prob = await new Promise<{ probMask: Float32Array; width: number; height: number }>((resolve, reject) => {
    const cleanup = () => {
      active.removeEventListener('message', onMessage)
      active.removeEventListener('error', onError)
      options.signal?.removeEventListener('abort', onAbort)
    }

    const onAbort = () => {
      cleanup()
      // Terminate worker to cancel in-flight WASM inference cleanly
      worker?.terminate()
      worker = undefined
      modelLoaded = false
      reject(new DOMException('Cancelled', 'AbortError'))
    }

    const onError = (event: ErrorEvent) => {
      cleanup()
      worker?.terminate()
      worker = undefined
      modelLoaded = false
      reject(aiError('worker', event.message))
    }

    const onMessage = (
      event: MessageEvent<
        | { type: 'stage'; id: number; stage: AiStage }
        | { type: 'progress'; id: number; loaded: number; total: number }
        | { type: 'result'; id: number; probMask: Float32Array; width: number; height: number }
        | { type: 'error'; id: number; code: AiFailure; detail: string }
      >,
    ) => {
      const msg = event.data
      if (msg.id !== id) return
      if (msg.type === 'stage') {
        if (msg.stage === 'inferring') modelLoaded = true
        options.onStage?.(msg.stage)
      } else if (msg.type === 'progress') {
        options.onProgress?.({ loaded: msg.loaded, total: msg.total })
      } else if (msg.type === 'result') {
        modelLoaded = true
        cleanup()
        resolve({ probMask: msg.probMask, width: msg.width, height: msg.height })
      } else if (msg.type === 'error') {
        cleanup()
        reject(aiError(msg.code, msg.detail))
      }
    }

    active.addEventListener('message', onMessage)
    active.addEventListener('error', onError, { once: true })
    options.signal?.addEventListener('abort', onAbort, { once: true })

    active.postMessage(
      {
        type: 'run',
        id,
        rgba: rgbaCopy,
        width: source.width,
        height: source.height,
      },
      [rgbaCopy.buffer],
    )
  })

  if (options.signal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError')
  }

  return upsampleMaskBilinear(prob.probMask, prob.width, prob.height, source.width, source.height, source.data)
}
