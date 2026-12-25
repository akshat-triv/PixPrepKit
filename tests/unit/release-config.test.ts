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
