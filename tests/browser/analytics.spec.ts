import { test, expect } from './ready'

test('preview pages do not load analytics or send image data', async ({ page }) => {
  const thirdParty: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith('http://127.0.0.1:4178/') && !url.startsWith('blob:') && !url.startsWith('data:')) thirdParty.push(url)
    if (request.method() !== 'GET') thirdParty.push(request.method())
  })
  await page.goto('/compress-image')
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await download
  expect(thirdParty).toEqual([])
  expect(await page.locator('script[src*="umami"]').count()).toBe(0)
  await page.goto('/privacy-policy')
  await page.getByRole('button', { name: 'Turn analytics off' }).click()
  await expect(page.getByRole('status')).toContainText('Analytics is off on this browser')
  expect(await page.evaluate(() => localStorage.getItem('pix-analytics'))).toBe('off')
  await page.reload()
  await expect(page.getByRole('status')).toContainText('Analytics is off on this browser')
  expect(await page.evaluate(() => localStorage.getItem('pix-analytics'))).toBe('off')
})

test('privacy signals keep analytics off even if the preference allows it', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'doNotTrack', { configurable: true, get: () => '1' })
    Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, get: () => true })
  })
  await page.goto('/privacy-policy')
  await expect(page.getByRole('status')).toContainText('Do Not Track')
  await expect(page.getByRole('status')).toContainText('Global Privacy Control')
  await expect(page.getByRole('button', { name: 'Allow analytics' })).toHaveAttribute('aria-pressed', 'false')
  expect(await page.locator('script[src*="umami"]').count()).toBe(0)
})
