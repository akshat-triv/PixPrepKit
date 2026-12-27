import { test, expect, type Page } from './ready'
import { pngBytes } from '../unit/fixtures'
import { compressCurrent } from './compress-flow'
import { expectNamesMatch } from './accessible-names'

const tools = [
  { path: '/compress-image/', multiple: true },
  { path: '/resize-image/', multiple: true },
  { path: '/crop-image/', multiple: false },
  { path: '/convert-image/', multiple: true },
  { path: '/image-to-pdf/', multiple: true, noun: 'page', numbered: true },
  { path: '/combine-images/', multiple: true, numbered: true },
  { path: '/watermark-image/', multiple: true, noun: 'image', numbered: true },
  { path: '/remove-background/', multiple: false },
]
const listTools = tools.filter((tool) => tool.multiple)

function png(name: string, width = 40, height = 20) {
  return { name, mimeType: 'image/png', buffer: Buffer.from(pngBytes(width, height)) }
}

async function open(page: Page, path: string) {
  await page.goto(path)
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
}

async function upload(page: Page, files: ReturnType<typeof png>[]) {
  await page.locator('input[type=file]').first().setInputFiles(files)
}

const selectButtons = (page: Page) => page.locator('button.image-list-select')

for (const tool of tools) {
  test('visible labels match accessible names in every state of ' + tool.path, async ({ page }) => {
    test.setTimeout(120_000)
    await open(page, tool.path)
    await expectNamesMatch(page, 'empty')

    await page.getByRole('button', { name: /Try .*sample/ }).click()
    await expect(page.locator('#preview')).toBeVisible()
    await expectNamesMatch(page, 'sample')

    await open(page, tool.path)
    await upload(page, tool.multiple ? [png('one.png'), png('two.png', 30, 30)] : [png('one.png')])
    await expect(page.locator('#preview')).toBeVisible()
    if (tool.multiple) {
      await expect(selectButtons(page)).toHaveCount(2)
      await selectButtons(page).nth(1).click()
      await expect(selectButtons(page).nth(1)).toHaveAttribute('aria-pressed', 'true')
    }
    await expectNamesMatch(page, 'user images')

    if (tool.path === '/remove-background/') await page.getByRole('tab', { name: 'Manual' }).click()
    if (tool.path === '/compress-image/') await compressCurrent(page)
    const submit = page.locator('form.controls button[type=submit]')
    await expect(submit).toBeEnabled()
    const download = page.waitForEvent('download')
    await submit.click()
    await download
    await expect(submit).toBeEnabled()
    await expectNamesMatch(page, 'processed')

    await open(page, tool.path)
    const broken = { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') }
    await upload(page, tool.multiple ? [png('one.png'), broken] : [broken])
    await expect(page.locator('.error, [role=alert]').filter({ hasText: /\S/ }).first()).toBeVisible()
    await expectNamesMatch(page, 'error')
  })
}

test('optional editor panels keep visible labels in accessible names', async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, '/remove-background/')
  await upload(page, [png('photo.png', 300, 200)])
  await page.getByRole('tab', { name: 'Manual' }).click()
  await page.getByRole('button', { name: 'Solid' }).click()
  await expectNamesMatch(page, 'solid background')
  await page.getByRole('button', { name: 'Image', exact: true }).click()
  await page.locator('.bg-subpanel input[type=file]').setInputFiles(png('backdrop.png'))
  await expect(page.getByLabel('Background position X')).toBeVisible()
  await expectNamesMatch(page, 'image background')
  await page.getByRole('button', { name: 'Blur', exact: true }).click()
  await page.getByRole('button', { name: 'Before and after comparison' }).click()
  await expectNamesMatch(page, 'blur and compare')

  await open(page, '/watermark-image/')
  await upload(page, [png('photo.png', 300, 200)])
  await page.getByRole('button', { name: 'Repeated' }).click()
  await expectNamesMatch(page, 'repeated watermark')
  await page.getByRole('group', { name: 'Tool mode' }).getByRole('button').nth(1).click()
  await expectNamesMatch(page, 'draw signature')
  await page.getByLabel('Signature source').selectOption('type')
  await page.getByLabel('Typed signature').fill('Asha Rao')
  await expect(page.getByRole('button', { name: 'Asha Rao Great Vibes', exact: true })).toBeVisible()
  await expectNamesMatch(page, 'typed signature')

  await open(page, '/combine-images/')
  await upload(page, [png('one.png'), png('two.png', 30, 30), png('three.png', 20, 40)])
  await expect(selectButtons(page)).toHaveCount(3)
  for (const layout of ['Grid', 'Collage']) {
    await page.locator('.combine-layout', { hasText: layout }).click()
    await expectNamesMatch(page, 'combine ' + layout)
  }

  await open(page, '/crop-image/')
  await upload(page, [png('photo.png', 300, 200)])
  await page.locator('.crop-ratio', { hasText: 'Custom' }).click()
  await expectNamesMatch(page, 'custom crop ratio')
})

