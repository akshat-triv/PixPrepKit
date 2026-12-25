import { test, expect } from './ready'
import tools from '../../app/config/tools.json' with { type: 'json' }

const routes = ['/', ...tools.map((tool) => '/' + tool.slug), '/privacy-policy', '/terms-of-use']

test('eleven routes share header, footer and a working tools menu', async ({ page }) => {
  for (const route of routes) {
    await page.goto(route)
    await expect(page.getByRole('link', { name: 'PixPrepKit', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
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
