import { classifyAiFailure, type AiPhase } from './bg-ai-copy'
import { postprocessU2Net, preprocessU2Net, U2NET_SIZE } from './background-mask'

const MODEL_URL = '/assets/models/u2netp-v1.onnx'
const WASM_PATH = '/assets/ort/'

type OrtModule = typeof import('onnxruntime-web/wasm')
type OrtSession = import('onnxruntime-web/wasm').InferenceSession
type OrtTensor = import('onnxruntime-web/wasm').Tensor

interface RunRequest {
  type: 'run'
  id: number
  rgba: Uint8ClampedArray
  width: number
  height: number
}

interface DisposeRequest {
  type: 'dispose'
}

type WorkerRequest = RunRequest | DisposeRequest

let ortMod: OrtModule | undefined
let session: OrtSession | undefined
let phase: AiPhase = 'run'

async function fetchModelWithProgress(id: number): Promise<Uint8Array> {
  const response = await fetch(MODEL_URL, { cache: 'force-cache' })
  if (!response.ok) throw new Error(`Could not download the AI model (HTTP ${response.status}).`)
  const contentLength = Number(response.headers.get('content-length') || 0)
  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer())
    self.postMessage({ type: 'progress', id, loaded: buf.byteLength, total: contentLength || buf.byteLength })
    return buf
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      loaded += value.byteLength
      self.postMessage({ type: 'progress', id, loaded, total: contentLength })
    }
  }
  const combined = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return combined
}

async function ensureSession(id: number): Promise<{ ort: OrtModule; session: OrtSession }> {
  if (ortMod && session) return { ort: ortMod, session }
  phase = 'download'
  self.postMessage({ type: 'stage', id, stage: 'loading' })
  const ort = await import('onnxruntime-web/wasm')
  ort.env.wasm.wasmPaths = WASM_PATH
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false

  const modelBytes = await fetchModelWithProgress(id)
  phase = 'start'
  const created = await ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  })
  ortMod = ort
  session = created
  return { ort, session: created }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const data = event.data
  if (data.type === 'dispose') {
    try {
      await session?.release()
    } catch {
      /* ignore release errors */
    }
    session = undefined
    return
  }

  const { id, rgba, width, height } = data
  let inputTensor: OrtTensor | undefined
  let outputs: Record<string, OrtTensor> | undefined

  try {
    const { ort, session: active } = await ensureSession(id)
    phase = 'run'
    self.postMessage({ type: 'stage', id, stage: 'inferring' })

    const inputData = preprocessU2Net(rgba, width, height)
    inputTensor = new ort.Tensor('float32', inputData, [1, 3, U2NET_SIZE, U2NET_SIZE])

    const inputName = active.inputNames[0] || 'input.1'
    const runOutputs = await active.run({ [inputName]: inputTensor })
    outputs = runOutputs

    const outputName = active.outputNames[0] || Object.keys(runOutputs)[0]!
    const outTensor = runOutputs[outputName]
    if (!outTensor) throw new Error('The AI model returned an empty result.')

    const raw = outTensor.data as Float32Array
    const probMask = postprocessU2Net(raw, U2NET_SIZE * U2NET_SIZE)

    self.postMessage({ type: 'stage', id, stage: 'preparing' })
    self.postMessage({ type: 'result', id, probMask, width: U2NET_SIZE, height: U2NET_SIZE }, [probMask.buffer])
  } catch (error) {
    const detail = error instanceof Error ? error.name + ': ' + error.message : String(error)
    self.postMessage({ type: 'error', id, code: classifyAiFailure(phase, error), detail })
  } finally {
    try {
      inputTensor?.dispose()
    } catch {
      /* ignore */
    }
    if (outputs) {
      for (const tensor of Object.values(outputs)) {
        try {
          tensor.dispose()
        } catch {
          /* ignore */
        }
      }
    }
  }
}
