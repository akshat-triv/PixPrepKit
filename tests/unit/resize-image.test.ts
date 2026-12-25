import { expect, test } from 'vitest'
import { lockedSize, outputSize } from '../../app/lib/resize'

const photo = { w: 400, h: 200 }

test('percent, fit and explicit stretch stay distinct', () => {
  expect(outputSize(photo, { mode: 'percent', width: 150, height: 150, percent: 50, lock: true, stretch: false, enlarge: false, single: true })).toEqual({ w: 200, h: 100 })
  expect(outputSize(photo, { mode: 'pixels', width: 150, height: 150, percent: 100, lock: true, stretch: false, enlarge: false, single: false })).toEqual({ w: 150, h: 75 })
  expect(outputSize(photo, { mode: 'pixels', width: 150, height: 150, percent: 100, lock: false, stretch: true, enlarge: true, single: true })).toEqual({ w: 150, h: 150 })
  expect(lockedSize(photo, { w: 150 }, 'width')).toEqual({ w: 150, h: 75 })
})

test('batch fit keeps each ratio and one-pixel sources stay at least one pixel', () => {
  expect(outputSize({ w: 80, h: 200 }, { mode: 'pixels', width: 150, height: 150, percent: 100, lock: true, stretch: false, enlarge: false, single: false })).toEqual({ w: 60, h: 150 })
  expect(outputSize({ w: 1, h: 8 }, { mode: 'percent', width: 1, height: 1, percent: 5, lock: true, stretch: false, enlarge: false, single: true })).toEqual({ w: 1, h: 1 })
})
