import { expect, test } from 'vitest'
import { defaultFormat, savingsPercent, targetBytes } from '../../app/lib/compress'

test('decimal targets and honest savings', () => {
  expect(targetBytes(100, 'KB')).toBe(100_000)
  expect(targetBytes(1, 'MB')).toBe(1_000_000)
  expect(savingsPercent(200_000, 100_000)).toBe(50)
  expect(savingsPercent(100_000, 120_000)).toBe(-20)
  expect(savingsPercent(0, 10)).toBeNull()
})

test('keep original format unless WebP encoding is unavailable', () => {
  expect(defaultFormat('png', true)).toBe('png')
  expect(defaultFormat('jpeg', true)).toBe('jpeg')
  expect(defaultFormat('webp', true)).toBe('webp')
  expect(defaultFormat('webp', false)).toBe('jpeg')
})
