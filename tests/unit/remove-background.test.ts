import { expect, test } from 'vitest'
import { alphaMask } from '../../app/lib/background-mask'

function ring() {
  const width = 7
  const data = new Uint8ClampedArray(width * width * 4).fill(255)
  for (let y = 2; y <= 4; y++) {
    for (let x = 2; x <= 4; x++) {
      const i = (y * width + x) * 4
      data[i] = 255
      data[i + 1] = 0
      data[i + 2] = 0
    }
  }
  data[(3 * width + 3) * 4] = 255
  data[(3 * width + 3) * 4 + 1] = 255
  data[(3 * width + 3) * 4 + 2] = 255
  return data
}

test('seed isolation removes only the clicked white region', () => {
  const data = ring()
  const seed = alphaMask(data, 7, 7, [255, 255, 255], 0, 0, 3 * 7 + 3)
  expect(seed[3 * 7 + 3]).toBe(0)
  expect(seed[0]).toBe(255)
  expect(seed[2 * 7 + 2]).toBe(255)
})

test('transparent source pixels stay transparent after restore-capable masking', () => {
  const data = new Uint8ClampedArray([255, 255, 255, 0, 255, 0, 0, 80])
  const alpha = alphaMask(data, 2, 1, [255, 255, 255], 0, 0, 'global')
  expect(alpha[0]).toBe(0)
  expect(alpha[1]).toBe(80)
})
