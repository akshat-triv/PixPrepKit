import { blurRgba } from './background-blur'

export interface BlurRequest {
  id: number
  rgba: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
  sigma: number
}

export interface BlurReply {
  id: number
  rgba?: Uint8ClampedArray<ArrayBuffer>
}

self.onmessage = (event: MessageEvent<BlurRequest>) => {
  const { id, rgba, width, height, sigma } = event.data
  try {
    blurRgba(rgba, width, height, sigma)
    self.postMessage({ id, rgba } satisfies BlurReply, { transfer: [rgba.buffer] })
  } catch {
    self.postMessage({ id } satisfies BlurReply)
  }
}
