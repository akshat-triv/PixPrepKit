import { expect, test } from 'vitest'
import { unzipSync } from 'fflate'
import {
  canReuseOriginal,
  lockedSize,
  outputSize,
  parsePercentInput,
  parsePixelInput,
  planResize,
} from '../../app/lib/resize'
import { resolveDownloadNames } from '../../app/lib/batch-download'
import { buildStoredZip, sanitizeArchiveName } from '../../app/lib/zip-export'

const photo = { w: 400, h: 200 }
const defaults = {
  mode: 'pixels' as const,
  width: 150,
  height: 150,
  percent: 100,
  lock: true,
  batchMode: 'fit' as const,
  enlarge: false,
  single: true,
  edited: 'width' as const,
}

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

test('pixel and percent parsers reject empty, decimal, scientific and oversized values', () => {
  expect(parsePixelInput('', 'width')).toMatchObject({ ok: false, empty: true, message: 'Enter a width.' })
  expect(parsePixelInput('', 'height')).toMatchObject({ ok: false, message: 'Enter a height.' })
  expect(parsePixelInput('0', 'width')).toMatchObject({ ok: false, message: 'Dimensions must be at least 1 pixel.' })
  expect(parsePixelInput('-4', 'height')).toMatchObject({ ok: false, message: 'Dimensions must be at least 1 pixel.' })
  expect(parsePixelInput('12.5', 'width')).toMatchObject({ ok: false, message: 'Enter a whole number.' })
  expect(parsePixelInput('1e2', 'width')).toMatchObject({ ok: false, message: 'Enter a whole number.' })
  expect(parsePixelInput('8193', 'width')).toMatchObject({ ok: false, message: 'Maximum dimension is 8192 pixels.' })
  expect(parsePixelInput('250', 'width')).toEqual({ ok: true, value: 250 })
  expect(parsePercentInput('')).toMatchObject({ ok: false, empty: true })
  expect(parsePercentInput('12.5')).toMatchObject({ ok: false })
  expect(parsePercentInput('1e2')).toMatchObject({ ok: false })
  expect(parsePercentInput('50')).toEqual({ ok: true, value: 50 })
})

test('resize plans match the required geometry and enlargement policy', () => {
  expect(planResize(photo, { ...defaults, width: 250, height: 125 }).size).toEqual({ w: 250, h: 125 })
  expect(planResize(photo, { ...defaults, width: 150, height: 75, edited: 'height' }).size).toEqual({ w: 150, h: 75 })
  expect(planResize(photo, { ...defaults, lock: false, width: 123, height: 127 }).size).toEqual({ w: 123, h: 127 })
  expect(planResize(photo, { ...defaults, mode: 'percent', percent: 50 }).size).toEqual({ w: 200, h: 100 })
  expect(planResize({ w: 301, h: 151 }, { ...defaults, mode: 'percent', percent: 50 }).size).toEqual({ w: 151, h: 76 })
  expect(planResize({ w: 1000, h: 2 }, { ...defaults, single: false, width: 150, height: 150 }).size).toEqual({ w: 150, h: 1 })
  expect(planResize({ w: 621, h: 621 }, { ...defaults, mode: 'percent', percent: 1 }).size).toEqual({ w: 6, h: 6 })
  expect(planResize({ w: 621, h: 621 }, { ...defaults, mode: 'percent', percent: 400, enlarge: true }).size).toEqual({ w: 2484, h: 2484 })
  expect(planResize(photo, { ...defaults, width: 800, height: 400 }).ok).toBe(false)
  expect(planResize(photo, { ...defaults, width: 800, height: 400, enlarge: true }).size).toEqual({ w: 800, h: 400 })
  expect(planResize(photo, { ...defaults, lock: false, width: 800, height: 200 }).ok).toBe(false)
  expect(planResize(photo, { ...defaults, mode: 'percent', percent: 150 }).ok).toBe(false)
  expect(planResize({ w: 4000, h: 4000 }, { ...defaults, lock: false, width: 6000, height: 6000, enlarge: true }).message).toMatch(/32-megapixel/)
})

test('batch fit and stretch apply enlargement per image', () => {
  const small = { w: 80, h: 40 }
  expect(planResize(small, { ...defaults, single: false, width: 150, height: 150, batchMode: 'fit' }).size).toEqual(small)
  expect(planResize(small, { ...defaults, single: false, width: 150, height: 150, batchMode: 'fit', enlarge: true }).size).toEqual({ w: 150, h: 75 })
  expect(planResize(small, { ...defaults, single: false, width: 150, height: 150, batchMode: 'stretch' }).ok).toBe(false)
  expect(planResize(photo, { ...defaults, single: false, width: 150, height: 150, batchMode: 'stretch' }).size).toEqual({ w: 150, h: 150 })
})

test('alternating locked edits keep the source ratio', () => {
  const first = planResize(photo, { ...defaults, width: 250, height: 125, edited: 'width' })
  expect(first.size).toEqual({ w: 250, h: 125 })
  const second = planResize(photo, { ...defaults, width: 250, height: 75, edited: 'height' })
  expect(second.size).toEqual({ w: 150, h: 75 })
  const third = planResize(photo, { ...defaults, width: 200, height: 75, edited: 'width' })
  expect(third.size).toEqual({ w: 200, h: 100 })
})

test('original bytes are reused only for a true no-op export', () => {
  expect(canReuseOriginal({
    sourceFormat: 'png',
    outputFormat: 'png',
    sameSize: true,
    quality: 90,
    formatChoice: 'keep',
    orientation: 1,
    backgroundChanged: false,
  })).toBe(true)
  expect(canReuseOriginal({
    sourceFormat: 'jpeg',
    outputFormat: 'jpeg',
    sameSize: true,
    quality: 80,
    formatChoice: 'keep',
    orientation: 1,
    backgroundChanged: false,
  })).toBe(false)
  expect(canReuseOriginal({
    sourceFormat: 'jpeg',
    outputFormat: 'jpeg',
    sameSize: true,
    quality: 90,
    formatChoice: 'keep',
    orientation: 6,
    backgroundChanged: false,
  })).toBe(false)
})

test('archive names stay unique and ZIP store mode keeps original bytes', async () => {
  expect(resolveDownloadNames(['wide.png', 'wide.png', 'wide.jpg'])).toEqual(['wide.png', 'wide-2.png', 'wide.jpg'])
  expect(sanitizeArchiveName('../secret/photo.png')).toBe('photo.png')
  const first = new Uint8Array([1, 2, 3, 4])
  const second = new Uint8Array([9, 8, 7])
  const zipped = await buildStoredZip([
    { name: 'a.png', bytes: first },
    { name: 'a.png', bytes: second },
  ])
  const entries = unzipSync(zipped)
  expect(Object.keys(entries).sort()).toEqual(['a-2.png', 'a.png'])
  expect([...entries['a.png']!]).toEqual([1, 2, 3, 4])
  expect([...entries['a-2.png']!]).toEqual([9, 8, 7])
})
