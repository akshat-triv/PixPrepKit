import { IMAGE_COPY } from '~/lib/image-copy'
import { downloadEligibleOutputs, type DownloadableOutput } from '~/lib/batch-download'

export function useBatchDownload() {
  const downloadBusy = ref(false)
  const downloadError = ref('')
  let zipAbort: AbortController | undefined

  function cancelArchive() {
    zipAbort?.abort()
    zipAbort = undefined
    downloadBusy.value = false
  }

  async function downloadOutputs(outputs: DownloadableOutput[], archiveName: string) {
    if (downloadBusy.value) return
    cancelArchive()
    zipAbort = new AbortController()
    const signal = zipAbort.signal
    downloadBusy.value = true
    downloadError.value = ''
    try {
      const result = await downloadEligibleOutputs(outputs, archiveName, signal)
      signal.throwIfAborted()
      return result
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return
      downloadError.value = IMAGE_COPY.export
      throw error
    } finally {
      if (zipAbort?.signal === signal) {
        downloadBusy.value = false
        zipAbort = undefined
      }
    }
  }

  onBeforeUnmount(cancelArchive)

  return { downloadBusy, downloadError, cancelArchive, downloadOutputs }
}
