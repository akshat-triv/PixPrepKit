import { expect, type Page } from './ready'

export async function compressCurrent(page: Page) {
  await page.getByRole('button', { name: /^Compress/ }).click()
  await expect(page.locator('.result').first()).toBeVisible({ timeout: 90_000 })
}

export async function downloadPrimary(page: Page) {
  const pending = page.waitForEvent('download')
  await page.locator('form.controls button.primary').click()
  return pending
}

export async function compressAndDownload(page: Page) {
  await compressCurrent(page)
  return downloadPrimary(page)
}
