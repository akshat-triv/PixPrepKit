/** Pointer reordering for a shared image list. Parent owns the item order. */

export function useImageListReorder(options: {
  enabled: () => boolean
  rowSelector?: string
  onReorder: (from: number, to: number) => void
}) {
  const root = ref<HTMLElement>()
  const dragId = ref('')
  const dragFrom = ref(-1)
  const insertIndex = ref(-1)
  const dragMoved = ref(false)
  let dragPointer = -1
  const rowSelector = options.rowSelector || '.image-list-row'

  function rows() {
    return [...(root.value?.querySelectorAll<HTMLElement>(rowSelector) || [])]
  }

  function rowFromPoint(y: number) {
    const list = rows()
    for (const [index, row] of list.entries()) {
      const box = row.getBoundingClientRect()
      if (y >= box.top && y <= box.bottom) return index
      if (y < box.top) return index
    }
    return Math.max(0, list.length - 1)
  }

  function cancelDrag() {
    dragId.value = ''
    dragFrom.value = -1
    insertIndex.value = -1
    dragMoved.value = false
    dragPointer = -1
    document.body.classList.remove('image-list-reordering')
  }

  function autoScrollDrag(y: number) {
    const queue = document.getElementById('queue')
    if (queue && queue.scrollHeight > queue.clientHeight + 1) {
      const box = queue.getBoundingClientRect()
      if (y < box.top + 40) queue.scrollTop -= 18
      else if (y > box.bottom - 40) queue.scrollTop += 18
    }
    if (y < 56) window.scrollBy(0, -16)
    else if (y > window.innerHeight - 56) window.scrollBy(0, 16)
  }

  function onHandleDown(event: PointerEvent, id: string, index: number) {
    if (!options.enabled()) return
    if (event.button !== 0 && event.pointerType === 'mouse') return
    const target = event.currentTarget as HTMLElement
    target.setPointerCapture(event.pointerId)
    dragPointer = event.pointerId
    dragId.value = id
    dragFrom.value = index
    insertIndex.value = index
    dragMoved.value = false
    document.body.classList.add('image-list-reordering')
  }

  function onHandleMove(event: PointerEvent) {
    if (dragPointer !== event.pointerId || dragFrom.value < 0) return
    const next = rowFromPoint(event.clientY)
    if (next !== insertIndex.value) dragMoved.value = true
    insertIndex.value = next
    autoScrollDrag(event.clientY)
  }

  function onHandleUp(event: PointerEvent) {
    if (dragPointer !== event.pointerId) return
    const from = dragFrom.value
    const to = insertIndex.value
    const moved = dragMoved.value
    cancelDrag()
    if (moved) options.onReorder(from, to)
  }

  function onHandleCancel() {
    cancelDrag()
  }

  function onHandleKey(event: KeyboardEvent) {
    if (event.key === 'Escape' && dragFrom.value >= 0) {
      event.preventDefault()
      cancelDrag()
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', onHandleKey)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onHandleKey)
    cancelDrag()
  })

  return {
    root,
    dragId,
    dragFrom,
    insertIndex,
    dragMoved,
    cancelDrag,
    onHandleDown,
    onHandleMove,
    onHandleUp,
    onHandleCancel,
  }
}
