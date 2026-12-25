import { expect, test } from 'vitest'
import { combine } from '../../app/lib/image-math'

test('natural-size combine matches the acceptance geometry', () => {
  const inputs = [
    { w: 100, h: 50 },
    { w: 60, h: 80 },
  ]
  expect(combine(inputs, false, 10, 5, 0.5)).toMatchObject({ w: 180, h: 90 })
  expect(combine(inputs, true, 10, 5, 0.5)).toMatchObject({ w: 110, h: 150 })
})
