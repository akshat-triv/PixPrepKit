import { expect, test } from 'vitest'
import { overlayRect } from '../../app/lib/image-math'
import { alphaMask } from '../../app/lib/background-mask'
import {
  anchorFromBox,
  displayToImage,
  fitDrawSize,
  hitOverlay,
  matchingPreset,
  moveOverlay,
  normalizeRotation,
  overlayBoxFromAnchor,
  resizeOverlay,
  rotateOverlay,
  rotatedAabb,
  watermarkTiles,
} from '../../app/lib/overlay-geometry'
import { layoutOverlay } from '../../app/lib/overlay-render'
import { overlayDownloadNames, overlayIssue, POSITION_PRESETS, WATERMARK_COPY, WATERMARK_DEFAULTS } from '../../app/lib/watermark'
import { useOverlayHistory } from '../../app/composables/useOverlayHistory'

test('watermark anchors stay inside the margin', () => {
  expect(overlayRect({ w: 400, h: 200 }, { w: 80, h: 40 }, 0.25, { x: 1, y: 1 }, 0.05)).toMatchObject({
    x: 290,
    y: 140,
  })
  expect(overlayRect({ w: 400, h: 200 }, { w: 80, h: 40 }, 0.25, { x: 0, y: 0 }, 0.05).x).toBe(10)
})

test('paper cleanup keeps dark ink and original alpha limits', () => {
  const data = new Uint8ClampedArray([
    255, 255, 255, 255, 20, 20, 20, 255, 255, 255, 255, 40,
  ])
  const alpha = alphaMask(data, 3, 1, [255, 255, 255], 0.18, 0.08, 'global')
  expect(alpha[0]).toBe(0)
  expect(alpha[1]).toBe(255)
  expect(alpha[2]).toBeLessThanOrEqual(40)
})

test('rotated overlay bounds stay inside the configured margin', () => {
  const box = overlayBoxFromAnchor({ w: 400, h: 200 }, { w: 80, h: 40 }, { x: 1, y: 1 }, 0, 0.05)
  expect(box.x).toBeGreaterThanOrEqual(10)
  expect(box.y).toBeGreaterThanOrEqual(10)
  expect(box.x + box.w).toBeLessThanOrEqual(390)
  expect(box.y + box.h).toBeLessThanOrEqual(190)
  const rotated = overlayBoxFromAnchor({ w: 300, h: 600 }, { w: 90, h: 30 }, { x: 0, y: 0 }, -30, 0.05)
  expect(rotated.x).toBeGreaterThanOrEqual(15)
  expect(rotated.y).toBeGreaterThanOrEqual(15)
})

test('oversized overlays shrink to the available area without changing aspect', () => {
  const fitted = fitDrawSize({ w: 240, h: 240 }, { w: 400, h: 100 }, 220, 0, 0.05)
  expect(fitted.w / fitted.h).toBeCloseTo(4, 5)
  expect(fitted.w).toBeLessThanOrEqual(216)
  const aabb = rotatedAabb(fitted.w, fitted.h, -30)
  expect(aabb.w).toBeLessThanOrEqual(216.1)
  expect(aabb.h).toBeLessThanOrEqual(216.1)
})

test('preset matching reports custom placement after a manual move', () => {
  expect(matchingPreset({ x: 1, y: 1 })).toBe('br')
  expect(matchingPreset({ x: 0.72, y: 0.41 })).toBe('custom')
})

test('repeated tiles stay capped and cover the image', () => {
  const tiles = watermarkTiles({ w: 800, h: 400 }, { w: 80, h: 24 }, -30, 22, 28, true)
  expect(tiles.length).toBeGreaterThan(4)
  expect(tiles.length).toBeLessThanOrEqual(240)
  expect(tiles.some((tile) => tile.cx < 40 && tile.cy < 40)).toBe(true)
  expect(tiles.some((tile) => tile.cx > 760 && tile.cy > 360)).toBe(true)
  const dense = watermarkTiles({ w: 8000, h: 4000 }, { w: 2, h: 2 }, 0, 0, 0, true)
  expect(dense.length).toBeLessThanOrEqual(240)
  expect(dense.at(-1)).toMatchObject({ cx: 8000, cy: 4000 })
  expect(dense.some((tile) => tile.cx === 0 && tile.cy === 4000)).toBe(true)
  expect(dense.some((tile) => tile.cx === 8000 && tile.cy === 0)).toBe(true)
})

test('all presets preserve the margin for rotated multiline text with effects', () => {
  const target = { w: 300, h: 600 }
  const prepared = { kind: 'text' as const, content: { w: 450, h: 1200 }, padding: 180 }
  for (const preset of POSITION_PRESETS) {
    for (const rotation of [0, 37, 90, -136, 180]) {
      const box = layoutOverlay(target, prepared, {
        ...WATERMARK_DEFAULTS, scale: 90, rotation, anchorX: preset.x, anchorY: preset.y,
      })
      expect(box.x).toBeGreaterThanOrEqual(15 - 1e-6)
      expect(box.y).toBeGreaterThanOrEqual(15 - 1e-6)
      expect(box.x + box.w).toBeLessThanOrEqual(285 + 1e-6)
      expect(box.y + box.h).toBeLessThanOrEqual(585 + 1e-6)
      expect(box.drawW / box.drawH).toBeCloseTo(450 / 1200)
    }
  }
})

