import { expect, test } from 'vitest'
import { overlayRect } from '../../app/lib/image-math'
import { alphaMask } from '../../app/lib/background-mask'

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
