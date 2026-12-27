import { expect, test } from 'vitest'
import { allowedPath, analyticsAllowed, readPrivacySignals, sanitizeEvent, sanitizeTrackerPayload } from '../../app/lib/analytics'

test('analytics stays off unless every gate passes', () => {
  expect(analyticsAllowed({ enabled: false, hostname: 'tools.example', allowed: ['tools.example'] })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'localhost', allowed: ['tools.example'] })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'tools.example', allowed: ['tools.example'], dnt: '1' })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'tools.example', allowed: ['tools.example'], gpc: true })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'tools.example', allowed: ['tools.example'], optOut: true })).toBe(false)
  expect(analyticsAllowed({ enabled: true, hostname: 'tools.example', allowed: ['tools.example'] })).toBe(true)
})

test('privacy signals default off when navigator is unavailable', () => {
  expect(readPrivacySignals()).toEqual({ dnt: false, gpc: false })
})

test('events drop filenames, colors and unknown fields', () => {
  expect(sanitizeEvent('tool_download_clicked', { tool_id: 'compress-image', format: 'png' })).toEqual({
    name: 'tool_download_clicked',
    data: { tool_id: 'compress-image', format: 'png' },
  })
  expect(sanitizeEvent('tool_download_clicked', { tool_id: 'compress-image', format: 'png', name: 'secret.jpg' })).toBeUndefined()
  expect(sanitizeEvent('tool_processing_started', { tool_id: 'compress-image', color: '#fff' })).toBeUndefined()
  expect(allowedPath('/compress-image?file=a.png')).toBe('/compress-image')
  expect(allowedPath('/compress-image/')).toBe('/compress-image')
  expect(allowedPath('/about/')).toBe('/about')
  expect(allowedPath('/not-a-tool')).toBeUndefined()
})

test('tracker payloads keep approved routes and drop raw input', () => {
  expect(
    sanitizeTrackerPayload('event', {
      website: 'site',
      url: 'https://pixprepkit.com/compress-image?file=secret.jpg',
      referrer: 'https://example.com/search?q=passport',
      title: 'Compress',
      hostname: 'pixprepkit.com',
    }),
  ).toEqual({
    website: 'site',
    url: '/compress-image',
    referrer: 'https://example.com',
    title: 'Compress',
    hostname: 'pixprepkit.com',
  })
  expect(sanitizeTrackerPayload('event', { url: 'https://pixprepkit.com/not-a-tool' })).toBe(false)
  expect(
    sanitizeTrackerPayload('event', {
      url: '/compress-image',
      name: 'tool_download_clicked',
      data: { tool_id: 'compress-image', format: 'png', name: 'secret.jpg' },
    }),
  ).toBe(false)
  expect(sanitizeTrackerPayload('error', { url: '/compress-image', message: 'boom' })).toBe(false)
})
