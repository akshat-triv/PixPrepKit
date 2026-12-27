import { enqueueFiles, releaseQueue, requireUsable, type QueueItem } from '~/lib/queue'

export function useImageQueue(maxFiles: number) {
  const items = shallowRef<QueueItem[]>([])

  function clear() {
    releaseQueue(items.value)
    items.value = []
  }

  async function add(files: File[], signal?: AbortSignal) {
    const next = await enqueueFiles(files, {
      maxFiles,
      existing: items.value.length,
      signal,
    })
    items.value = [...items.value, ...next]
    return next
  }

  /**
   * Checks the new files before the current ones are dropped. If none of them can be used, the
   * current images stay. With showInvalid, an empty list still receives the rejected files.
   */
  async function replace(files: File[], signal?: AbortSignal, showInvalid = false) {
    const next = await enqueueFiles(files, { maxFiles, signal })
    if (items.value.length || !showInvalid) requireUsable(next)
    clear()
    items.value = next
    return next
  }

  function remove(id: string) {
    const current = items.value.find((item) => item.id === id)
    if (current) releaseQueue([current])
    items.value = items.value.filter((item) => item.id !== id)
  }

  onBeforeUnmount(clear)

  return { items, add, replace, remove, clear }
}
