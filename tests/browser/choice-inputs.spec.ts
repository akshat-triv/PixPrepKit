import { test, expect, type Page } from './ready'

const lightChecked = 'rgb(25, 25, 25)'
const darkChecked = 'rgb(246, 246, 244)'
const lightTick = 'rgb(246, 246, 244)'
const darkTick = 'rgb(25, 25, 25)'

async function isDark(page: Page) {
  return (await page.locator('html').getAttribute('data-theme')) === 'dark'
}

async function checkedColor(page: Page) {
  return (await isDark(page)) ? darkChecked : lightChecked
}

async function tickColor(page: Page) {
  return (await isDark(page)) ? darkTick : lightTick
}

async function openTool(page: Page, path: string) {
  await page.goto(path)
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('form.controls')).toBeVisible()
}

async function markColor(page: Page, name: string) {
  return page.getByLabel(name, { exact: true }).locator('xpath=ancestor::label[1]').locator('.choice-mark').evaluate((el) => getComputedStyle(el).backgroundColor)
}

async function radioMark(page: Page, name: string) {
  return page.getByLabel(name, { exact: true }).locator('xpath=ancestor::label[1]').locator('.choice-mark').evaluate((el) => {
    const style = getComputedStyle(el)
    const after = getComputedStyle(el, '::after')
    return {
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      borderColor: style.borderTopColor,
      afterContent: after.content,
    }
  })
}

async function expectCheckedRadio(page: Page, name: string) {
  const mark = await radioMark(page, name)
  const color = await checkedColor(page)
  expect(mark.backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(mark.backgroundImage).toContain('radial-gradient')
  expect(mark.backgroundImage).toContain(color)
  expect(mark.borderColor).toBe(color)
  expect(mark.afterContent).toBe('none')
}

async function checkboxTick(page: Page, name: string) {
  return page.getByLabel(name, { exact: true }).locator('xpath=ancestor::label[1]').locator('.choice-mark').evaluate((el) => {
    const after = getComputedStyle(el, '::after')
    return after.borderRightColor
  })
}

test('custom checkbox and radio controls keep native roles and theme checked color', async ({ page }) => {
  await openTool(page, '/compress-image')

  const quality = page.getByRole('radio', { name: 'Quality' })
  const target = page.getByRole('radio', { name: 'Maximum size' })
  await expect(quality).toBeChecked()
  await expect(target).not.toBeChecked()
  await expect(quality).toHaveClass(/choice-native/)
  expect(await quality.evaluate((el) => getComputedStyle(el).opacity)).toBe('0')
  await expectCheckedRadio(page, 'Quality')

  await target.check()
  await expect(target).toBeChecked()
  await expect(quality).not.toBeChecked()
  await expectCheckedRadio(page, 'Maximum size')
  await expect(page.getByLabel('Custom size')).toBeVisible()

  const custom = page.getByRole('checkbox', { name: 'Custom size' })
  await expect(custom).not.toBeChecked()
  await custom.check()
  await expect(custom).toBeChecked()
  expect(await markColor(page, 'Custom size')).toBe(await checkedColor(page))
  expect(await checkboxTick(page, 'Custom size')).toBe(await tickColor(page))
  await custom.uncheck()
  await expect(custom).not.toBeChecked()

  await quality.focus()
  await page.keyboard.press('Space')
  await expect(quality).toBeChecked()
})

test('range inputs use the theme button color and stay adjustable', async ({ page }) => {
  await openTool(page, '/compress-image')
  const quality = page.getByRole('slider', { name: 'Quality' })
  await expect(quality).toBeVisible()
  expect(await quality.evaluate((el) => getComputedStyle(el).accentColor)).toBe(await checkedColor(page))
  expect(await quality.evaluate((el) => getComputedStyle(el).appearance)).toBe('none')
  await expect(quality).toHaveValue('80')
  expect(await quality.evaluate((el) => el.style.getPropertyValue('--range-progress'))).toBe('77.77777777777779%')
  await quality.fill('40')
  await expect(quality).toHaveValue('40')
  await expect(page.locator('output').filter({ hasText: '40%' })).toBeVisible()
  expect(await quality.evaluate((el) => el.style.getPropertyValue('--range-progress'))).toBe('33.33333333333333%')

  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await quality.evaluate((el) => getComputedStyle(el).accentColor)).toBe(await checkedColor(page))
})

test('custom controls work in dark mode and on other tools', async ({ page }) => {
  await page.goto('/resize-image')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.getByRole('radio', { name: 'Pixels' })).toBeChecked()
  await expectCheckedRadio(page, 'Pixels')
  await page.getByRole('radio', { name: 'Percentage' }).check()
  await expect(page.getByRole('radio', { name: 'Percentage' })).toBeChecked()
  await expectCheckedRadio(page, 'Percentage')

  await page.goto('/convert-image')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await page.getByRole('checkbox', { name: 'Keep the original file when it is already the selected format' }).check()
  expect(await markColor(page, 'Keep the original file when it is already the selected format')).toBe(await checkedColor(page))
  expect(await checkboxTick(page, 'Keep the original file when it is already the selected format')).toBe(await tickColor(page))

  await page.goto('/combine-images')
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.getByRole('checkbox', { name: 'Transparent background' })).toBeChecked()
  expect(await markColor(page, 'Transparent background')).toBe(await checkedColor(page))
  expect(await checkboxTick(page, 'Transparent background')).toBe(await tickColor(page))

  await page.goto('/remove-background')
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await page.getByRole('checkbox', { name: 'Replace with solid color' }).check()
  expect(await markColor(page, 'Replace with solid color')).toBe(await checkedColor(page))
  expect(await checkboxTick(page, 'Replace with solid color')).toBe(await tickColor(page))
})
