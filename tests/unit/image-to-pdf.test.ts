import { expect, test } from 'vitest'
import { pageBox } from '../../app/lib/image-math'

test('A4 and letter boxes honor orientation and reject impossible margins', () => {
  const a4 = pageBox({ w: 400, h: 200 }, 'a4', 'landscape', 10)
  expect(a4.w).toBeGreaterThan(a4.h)
  const letter = pageBox({ w: 400, h: 200 }, 'letter', 'portrait', 0)
  expect(letter).toMatchObject({ w: 612, h: 792 })
  expect(() => pageBox({ w: 400, h: 200 }, 'a4', 'portrait', 200)).toThrow()
})