test('homepage, menus, dialogs and policies keep visible labels in accessible names', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/')
  await expectNamesMatch(page, 'home')
  await page.getByRole('button', { name: 'List view' }).click()
  await page.getByRole('button', { name: 'Tools', exact: true }).click()
  await expectNamesMatch(page, 'list view and tools menu')
  await page.keyboard.press('Escape')
  await page.locator('.head-how').click()
  await expectNamesMatch(page, 'help')
  await page.keyboard.press('Escape')
  await upload(page, [png('one.png')])
  await expect(page.getByRole('heading', { name: 'Choose a tool' })).toBeVisible()
  await expectNamesMatch(page, 'tool choice')
  for (const path of ['/about/', '/privacy-policy/', '/terms-of-use/']) {
    await page.goto(path)
    await expectNamesMatch(page, path)
  }
})

for (const tool of listTools) {
  test('duplicate and special filenames stay whole and distinct in ' + tool.path, async ({ page }) => {
    const names = [
      'same.png',
      'same.png',
      'my summer-trip_v1.2.final.png',
      'höhe-Ünïcode.png',
      '夏の写真 हिमालय.png',
      "a & b (copy) #1 'x' [y].png",
      'very-long-travel-photo-from-the-alps-and-a-festival-weekend-in-the-mountains.png',
    ]
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, tool.path)
    await upload(page, names.map((name) => png(name)))
    await expect(selectButtons(page)).toHaveCount(names.length)
    const seen = new Set<string>()
    for (const [index, name] of names.entries()) {
      const button = selectButtons(page).nth(index)
      const details = await button.locator('.image-list-meta').innerText()
      const hint = tool.noun
        ? 'Preview ' + tool.noun + ' ' + (index + 1)
        : name === 'same.png' ? 'Preview image (' + (index + 1) + ')' : 'Preview image'
      const expected = (tool.numbered ? index + 1 + ' ' : '') + name + ' ' + details + ' ' + hint
      await expect(button).toHaveAccessibleName(expected)
      seen.add(expected)
    }
    expect(seen.size).toBe(names.length)
    await expectNamesMatch(page, 'special filenames')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  })
}

