import { IMAGE_COPY } from '~/lib/image-copy'
import { limits } from '~/lib/image-math'

export function useImageInput(handle: (files: File[]) => void, maxFiles = 12) {
  const picker = ref<HTMLInputElement>()
  const drag = ref(false)
  const warning = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  function warn(message: string) {
    clearTimeout(timer)
    warning.value = message
    timer = setTimeout(() => {
      warning.value = ''
    }, Math.max(5500, message.length * 70))
  }
  function receive(list?: FileList | null) {
    if (!list?.length) return
    const files = Array.from(list)
    if (maxFiles === 1 && files.length > 1) return warn(IMAGE_COPY.single)
    if (files.length > Math.min(limits.batch, maxFiles)) return warn(IMAGE_COPY.batch)
    warning.value = ''
    handle(files)
  }
  function picked() {
    const el = picker.value
    if (el) {
      receive(el.files)
      el.value = ''
    }
  }
  function over(e: DragEvent) {
    if (e.dataTransfer?.types.includes('Files')) {
      e.preventDefault()
      drag.value = !document.querySelector('dialog[open]')
    }
  }
  function leave(e: DragEvent) {
    if (!e.relatedTarget) drag.value = false
  }
  function drop(e: DragEvent) {
    e.preventDefault()
    drag.value = false
    if (!document.querySelector('dialog[open]')) receive(e.dataTransfer?.files)
  }
  function paste(e: ClipboardEvent) {
    if (
      (e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable]') ||
      document.querySelector('dialog[open]')
    )
      return
    if (e.clipboardData?.files.length) {
      e.preventDefault()
      receive(e.clipboardData.files)
    }
  }
  onMounted(() => {
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    window.removeEventListener('dragover', over)
    window.removeEventListener('dragleave', leave)
    window.removeEventListener('drop', drop)
    window.removeEventListener('paste', paste)
  })
  return { picker, picked, drag, warning, warn }
}
