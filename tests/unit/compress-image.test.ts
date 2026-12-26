import { expect, test } from 'vitest'
import {
  defaultFormat,
  meetsBudget,
  nextResizeSize,
  parseTargetBytes,
  pickBestCandidate,
  resizeLadder,
  sizeAtLongest,
  sizeChangeLabel,
  targetBytes,
  uniqueDownloadName,
} from '../../app/lib/compress'
import { inspectPngMeta } from '../../app/lib/png-meta'
import { png16Bytes, pngBytes, pngIccBytes } from './fixtures'

test('C01 decimal targets, exact byte budgets and invalid input', () => {
  expect(targetBytes(100, 'KB')).toBe(100_000)
  expect(targetBytes(1, 'MB')).toBe(1_000_000)
  expect(parseTargetBytes('0.1', 'MB')).toBe(100_000)
  expect(meetsBudget(99_999, 100_000)).toBe(true)
  expect(meetsBudget(100_000, 100_000)).toBe(true)
  expect(meetsBudget(100_001, 100_000)).toBe(false)
  expect(() => parseTargetBytes('', 'KB')).toThrow(/positive/)
  expect(() => parseTargetBytes('0', 'KB')).toThrow(/positive/)
  expect(() => parseTargetBytes('-4', 'KB')).toThrow(/positive/)
  expect(() => parseTargetBytes('nope', 'KB')).toThrow(/positive/)
  expect(() => parseTargetBytes('0.0004', 'KB')).toThrow(/1 byte/)
  expect(parseTargetBytes('0.001', 'KB')).toBe(1)
  expect(() => parseTargetBytes(String(Number.MAX_SAFE_INTEGER), 'MB')).toThrow(/smaller/)
})

test('honest size labels never call growth savings', () => {
  expect(sizeChangeLabel(200_000, 100_000)).toBe('50.0% saved')
  expect(sizeChangeLabel(100_000, 120_000)).toBe('20.0% larger')
  expect(sizeChangeLabel(100_000, 100_000)).toBe('Same size')
})

test('keep original format unless WebP encoding is unavailable', () => {
  expect(defaultFormat('png', true)).toBe('png')
  expect(defaultFormat('jpeg', true)).toBe('jpeg')
  expect(defaultFormat('webp', true)).toBe('webp')
  expect(defaultFormat('webp', false)).toBe('jpeg')
})

test('C02 original wins when a same-format encode is larger', () => {
  const best = pickBestCandidate('quality', [
    { bytes: 1200, width: 32, height: 24, fidelity: 1000, met: true },
    { bytes: 1800, width: 32, height: 24, fidelity: 900, met: true },
  ])
  expect(best?.bytes).toBe(1200)
  expect(best?.fidelity).toBe(1000)
})

test('C08 and C10 candidate ranking keeps a fit and ignores later misses', () => {
  const winner = pickBestCandidate('target', [
    { bytes: 140_000, width: 400, height: 300, fidelity: 80, met: false },
    { bytes: 90_000, width: 400, height: 300, fidelity: 70, met: true },
    { bytes: 95_000, width: 200, height: 150, fidelity: 90, met: true },
    { bytes: 80_000, width: 400, height: 300, fidelity: 40, met: true },
  ])
  expect(winner).toMatchObject({ bytes: 90_000, width: 400, height: 300, fidelity: 70, met: true })
  const miss = pickBestCandidate('target', [
    { bytes: 180_000, width: 128, height: 128, fidelity: 64, met: false },
    { bytes: 150_000, width: 128, height: 128, fidelity: 128, met: false },
  ])
  expect(miss?.bytes).toBe(150_000)
})

test('resize search can go below 40 percent and stops at the usability floor', () => {
  const source = { w: 621, h: 621 }
  const forty = sizeAtLongest(source, Math.round(621 * 0.4))
  expect(Math.max(forty.w, forty.h)).toBe(248)
  const next = nextResizeSize(source, forty, 146_000, 20_000)
  expect(next).toBeTruthy()
  expect(Math.max(next!.w, next!.h)).toBeLessThan(248)
  const ladder = resizeLadder(source, 146_000, 20_000)
  expect(ladder.length).toBeLessThanOrEqual(8)
  expect(Math.max(ladder.at(-1)!.w, ladder.at(-1)!.h)).toBe(128)
  const floor = nextResizeSize(source, { w: 128, h: 128 }, 40_000, 20_000)
  expect(floor).toBeUndefined()
})

test('duplicate download names stay unique', () => {
  const used = new Set<string>()
  expect(uniqueDownloadName('cover-pixprep.png', used)).toBe('cover-pixprep.png')
  expect(uniqueDownloadName('cover-pixprep.png', used)).toBe('cover-pixprep-2.png')
})

test('C03 C04 PNG metadata fixtures expose hidden-alpha sources, 16-bit depth and profiles', () => {
  expect(inspectPngMeta(pngBytes(3, 1, { alpha: true })).bitDepth).toBe(8)
  expect(inspectPngMeta(png16Bytes()).bitDepth).toBe(16)
  expect(inspectPngMeta(pngIccBytes()).hasIcc).toBe(true)
})
