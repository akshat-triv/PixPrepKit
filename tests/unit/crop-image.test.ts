import { expect, test } from 'vitest'
import { clampCrop, ratioSize, transformedSize } from '../../app/lib/crop'

test('rotation swaps sides and crop stays inside bounds', () => {
  expect(transformedSize({ w: 400, h: 200 }, 90)).toEqual({ w: 200, h: 400 })
  expect(clampCrop({ w: 400, h: 200 }, { x: 365, y: -10, w: 100, h: 80 })).toEqual({ x: 300, y: 0, w: 100, h: 80 })
  expect(ratioSize({ w: 400, h: 200 }, 1)).toEqual({ x: 100, y: 0, w: 200, h: 200 })
})
