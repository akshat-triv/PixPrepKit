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
  await page.getByRole('button', { name: /Keep analytics off/ }).click()
  expect(await page.evaluate(() => localStorage.getItem('pix-analytics'))).toBe('off')
})
