import {
  displayToImage,
  hitOverlay,
  moveOverlay,
  overlayBoxFromCenter,
  resizeOverlay,
  rotateOverlay,
  type OverlayBox,
  type OverlayHandle,
  type Point,
  type Size,
} from '~/lib/overlay-geometry'

export function useOverlayInteraction() {
  function handleSize(event: PointerEvent) {
    return event.pointerType === 'touch' ? 22 : 16
  }

  function imagePoint(
    event: PointerEvent,
    image: Size,
    box: { left: number; top: number; width: number; height: number },
  ) {
    return displayToImage(image, box, event.clientX, event.clientY)
  }

  function hit(
    point: Point,
    overlay: OverlayBox,
    event: PointerEvent,
    displayWidth: number,
    imageWidth: number,
  ) {
    return hitOverlay(point, overlay, handleSize(event), imageWidth / Math.max(1, displayWidth))
  }

  function applyMove(target: Size, start: OverlayBox, origin: Point, point: Point, margin: number, padding: number) {
    return moveOverlay(target, start, point.x - origin.x, point.y - origin.y, margin, padding)
  }

  function applyResize(
    target: Size,
    start: OverlayBox,
    handle: 'nw' | 'ne' | 'sw' | 'se',
    point: Point,
    margin: number,
    padding: number,
  ) {
    return resizeOverlay(target, start, handle, point, margin, padding)
  }

  function applyRotate(start: OverlayBox, point: Point, startPointer: Point, startRotation: number, snap: boolean) {
    return rotateOverlay(start, point, startPointer, startRotation, snap)
  }

  function withRotation(target: Size, box: OverlayBox, rotation: number, margin: number, padding: number) {
    return overlayBoxFromCenter(target, { w: box.drawW, h: box.drawH }, { x: box.cx, y: box.cy }, rotation, margin, padding)
  }

  function cursorFor(handle: OverlayHandle | null) {
    if (handle === 'nw' || handle === 'se') return 'nwse-resize'
    if (handle === 'ne' || handle === 'sw') return 'nesw-resize'
    if (handle === 'rotate') return 'grab'
    if (handle === 'move') return 'move'
    return 'default'
  }

  return { imagePoint, hit, applyMove, applyResize, applyRotate, withRotation, cursorFor }
}
