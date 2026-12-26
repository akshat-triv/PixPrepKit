import { expect, test } from 'vitest'
import { combine } from '../../app/lib/image-math'
import {
  alignmentVisible,
  buildComposition,
  collageSuggestions,
  defaultAutofit,
  moveDividerWeights,
  parseSpacing,
  placeImage,
  suggestedColumns,
  tryBuildComposition,
  type CombineLayoutInput,
  type CombineSource,
} from '../../app/lib/combineGeometry'

const landscape: CombineSource = { id: 'a', width: 800, height: 400 }
const portrait: CombineSource = { id: 'b', width: 300, height: 600 }
const square: CombineSource = { id: 'c', width: 200, height: 200 }

function input(partial: Partial<CombineLayoutInput> & Pick<CombineLayoutInput, 'images' | 'layout'>): CombineLayoutInput {
  return {
    sizing: 'original',
    gap: 0,
    padding: 0,
    align: 0.5,
    autofit: null,
    columns: null,
    cellRatio: 'square',
    customRatioW: 1,
    customRatioH: 1,
    incompleteRow: 'center',
    aspect: 'auto',
    customCanvasW: null,
    customCanvasH: null,
    defaultFit: 'contain',
    adjusts: {},
    suggestionId: 'justified',
    colWeights: [],
    rowWeights: [],
    collageWeights: {},
    ...partial,
  }
}

test('natural-size combine matches the acceptance geometry', () => {
  const images = [
    { w: 100, h: 50 },
    { w: 60, h: 80 },
  ]
  expect(combine(images, false, 10, 5, 0.5)).toMatchObject({ w: 180, h: 90 })
  expect(combine(images, true, 10, 5, 0.5)).toMatchObject({ w: 110, h: 150 })
})

test('original layouts keep the requested regression sizes', () => {
  const images = [landscape, portrait, square]
  expect(buildComposition(input({ images, layout: 'horizontal', sizing: 'original' }))).toMatchObject({ w: 1300, h: 600 })
  expect(buildComposition(input({ images, layout: 'vertical', sizing: 'original' }))).toMatchObject({ w: 800, h: 1200 })
})

test('auto-fit uses a common cross-axis without stretching', () => {
  const images = [landscape, portrait, square]
  expect(
    buildComposition(input({ images, layout: 'horizontal', sizing: 'autofit', autofit: 200 })),
  ).toMatchObject({ w: 700, h: 200 })
  expect(
    buildComposition(input({ images, layout: 'vertical', sizing: 'autofit', autofit: 200 })),
  ).toMatchObject({ w: 200, h: 700 })
  expect(defaultAutofit(images, false)).toBe(200)
})

test('spacing validation rejects negatives and accepts zero', () => {
  expect(parseSpacing('0')).toEqual({ ok: true, value: 0 })
  expect(parseSpacing('-1').ok).toBe(false)
  expect(parseSpacing('abc').ok).toBe(false)
})

test('grid suggestions and placement keep every image', () => {
  expect(suggestedColumns(4)).toBe(2)
  expect(suggestedColumns(6)).toBe(3)
  expect(suggestedColumns(9)).toBe(3)
  expect(suggestedColumns(12)).toBe(4)
  const images = Array.from({ length: 6 }, (_, index) => ({ id: 'g' + index, width: 120, height: 80 }))
  const composition = buildComposition(input({ images, layout: 'grid', sizing: 'autofit', columns: 3 }))
  expect(composition.regions).toHaveLength(6)
  expect(new Set(composition.regions.map((region) => region.imageId)).size).toBe(6)
})

test('collage suggestions stay deterministic and cover every image', () => {
  const images = [landscape, portrait, square, { id: 'd', width: 640, height: 360 }]
  const first = collageSuggestions(input({ images, layout: 'collage', sizing: 'autofit' }))
  const second = collageSuggestions(input({ images, layout: 'collage', sizing: 'autofit' }))
  expect(first.map((item) => item.id)).toEqual(second.map((item) => item.id))
  expect(first.length).toBeGreaterThan(0)
  for (const suggestion of first) {
    expect(suggestion.composition.regions).toHaveLength(images.length)
    const boxes = suggestion.composition.regions
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!
        const b = boxes[j]!
        const overlap = a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
        expect(overlap).toBe(false)
      }
    }
  }
})

test('divider weights stay positive and fill the available pair', () => {
  const next = moveDividerWeights([1, 1, 1], 0, 40, 400)
  expect(next[0]! + next[1]!).toBeCloseTo(2)
  expect(next.every((value) => value > 0)).toBe(true)
})

test('cover placement never leaves an empty strip', () => {
  const placed = placeImage(
    {
      id: 'r',
      imageId: 'a',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      fit: 'cover',
      zoom: 1,
      offsetX: 400,
      offsetY: 0,
      rotation: 0,
    },
    200,
    100,
  )
  expect(placed.x).toBeLessThanOrEqual(0)
  expect(placed.x + placed.width).toBeGreaterThanOrEqual(100)
})

test('alignment hides when original images already share a cross size', () => {
  expect(alignmentVisible([square, { id: 'd', width: 200, height: 200 }], 'horizontal', 'original')).toBe(false)
  expect(alignmentVisible([landscape, portrait], 'horizontal', 'original')).toBe(true)
  expect(alignmentVisible([landscape, portrait], 'horizontal', 'autofit')).toBe(false)
})

test('oversized output is rejected before allocation', () => {
  const result = tryBuildComposition(
    input({
      images: [landscape, portrait],
      layout: 'grid',
      aspect: 'custom',
      customCanvasW: 9000,
      customCanvasH: 9000,
    }),
  )
  expect(result.ok).toBe(false)
})
