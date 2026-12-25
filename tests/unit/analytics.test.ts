import { expect, test } from 'vitest'
import { allowedPath, analyticsAllowed, sanitizeEvent } from '../../app/lib/analytics'

test('analytics stays off unless every gate passes', () => {
  expect(analyticsAllowed({ enabled: false, hostname: 'tools.example', allowed: ['tools.example'] })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'localhost', allowed: ['tools.example'] })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'tools.example', allowed: ['tools.example'], dnt: '1' })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'tools.example', allowed: ['tools.example'], gpc: true })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'tools.example', allowed: ['tools.example'], optOut: true })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'tools.example', allowed: ['tools.example'] })).toBe(true)
})

test('events drop filenames, colors and unknown fields', () => {
  expect(sanitizeEvent('tool_download_clicked', { tool_id: 'compress-image', format: 'png' })).toEqual({
    name: 'tool_download_clicked',
    data: { tool_id: 'compress-image', format: 'png' },
  })
  expect(sanitizeEvent('tool_download_clicked', { tool_id: 'compress-image', format: 'png', name: 'secret.jpg' })).toBeUndefined()
  expect(sanitizeEvent('tool_processing_started', { tool_id: 'compress-image', color: '#fff' })).toBeUndefined()
  expect(allowedPath('/compress-image?file=a.png')).toBe('/compress-image')
  expect(allowedPath('/not-a-tool')).toBeUndefined()
})
