/** Serial image queue. Full-size decode happens one file at a time. */
import { rejectionMessage } from './image-copy'
import { limits } from './image-math'
import {
  createPreviewUrl,
  decodeImage,
  imageError,
  ImageError,
  publicMessage,
  revokePreviewUrl,
  validateInput,
  type DecodedImage,
} from './image-io'

export interface QueueItem {
  id: string
  file: File
  thumbUrl: string
  width?: number
  height?: number
  error?: string
}

const THUMB = 160
let serial = 0
let decodeChain = Promise.resolve()

function nextId() {
  serial += 1
  return 'q' + serial
}

export function serializeDecode<T>(work: () => Promise<T>) {
  const run = decodeChain.then(work, work)
  decodeChain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

function pngBlobFromCanvas(canvas: HTMLCanvasElement) {
  const data = canvas.toDataURL('image/png')
  const comma = data.indexOf(',')
  const binary = atob(comma >= 0 ? data.slice(comma + 1) : '')
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  canvas.width = 0
  return new Blob([bytes], { type: 'image/png' })
}

async function encodeThumb(bitmap: ImageBitmap, w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('preview')
  ctx.drawImage(bitmap, 0, 0, w, h)
  return pngBlobFromCanvas(canvas)
}

async function makeThumb(file: File, signal?: AbortSignal) {
  return serializeDecode(async () => {
    const decoded = await decodeImage(file, signal)
    try {
      const scale = Math.min(1, THUMB / Math.max(decoded.width, decoded.height))
      const w = Math.max(1, Math.round(decoded.width * scale))
      const h = Math.max(1, Math.round(decoded.height * scale))
      const blob = await encodeThumb(decoded.bitmap, w, h)
      return {
        thumbUrl: createPreviewUrl(blob),
        width: decoded.width,
        height: decoded.height,
      }
    } finally {
      decoded.bitmap.close()
    }
  })
}

export async function enqueueFiles(
  files: File[],
  options: { maxFiles: number; existing?: number; signal?: AbortSignal },
) {
  const existing = options.existing ?? 0
  if (files.length + existing > options.maxFiles) {
    throw imageError(options.maxFiles === 1 ? 'single' : 'batch')
  }
  const items: QueueItem[] = []
  const total = files.reduce((sum, file) => (file.size <= limits.bytes ? sum + file.size : sum), 0)
  if (total > limits.batchBytes) throw imageError('batchSize')
  try {
    for (const file of files) {
      options.signal?.throwIfAborted()
      try {
        await validateInput(file)
        const preview = await makeThumb(file, options.signal)
        items.push({ id: nextId(), file, ...preview })
      } catch (error) {
        items.push({
          id: nextId(),
          file,
          thumbUrl: '',
          error: publicMessage(error),
        })
      }
    }
    options.signal?.throwIfAborted()
  } catch (error) {
    releaseQueue(items)
    throw error
  }
  return items
}

/** Throws when nothing in the selection is usable, so the caller can keep what is already open. */
export function requireUsable(items: QueueItem[]) {
  if (items.length && items.every((item) => item.error)) throw new ImageError(rejectionMessage(items))
}

export function releaseQueue(items: QueueItem[]) {
  for (const item of items) revokePreviewUrl(item.thumbUrl)
}

export async function withDecoded<T>(
  file: File,
  work: (decoded: DecodedImage) => Promise<T>,
  signal?: AbortSignal,
) {
  return serializeDecode(async () => {
    const decoded = await decodeImage(file, signal)
    try {
      return await work(decoded)
    } finally {
      decoded.bitmap.close()
    }
  })
}