test('PDF page names follow add, move, drag and remove', async ({ page }) => {
  await open(page, '/image-to-pdf/')
  await upload(page, [png('a.png'), png('b.png'), png('b.png')])

  async function expectPages(names: string[]) {
    await expect(page.locator('.image-list-name')).toHaveText(names)
    for (const [index, name] of names.entries()) {
      const at = index + 1
      const row = page.locator('.image-list-row').nth(index)
      await expect(row.locator('.image-list-num')).toHaveText(String(at))
      const details = await row.locator('.image-list-meta').innerText()
      await expect(row.locator('.image-list-select')).toHaveAccessibleName(`${at} ${name} ${details} Preview page ${at}`)
      await expect(row.locator('.image-list-drag')).toHaveAccessibleName(`Reorder page ${at}, ${name}`)
      await expect(row.locator('.image-list-move').first()).toHaveAccessibleName(`Move page ${at} up, ${name}`)
      await expect(row.locator('.image-list-move').last()).toHaveAccessibleName(`Move page ${at} down, ${name}`)
      await expect(row.locator('.image-list-remove')).toHaveAccessibleName(`Remove page ${at}, ${name}`)
    }
  }

  await expectPages(['a.png', 'b.png', 'b.png'])
  await page.getByRole('button', { name: 'Move page 1 down, a.png' }).click()
  await expectPages(['b.png', 'a.png', 'b.png'])

  await page.locator('.image-list-row').nth(1).evaluate((node) => node.scrollIntoView({ block: 'center' }))
  const from = (await page.getByRole('button', { name: 'Reorder page 2, a.png' }).boundingBox())!
  const to = (await page.locator('.image-list-row').nth(2).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
  await page.mouse.up()
  await expectPages(['b.png', 'b.png', 'a.png'])

  await page.getByRole('button', { name: 'Remove page 1, b.png' }).click()
  await expectPages(['b.png', 'a.png'])

  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add images' }).click()
  await (await chooser).setFiles([png('c.png')])
  await expectPages(['b.png', 'a.png', 'c.png'])
  await expectNamesMatch(page, 'reordered pages')
})

test('the zoom button name follows the displayed percentage', async ({ page }) => {
  await open(page, '/remove-background/')
  await upload(page, [png('large.png', 1800, 1200)])
  const badge = page.locator('.bg-zoom-badge')
  const stage = page.locator('.bg-stage')
  await expect(badge).not.toHaveText('100%')

  async function expectSynced() {
    const text = (await badge.innerText()).trim()
    await expect(badge).toHaveAccessibleName(text === '100%' ? '100%, actual size' : text + ', zoom to 100%')
    return text
  }
  async function expectChange(action: () => Promise<unknown>) {
    const before = await expectSynced()
    await action()
    await expect(badge).not.toHaveText(before)
    return expectSynced()
  }

  const fitted = await expectSynced()
  await expectChange(() => page.getByRole('button', { name: 'Zoom in (+)' }).click())
  await expectChange(() => page.getByRole('button', { name: 'Zoom out (-)' }).click())
  expect(await expectChange(() => badge.click())).toBe('100%')
  expect(await expectChange(() => page.getByRole('button', { name: 'Fit to screen (0)' }).click())).toBe(fitted)
  await expectChange(() => page.keyboard.press('+'))
  await expectChange(() => page.keyboard.press('-'))
  await expectChange(() => page.keyboard.press('+'))
  expect(await expectChange(() => page.keyboard.press('0'))).toBe(fitted)
  await stage.scrollIntoViewIfNeeded()
  const box = (await stage.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + 150
  await page.mouse.move(x, y)
  await expectChange(() => page.mouse.wheel(0, -100))
  await expectChange(() => page.mouse.wheel(0, 100))

  const session = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', gap: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: gap ? [{ x: x - gap, y, id: 1 }, { x: x + gap, y, id: 2 }] : [],
    })
  await expectChange(async () => {
    await touch('touchStart', 40)
    await touch('touchMove', 60)
    await touch('touchMove', 90)
    await touch('touchEnd', 0)
  })
  await expectChange(() => page.setViewportSize({ width: 390, height: 844 }))
  await expectNamesMatch(page, 'zoomed')

  await badge.focus()
  await expectChange(() => page.keyboard.press('Enter'))
  await expect(badge).toHaveAccessibleName('100%, actual size')
})

for (const tool of listTools) {
  test('image selection works from the keyboard in ' + tool.path, async ({ page }) => {
    await open(page, tool.path)
    await upload(page, [png('one.png'), png('two.png', 30, 30)])
    await expect(selectButtons(page)).toHaveCount(2)
    const first = selectButtons(page).nth(0)
    const second = selectButtons(page).nth(1)
    await expect(first).toBeEnabled()

    await first.focus()
    await page.keyboard.press('Enter')
    await expect(first).toHaveAttribute('aria-pressed', 'true')
    await expect(second).toHaveAttribute('aria-pressed', 'false')

    for (let step = 0; step < 6 && !(await second.evaluate((node) => node === document.activeElement)); step++) {
      await page.keyboard.press('Tab')
    }
    await expect(second).toBeFocused()
    await page.keyboard.press('Space')
    await expect(second).toHaveAttribute('aria-pressed', 'true')
    await expect(first).toHaveAttribute('aria-pressed', 'false')

    for (let step = 0; step < 6 && !(await first.evaluate((node) => node === document.activeElement)); step++) {
      await page.keyboard.press('Shift+Tab')
    }
    await expect(first).toBeFocused()
  })
}
