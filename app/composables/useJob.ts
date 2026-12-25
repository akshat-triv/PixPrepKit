import { createJob, type JobState } from '~/lib/job'
import { publicMessage } from '~/lib/image-io'

export function useJob() {
  const job = createJob()
  const state = ref<JobState>('idle')
  const message = ref('')
  const generation = ref(0)

  function sync() {
    generation.value = job.generation
  }

  function clear() {
    job.cancel()
    sync()
    state.value = 'idle'
    message.value = ''
  }

  function selected() {
    state.value = 'selected'
    message.value = ''
  }

  function fail(error: unknown) {
    state.value = 'error'
    message.value = publicMessage(error)
  }

  async function run<T>(work: (ctx: { id: number; signal: AbortSignal }) => Promise<T>) {
    const id = job.start()
    sync()
    state.value = 'processing'
    message.value = ''
    const signal = job.signal
    if (!signal) return
    const analytics = import.meta.client ? useNuxtApp().$analytics : undefined
    analytics?.started()
    try {
      const result = await work({ id, signal })
      if (!job.current(id)) return
      state.value = 'results'
      analytics?.completed('success')
      return result
    } catch (error) {
      if (!job.current(id)) return
      if (error instanceof DOMException && error.name === 'AbortError') {
        state.value = 'selected'
        analytics?.completed('cancelled')
        return
      }
      analytics?.completed('failure')
      fail(error)
    }
  }

  function stillCurrent(id: number) {
    return job.current(id)
  }

  onBeforeUnmount(() => {
    job.dispose()
  })

  return {
    job,
    state,
    message,
    generation,
    clear,
    selected,
    fail,
    run,
    stillCurrent,
  }
}
