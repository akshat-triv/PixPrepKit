import { expect, test } from 'vitest'
import { validateRelease } from '../../scripts/release-config.mjs'

const valid = {
  PIX_POLICIES_APPROVED: 'true',
  PIX_RELEASE_QA: '1',
  NUXT_PUBLIC_INDEXABLE: 'true',
  NUXT_PUBLIC_ANALYTICS_ENABLED: 'false',
  NUXT_PUBLIC_SITE_URL: 'https://pixprepkit-ci.test',
  NUXT_PUBLIC_OWNER_NAME: 'QA Fixture',
  NUXT_PUBLIC_CONTACT_EMAIL: 'qa@pixprepkit-ci.test',
  NUXT_PUBLIC_POLICY_EFFECTIVE_DATE: '2026-12-25',
}

test('release validation accepts a complete QA fixture and rejects preview hosts', () => {
  expect(validateRelease(valid)).toBe(true)
  expect(() => validateRelease({ ...valid, PIX_RELEASE_QA: '', NUXT_PUBLIC_SITE_URL: 'https://preview.example' })).toThrow()
  expect(() => validateRelease({ ...valid, NUXT_PUBLIC_ANALYTICS_ENABLED: 'maybe' })).toThrow()
  expect(() => validateRelease({ ...valid, PIX_POLICIES_APPROVED: 'false' })).toThrow()
})

test('analytics release requires HTTPS tracker details and the canonical hostname', () => {
  const analytics = {
    ...valid,
    PIX_RELEASE_QA: '',
    NUXT_PUBLIC_SITE_URL: 'https://pixprepkit.com',
    NUXT_PUBLIC_OWNER_NAME: 'Akshat Trivedi',
    NUXT_PUBLIC_CONTACT_EMAIL: 'akshattriv.iit@gmail.com',
    NUXT_PUBLIC_ANALYTICS_ENABLED: 'true',
    NUXT_PUBLIC_UMAMI_SCRIPT_URL: 'https://cloud.umami.is/script.js',
    NUXT_PUBLIC_UMAMI_WEBSITE_ID: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    NUXT_PUBLIC_UMAMI_HOST_URL: 'https://gateway.umami.is',
    NUXT_PUBLIC_UMAMI_ALLOWED_DOMAINS: 'pixprepkit.com',
  }
  expect(validateRelease(analytics)).toBe(true)
  expect(() => validateRelease({ ...analytics, NUXT_PUBLIC_UMAMI_HOST_URL: '' })).toThrow()
  expect(() => validateRelease({ ...analytics, NUXT_PUBLIC_UMAMI_ALLOWED_DOMAINS: 'www.pixprepkit.com' })).toThrow()
})
