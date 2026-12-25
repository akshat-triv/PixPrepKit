/** Generation-counted job lifecycle. Errors stay application-level. */
export type JobState = 'idle' | 'selected' | 'processing' | 'results' | 'error'

export interface TrackedBitmap {
  close: () => void
}

export function createJob() {
  let generation = 0
  let controller: AbortController | undefined
  const urls = new Set<string>()
  const bitmaps = new Set<TrackedBitmap>()
  const workers = new Set<Worker>()

  function dispose() {
    controller?.abort()
    controller = undefined
    for (const url of urls) URL.revokeObjectURL(url)
    urls.clear()
    for (const bitmap of bitmaps) bitmap.close()
    bitmaps.clear()
    for (const worker of workers) worker.terminate()
    workers.clear()
  }

  function bump() {
    generation++
    dispose()
    controller = new AbortController()
    return generation
  }

  return {
    get generation() {
      return generation
    },
    get signal() {
      return controller?.signal
    },
    current(id: number) {
      return id === generation
    },
    start() {
      return bump()
    },
    cancel() {
      return bump()
    },
    trackUrl(url: string) {
      urls.add(url)
      return url
    },
    forgetUrl(url: string) {
      if (urls.delete(url)) URL.revokeObjectURL(url)
    },
    trackBitmap<T extends TrackedBitmap>(bitmap: T) {
      bitmaps.add(bitmap)
      return bitmap
    },
    releaseBitmap(bitmap: TrackedBitmap) {
      if (bitmaps.delete(bitmap)) bitmap.close()
    },
    trackWorker(worker: Worker) {
      workers.add(worker)
      return worker
    },
    dispose,
  }
}

export type Job = ReturnType<typeof createJob>
