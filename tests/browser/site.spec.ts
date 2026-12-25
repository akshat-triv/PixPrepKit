import { test, expect, type Page } from './ready'
import tools from '../../app/config/tools.json' with { type: 'json' }

const routes = ['/', ...tools.map((tool) => '/' + tool.slug), '/privacy-policy', '/terms-of-use']

test('eleven routes share header, footer and a working tools menu', async ({ page }) => {
  for (const route of routes) {
    await page.goto(route)
    await expect(page.getByRole('link', { name: 'PixPrepKit', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', '/og.png')
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', '/og.png')
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/apple-touch-icon.png')
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Privacy Policy' })).toBeVisible()
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Terms of Use' })).toBeVisible()
    await page.getByRole('button', { name: 'Tools' }).click()
    await expect(page.locator('#menu').getByRole('link', { name: 'Compress Image' })).toBeVisible()
    await page.keyboard.press('Escape')
  }
})

test('related links, missing route and phone width stay usable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/compress-image')
  await page.getByRole('navigation', { name: 'Related tools' }).getByRole('link', { name: 'Resize Image' }).click()
  await expect(page).toHaveURL('/resize-image')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Resize Image' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const missing = await page.goto('/not-a-tool')
  expect(missing?.status()).toBe(404)
  await expect(page.getByRole('link', { name: 'PixPrepKit' })).toBeVisible()
})

async function expectLandingInfo(page: Page) {
  await expect(page.getByRole('heading', { level: 2, name: 'Common questions' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Related tools' })).toBeVisible()
  await expect(page.locator('.tool-guidance')).toBeVisible()
}

test('tool landing guidance, faq and related cards stay visible while editing', async ({ page }) => {
  await page.goto('/compress-image')
  await expect(page.getByRole('heading', { level: 2, name: 'Which setting should I use?' })).toBeVisible()
  await expectLandingInfo(page)
  const first = page.locator('.faq-item').first()
  await expect(first).not.toHaveAttribute('open', '')
  await first.locator('summary').click()
  await expect(first).toHaveAttribute('open', '')
  await page.locator('.faq-item').nth(1).locator('summary').click()
  await expect(page.locator('.faq-item[open]')).toHaveCount(2)
  await first.locator('summary').press('Enter')
  await expect(first).not.toHaveAttribute('open', '')
  await expect(page.locator('.faq-item').nth(1)).toHaveAttribute('open', '')
  await expect(page.getByRole('navigation', { name: 'Related tools' }).getByRole('link', { name: 'Convert Image' })).toBeVisible()
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  await expectLandingInfo(page)
  await expect(page.locator('.faq-item').nth(1)).toHaveAttribute('open', '')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await download
  await expect(page.locator('.result')).toBeVisible()
  await expectLandingInfo(page)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await expectLandingInfo(page)
})

test('every tool keeps landing sections visible after sample and reset', async ({ page }) => {
  for (const tool of tools) {
    await page.goto('/' + tool.slug)
    await expectLandingInfo(page)
    await page.getByRole('button', { name: /Try .*sample/ }).click()
    await expect(page.locator('#preview, .item').first()).toBeVisible()
    await expectLandingInfo(page)
    await page.getByRole('button', { name: 'Start over' }).click()
    await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
    await expectLandingInfo(page)
  }
})
