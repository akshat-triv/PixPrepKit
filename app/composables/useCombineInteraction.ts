import {
  displayToOutput,
  hitDivider,
  hitRegion,
  type CombineComposition,
  type CombineDivider,
  type CombineInteractionMode,
  type CompositionRegion,
} from '~/lib/combineGeometry'

export interface CombinePointerSession {
  pointerId: number
  kind: 'swap' | 'pan' | 'divider'
  imageId: string
  targetId: string
  divider: CombineDivider | null
  startX: number
  startY: number
  originOffsetX: number
  originOffsetY: number
  moved: boolean
}

export function useCombineInteraction(options: {
  composition: () => CombineComposition | undefined
  mode: () => CombineInteractionMode
  canvas: () => HTMLCanvasElement | undefined
}) {
  const session = ref<CombinePointerSession>()
  const hoverId = ref('')
  const dropId = ref('')
  const hoverDivider = ref('')

  function point(event: PointerEvent) {
    const canvas = options.canvas()
    const composition = options.composition()
    if (!canvas || !composition) return null
    const box = canvas.getBoundingClientRect()
    return displayToOutput(composition, box, event.clientX, event.clientY)
  }

  function slop(event: PointerEvent) {
    const canvas = options.canvas()
    const composition = options.composition()
    if (!canvas || !composition) return 8
    const box = canvas.getBoundingClientRect()
    const scale = composition.w / Math.max(1, box.width)
    return (event.pointerType === 'touch' ? 22 : 12) * scale
  }

  function onHover(event: PointerEvent) {
    if (session.value) return
    const composition = options.composition()
    const next = point(event)
    if (!composition || !next) return
    const divider = hitDivider(composition, next.x, next.y, slop(event))
    hoverDivider.value = divider?.id || ''
    hoverId.value = divider ? '' : hitRegion(composition, next.x, next.y)?.imageId || ''
  }

  function start(event: PointerEvent, selected: CompositionRegion | undefined) {
    const composition = options.composition()
    const next = point(event)
    if (!composition || !next) return null
    const divider = hitDivider(composition, next.x, next.y, slop(event))
    const region = hitRegion(composition, next.x, next.y)
    if (divider) {
      session.value = {
        pointerId: event.pointerId,
        kind: 'divider',
        imageId: '',
        targetId: '',
        divider,
        startX: next.x,
        startY: next.y,
        originOffsetX: 0,
        originOffsetY: 0,
        moved: false,
      }
      return session.value
    }
    if (!region) return null
    const pan = options.mode() === 'adjust' || selected?.imageId === region.imageId && options.mode() === 'adjust'
    session.value = {
      pointerId: event.pointerId,
      kind: pan ? 'pan' : 'swap',
      imageId: region.imageId,
      targetId: region.imageId,
      divider: null,
      startX: next.x,
      startY: next.y,
      originOffsetX: region.offsetX,
      originOffsetY: region.offsetY,
      moved: false,
    }
    return session.value
  }

  function move(event: PointerEvent) {
    const current = session.value
    const composition = options.composition()
    const next = point(event)
    if (!current || current.pointerId !== event.pointerId || !composition || !next) {
      onHover(event)
      return null
    }
    const dist = Math.hypot(next.x - current.startX, next.y - current.startY)
    if (dist > 3) current.moved = true
    if (current.kind === 'swap') {
      dropId.value = hitRegion(composition, next.x, next.y)?.imageId || ''
    }
    return { session: current, point: next }
  }

  function end(event: PointerEvent) {
    const current = session.value
    if (!current || current.pointerId !== event.pointerId) return null
    session.value = undefined
    const target = dropId.value
    dropId.value = ''
    return { session: current, targetId: target }
  }

  function cancel() {
    session.value = undefined
    dropId.value = ''
  }

  return { session, hoverId, dropId, hoverDivider, point, slop, start, move, end, cancel, onHover }
}
