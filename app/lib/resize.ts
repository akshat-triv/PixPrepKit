/** Per-image resize targets. Oriented source pixels only. */
import { fit, scaled, size, type Size } from './image-math'

export type ResizeMode = 'pixels' | 'percent'

export function lockedSize(source: Size, next: Partial<Size>, changed: 'width' | 'height') {
  size(source.w, source.h)
  if (changed === 'width') {
    const w = next.w ?? source.w
    return size(w, Math.max(1, Math.round((w * source.h) / source.w)))
  }
  const h = next.h ?? source.h
  return size(Math.max(1, Math.round((h * source.w) / source.h)), h)
}

export function outputSize(
  source: Size,
  options: {
    mode: ResizeMode
    width: number
    height: number
    percent: number
    lock: boolean
    stretch: boolean
    enlarge: boolean
    single: boolean
  },
) {
  size(source.w, source.h)
  if (options.mode === 'percent') return scaled(source, options.percent)
  if (options.stretch || (!options.lock && options.single)) return size(options.width, options.height)
  if (options.single && options.lock) return lockedSize(source, { w: options.width, h: options.height }, 'width')
  return fit(source, size(options.width, options.height), options.enlarge)
}
