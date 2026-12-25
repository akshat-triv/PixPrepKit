import { alphaMask } from './background-mask'

export interface MaskRequest {
  id: number
  rgba: Uint8ClampedArray
  width: number
  height: number
  rgb: [number, number, number]
  tolerance: number
  softness: number
  scope: 'edges' | 'global' | number
}

self.onmessage = (event: MessageEvent<MaskRequest>) => {
  const { id, rgba, width, height, rgb, tolerance, softness, scope } = event.data
  try {
    const alpha = alphaMask(rgba, width, height, rgb, tolerance, softness, scope)
    self.postMessage({ id, alpha }, [alpha.buffer])
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : 'Mask failed' })
  }
}
