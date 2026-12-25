import { enqueueFiles, releaseQueue, type QueueItem } from '~/lib/queue'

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

  async function replace(files: File[], signal?: AbortSignal) {
    clear()
    return add(files, signal)
  }

  function remove(id: string) {
    const current = items.value.find((item) => item.id === id)
    if (current) releaseQueue([current])
    items.value = items.value.filter((item) => item.id !== id)
  }

  onBeforeUnmount(clear)

  return { items, add, replace, remove, clear }
}