test('full image coordinates survive display scaling, a nudge, resize and rotation', () => {
  const target = { w: 4000, h: 2000 }
  const center = displayToImage(target, { left: 20, top: 50, width: 400, height: 200 }, 220, 150)
  expect(center).toEqual({ x: 2000, y: 1000 })
  const box = overlayBoxFromAnchor(target, { w: 800, h: 400 }, { x: 0.5, y: 0.5 }, 0, 0.05)
  expect(hitOverlay({ x: 2000, y: 520 }, box, 16, 10)).toBe('rotate')
  const moved = moveOverlay(target, box, 1, -10, 0.05)
  const restored = overlayBoxFromAnchor(target, { w: 800, h: 400 }, anchorFromBox(target, moved, 0.05), 0, 0.05)
  expect(restored.cx).toBeCloseTo(2001)
  expect(restored.cy).toBeCloseTo(990)
  const resized = resizeOverlay(target, box, 'se', { x: 2800, y: 1400 }, 0.05)
  expect(resized.drawW / resized.drawH).toBeCloseTo(2)
  expect(resized.x).toBeCloseTo(box.x)
  expect(resized.y).toBeCloseTo(box.y)
  expect(rotateOverlay(box, { x: 2400, y: 1010 }, { x: 2000, y: 520 }, 0, true)).toBe(90)
  expect(Math.abs(normalizeRotation(1e30))).toBeLessThanOrEqual(180)
})

test('text and raster share size semantics and independent batch placements', () => {
  for (const kind of ['text', 'raster'] as const) {
    const prepared = { kind, content: { w: 1500, h: 400 }, padding: 0 }
    const target = { w: 800, h: 400 }
    const first = layoutOverlay(target, prepared, { ...WATERMARK_DEFAULTS, scale: 20 })
    const second = layoutOverlay(target, prepared, { ...WATERMARK_DEFAULTS, scale: 50, anchorX: 0 })
    expect(first.drawW).toBeCloseTo(160)
    expect(first.x + first.w).toBeCloseTo(780)
    expect(second.drawW).toBeCloseTo(400)
    expect(second.x).toBeCloseTo(20)
  }
  expect(overlayDownloadNames([{ name: 'same.jpg' }, { name: 'same.png' }], 'sign', 'webp'))
    .toEqual(['same-signed.webp', 'same-signed-2.webp'])
})

test('overlay history bounds edits, isolates overrides, branches and resets', () => {
  const history = useOverlayHistory<{ row: { scale: number } }>(structuredClone, (a, b) => a.row.scale === b.row.scale)
  const state = (scale: number) => ({ row: { scale } })
  for (let n = 1; n <= 35; n++) history.record(state(n - 1), state(n))
  const last = state(35)
  expect(history.undo(last)).toEqual(state(34))
  last.row.scale = 77
  expect(history.redo(state(34))).toEqual(state(35))
  for (let n = 35; n > 5; n--) expect(history.undo(state(n))).toEqual(state(n - 1))
  expect(history.canUndo.value).toBe(false)
  history.record(state(5), state(10))
  expect(history.canRedo.value).toBe(false)
  history.clear()
  expect(history.canUndo.value).toBe(false)
})

test('download validation rejects empty overlays and allows zero opacity', () => {
  const base = {
    tab: 'watermark' as const,
    markMode: 'text' as const,
    signMode: 'type' as const,
    caption: '© Your name',
    typed: '',
    hasLogo: false,
    hasSignatureImage: false,
    hasStrokes: false,
    validImages: 1,
    overlayLoading: false,
    overlayError: '',
    scale: 32,
    margin: 5,
    rotation: 0,
    opacity: 0,
  }
  expect(overlayIssue(base)).toBe('')
  expect(overlayIssue({ ...base, validImages: 0 })).toBe(WATERMARK_COPY.noImages)
  expect(overlayIssue({ ...base, overlayLoading: true })).toBe(WATERMARK_COPY.loading)
  expect(overlayIssue({ ...base, rotation: 181 })).toBe(WATERMARK_COPY.invalidSettings)
  expect(overlayIssue({ ...base, scale: NaN })).toBe(WATERMARK_COPY.invalidSettings)
  expect(overlayIssue({ ...base, caption: '   ' })).toBe(WATERMARK_COPY.emptyText)
  expect(overlayIssue({ ...base, markMode: 'logo' })).toBe(WATERMARK_COPY.missingLogo)
  expect(overlayIssue({ ...base, tab: 'sign', typed: '' })).toBe(WATERMARK_COPY.emptyTyped)
  expect(overlayIssue({ ...base, tab: 'sign', signMode: 'draw' })).toBe(WATERMARK_COPY.emptyDraw)
  expect(overlayIssue({ ...base, tab: 'sign', signMode: 'upload' })).toBe(WATERMARK_COPY.missingSignature)
  expect(WATERMARK_DEFAULTS.caption).toBe('© Your name')
  expect(WATERMARK_DEFAULTS.pattern).toBe('single')
})
