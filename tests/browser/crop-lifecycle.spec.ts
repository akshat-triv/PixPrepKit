import { readFile } from 'node:fs/promises'
import { test as base, expect, type Page } from './ready'

type Rgb = 'red' | 'blue' | 'green' | 'yellow'
/** Corner colours in reading order: top left, top right, bottom left, bottom right. */
type Corners = [Rgb, Rgb, Rgb, Rgb]
const SOURCE: Corners = ['red', 'blue', 'green', 'yellow']
const turnRight = ([tl, tr, bl, br]: Corners): Corners => [bl, tl, br, tr]
const turnLeft = ([tl, tr, bl, br]: Corners): Corners => [tr, br, tl, bl]
const mirror = ([tl, tr, bl, br]: Corners): Corners => [tr, tl, br, bl]
const upend = ([tl, tr, bl, br]: Corners): Corners => [bl, br, tl, tr]

interface Probe {
  live: Set<ImageBitmap>
  decodes: number
  canvases: HTMLCanvasElement[]
  urls: Set<string>
  exports: Blob[]
  fail: boolean
  hold: boolean
  held: (() => void)[]
}
declare global {
  interface Window {
    cropProbe: Probe
  }
}

/** Records real browser resources, and can fail or hold an encode. */
function installProbe() {
  const probe: Probe = { live: new Set(), decodes: 0, canvases: [], urls: new Set(), exports: [], fail: false, hold: false, held: [] }
  window.cropProbe = probe
  const decode = window.createImageBitmap.bind(window) as (...args: unknown[]) => Promise<ImageBitmap>
  window.createImageBitmap = (async (...args: unknown[]) => {
    const bitmap = await decode(...args)
    probe.decodes++
    probe.live.add(bitmap)
    return bitmap
  }) as typeof window.createImageBitmap
  const close = ImageBitmap.prototype.close
  ImageBitmap.prototype.close = function () {
    probe.live.delete(this)
    close.call(this)
  }
  const create = Document.prototype.createElement
  Document.prototype.createElement = function (this: Document, ...args: Parameters<typeof create>) {
    const node = create.apply(this, args)
    if (node instanceof HTMLCanvasElement) probe.canvases.push(node)
    return node
  } as typeof create
  const toBlob = HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
    if (probe.fail) return callback(null)
    toBlob.call(this, (blob) => {
      if (probe.hold) probe.held.push(() => callback(blob))
      else callback(blob)
    }, ...rest)
  }
  const createUrl = URL.createObjectURL.bind(URL)
  const revokeUrl = URL.revokeObjectURL.bind(URL)
  URL.createObjectURL = (value) => {
    const url = createUrl(value)
    probe.urls.add(url)
    if (value instanceof Blob) probe.exports.push(value)
    return url
  }
  URL.revokeObjectURL = (url) => {
    probe.urls.delete(url)
    revokeUrl(url)
  }
}

const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(String(error)))
    await page.addInitScript(installProbe)
    await use(errors)
    expect(errors, 'uncaught page errors').toEqual([])
  }, { auto: true }],
})

async function quadrants(page: Page, width = 300, height = 600, hole = false) {
  const bytes = await page.evaluate(async ({ width, height, hole }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const hw = width / 2
    const hh = height / 2
    const fills = [['#ff0000', 0, 0], ['#0000ff', hw, 0], ['#00ff00', 0, hh], ['#ffff00', hw, hh]] as const
    for (const [color, x, y] of fills) {
      ctx.fillStyle = color
      ctx.fillRect(x, y, hw, hh)
    }
    if (hole) ctx.clearRect(0, 0, hw, hh)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), 'image/png'))
    canvas.width = 0
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { width, height, hole })
  return Buffer.from(bytes)
}

async function choose(page: Page, buffer: Buffer, name = 'portrait.png') {
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer })
}

async function open(page: Page, width = 300, height = 600, hole = false) {
  await page.goto('/crop-image')
  await choose(page, await quadrants(page, width, height, hole))
  await expect(page.locator('input[name=width]')).toHaveValue(String(width))
  await expect(page.locator('input[name=height]')).toHaveValue(String(height))
}

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const downloadButton = (page: Page) => page.getByRole('button', { name: 'Download cropped image' })

async function save(page: Page) {
  const pending = page.waitForEvent('download')
  await downloadButton(page).click()
  const file = await pending
  await expect(downloadButton(page)).toBeEnabled()
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}

/** Reads the blob given to the download link. Chromium drops download events after 10 in a fast burst. */
async function saveBlob(page: Page) {
  const count = await page.evaluate(() => window.cropProbe.exports.length)
  await downloadButton(page).click()
  await expect.poll(() => page.evaluate(() => window.cropProbe.exports.length)).toBe(count + 1)
  await expect(downloadButton(page)).toBeEnabled()
  return Buffer.from(await page.evaluate(async () =>
    Array.from(new Uint8Array(await window.cropProbe.exports.at(-1)!.arrayBuffer())),
  ))
}

/** Compares every exported pixel with the same region of the preview, and returns the corners. */
async function compare(page: Page, bytes: Buffer) {
  const result = await page.evaluate(async (bytes) => {
    const value = (name: string) => Number(document.querySelector<HTMLInputElement>('input[name=' + name + ']')!.value)
    const rect = { x: value('x'), y: value('y'), w: value('width'), h: value('height') }
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const size = { w: bitmap.width, h: bitmap.height }
    const canvas = document.createElement('canvas')
    canvas.width = size.w
    canvas.height = size.h
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const saved = ctx.getImageData(0, 0, size.w, size.h).data
    canvas.width = 0
    const preview = document.querySelector<HTMLCanvasElement>('#preview')!
    const shown = preview.getContext('2d')!.getImageData(rect.x, rect.y, rect.w, rect.h).data
    let total = saved.length === shown.length ? 0 : Infinity
    for (let i = 0; i < saved.length; i++) total += Math.abs(saved[i]! - shown[i]!)
    const corner = (data: Uint8ClampedArray, x: number, y: number) => {
      const at = (y * size.w + x) * 4
      const [r, g, b, a] = [data[at]! > 128, data[at + 1]! > 128, data[at + 2]! > 128, data[at + 3]! > 128]
      if (!a) return 'clear'
      return r && g && b ? 'white' : r && g ? 'yellow' : r ? 'red' : g ? 'green' : b ? 'blue' : 'black'
    }
    const corners = (data: Uint8ClampedArray) => [
      corner(data, 3, 3),
      corner(data, size.w - 4, 3),
      corner(data, 3, size.h - 4),
      corner(data, size.w - 4, size.h - 4),
    ]
    return {
      size,
      rect: { w: rect.w, h: rect.h },
      preview: { w: preview.width, h: preview.height },
      difference: total / saved.length,
      saved: corners(saved),
      shown: corners(shown),
    }
  }, [...bytes])
  expect(result.size).toEqual(result.rect)
  return result
}

async function expectMatch(page: Page, bytes: Buffer, corners: Corners, tolerance = 0) {
  const result = await compare(page, bytes)
  expect(result.shown).toEqual(corners)
  expect(result.saved).toEqual(corners)
  expect(result.difference).toBeLessThanOrEqual(tolerance)
  return result
}

const previewCorners = (page: Page) => page.evaluate(() => {
  const canvas = document.querySelector<HTMLCanvasElement>('#preview')!
  const ctx = canvas.getContext('2d')!
  const at = (x: number, y: number) => {
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data
    return r! > 128 && g! > 128 ? 'yellow' : r! > 128 ? 'red' : g! > 128 ? 'green' : b! > 128 ? 'blue' : 'none'
  }
  const { width: w, height: h } = canvas
  return { w, h, corners: [at(3, 3), at(w - 4, 3), at(3, h - 4), at(w - 4, h - 4)] }
})

const resources = (page: Page) => page.evaluate(() => ({
  bitmaps: window.cropProbe.live.size,
  decodes: window.cropProbe.decodes,
  canvases: window.cropProbe.canvases.filter((canvas) => canvas.width > 0 && !canvas.isConnected).length,
  urls: window.cropProbe.urls.size,
}))

const setProbe = (page: Page, values: { fail?: boolean; hold?: boolean }) =>
  page.evaluate((values) => {
    Object.assign(window.cropProbe, values)
  }, values)

async function holdExport(page: Page) {
  await setProbe(page, { hold: true })
  await downloadButton(page).click()
  await expect.poll(() => page.evaluate(() => window.cropProbe.held.length)).toBe(1)
}

const releaseExport = (page: Page) => page.evaluate(async () => {
  window.cropProbe.hold = false
  for (const release of window.cropProbe.held.splice(0)) release()
  await new Promise((resolve) => setTimeout(resolve, 100))
})

test('rotating after a download updates the preview and the next download', async ({ page }) => {
  await open(page)
  await expectMatch(page, (await save(page)).bytes, SOURCE)
  await press(page, 'Rotate right')
  const corners = turnRight(SOURCE)
  expect(await previewCorners(page)).toEqual({ w: 600, h: 300, corners })
  const result = await expectMatch(page, (await save(page)).bytes, corners)
  expect(result.size).toEqual({ w: 600, h: 300 })
})

test('flipping after a download updates the preview and the next download', async ({ page }) => {
  await open(page)
  await save(page)
  await press(page, 'Flip horizontal')
  await expectMatch(page, (await save(page)).bytes, mirror(SOURCE))
  await press(page, 'Flip vertical')
  await expectMatch(page, (await save(page)).bytes, upend(mirror(SOURCE)))
})

test('undo and redo history survives a download', async ({ page }) => {
  await open(page)
  await press(page, 'Rotate right')
  await save(page)
  await press(page, 'Undo')
  expect(await previewCorners(page)).toEqual({ w: 300, h: 600, corners: SOURCE })
  await expectMatch(page, (await save(page)).bytes, SOURCE)
  await press(page, 'Redo')
  expect(await previewCorners(page)).toEqual({ w: 600, h: 300, corners: turnRight(SOURCE) })
  await expectMatch(page, (await save(page)).bytes, turnRight(SOURCE))
})

test('twelve edit and download cycles stay consistent without growing resources', async ({ page }) => {
  await open(page)
  await page.locator('.crop-advanced summary').click()
  const ratio = (name: string) => () => page.getByRole('radio', { name, exact: true }).click()
  const same = (corners: Corners) => corners
  const crop = async () => {
    await ratio('Freeform')()
    for (const [name, value] of [['width', '200'], ['height', '400'], ['x', '40'], ['y', '90']] as const) {
      await page.locator('input[name=' + name + ']').fill(value)
      await page.locator('input[name=' + name + ']').blur()
    }
  }
  // Every crop keeps the image centre inside it, so all four colours stay at the corners.
  const cycles: [() => Promise<void>, (corners: Corners) => Corners][] = [
    [() => press(page, 'Rotate right'), turnRight],
    [ratio('1:1'), same],
    [() => press(page, 'Flip horizontal'), mirror],
    [ratio('16:9'), same],
    [() => press(page, 'Rotate left'), turnLeft],
    [crop, same],
    [() => press(page, 'Flip vertical'), upend],
    [ratio('4:5'), same],
    [() => press(page, 'Undo'), same],
    [() => press(page, 'Redo'), same],
    [() => press(page, 'Rotate right'), turnRight],
    [() => press(page, 'Reset crop'), same],
  ]
  let corners = SOURCE
  for (const [index, [edit, next]] of cycles.entries()) {
    await test.step('cycle ' + (index + 1), async () => {
      await edit()
      corners = next(corners)
      await expectMatch(page, await saveBlob(page), corners)
      expect(await resources(page)).toMatchObject({ bitmaps: 1, canvases: 0 })
    })
  }
})

test('exports reuse the source bitmap and release temporary resources', async ({ page }) => {
  await page.clock.install()
  await open(page)
  const before = await resources(page)
  expect(before).toEqual({ bitmaps: 1, decodes: 1, canvases: 0, urls: 0 })
  for (let i = 0; i < 3; i++) await save(page)
  expect(await resources(page)).toEqual({ bitmaps: 1, decodes: 1, canvases: 0, urls: 3 })
  await page.clock.fastForward(31_000)
  expect(await resources(page)).toEqual(before)

  await press(page, 'Start over')
  await expect(page.locator('#preview')).toHaveCount(0)
  expect(await resources(page)).toMatchObject({ bitmaps: 0, canvases: 0, urls: 0 })

  await choose(page, await quadrants(page))
  await expect(page.locator('input[name=width]')).toHaveValue('300')
  await save(page)
  await page.locator('.back-tools').click()
  await expect(page.locator('#workspace')).toHaveCount(0)
  expect(await resources(page)).toMatchObject({ bitmaps: 0, canvases: 0 })
})

test('a failed export reports an error and leaves the editor working', async ({ page }) => {
  await open(page)
  await press(page, 'Rotate right')
  await setProbe(page, { fail: true })
  await downloadButton(page).click()
  await expect(page.locator('#status')).toHaveClass(/error/)
  await expect(page.locator('#status')).toHaveText("We couldn't process this image. Try a smaller image or a different format.")
  expect(await resources(page)).toMatchObject({ bitmaps: 1, canvases: 0, urls: 0 })
  await setProbe(page, { fail: false })
  await press(page, 'Undo')
  expect(await previewCorners(page)).toEqual({ w: 300, h: 600, corners: SOURCE })
  await press(page, 'Flip horizontal')
  await expectMatch(page, (await save(page)).bytes, mirror(SOURCE))
})

test('editing during an export cancels it and keeps the session', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await open(page)
  await holdExport(page)
  await press(page, 'Rotate right')
  await expect(downloadButton(page)).toBeEnabled()
  await releaseExport(page)
  expect(downloads).toEqual([])
  expect(await resources(page)).toMatchObject({ bitmaps: 1, canvases: 0, urls: 0 })
  await expectMatch(page, (await save(page)).bytes, turnRight(SOURCE))
})

test('start over, replacement and navigation discard an export in progress', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await open(page)

  await holdExport(page)
  await press(page, 'Start over')
  await expect(page.locator('#preview')).toHaveCount(0)
  await releaseExport(page)
  expect(await resources(page)).toMatchObject({ bitmaps: 0, canvases: 0, urls: 0 })

  await choose(page, await quadrants(page))
  await expect(page.locator('input[name=width]')).toHaveValue('300')
  const replacement = await quadrants(page, 80, 40)
  await holdExport(page)
  await choose(page, replacement, 'second.png')
  await expect(page.locator('input[name=width]')).toHaveValue('80')
  await releaseExport(page)
  expect(downloads).toEqual([])
  expect(await previewCorners(page)).toEqual({ w: 80, h: 40, corners: SOURCE })
  expect(await resources(page)).toMatchObject({ bitmaps: 1, canvases: 0, urls: 0 })

  await holdExport(page)
  await page.locator('.back-tools').click()
  await expect(page.locator('#workspace')).toHaveCount(0)
  await releaseExport(page)
  expect(downloads).toEqual([])
  expect(await resources(page)).toMatchObject({ bitmaps: 0, canvases: 0, urls: 0 })
})

test('a replacement after a download starts a clean session', async ({ page }) => {
  await open(page)
  await press(page, 'Rotate right')
  await save(page)
  await choose(page, await quadrants(page, 80, 40), 'second.png')
  await expect(page.locator('input[name=width]')).toHaveValue('80')
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
  expect(await resources(page)).toMatchObject({ bitmaps: 1, canvases: 0 })
  await press(page, 'Rotate left')
  const saved = await save(page)
  expect(saved.name).toBe('second-pixprep.png')
  await expectMatch(page, saved.bytes, turnLeft(SOURCE))
})

test('rapid download clicks produce one export', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await open(page)
  await setProbe(page, { hold: true })
  await downloadButton(page).evaluate((button: HTMLButtonElement) => {
    for (let i = 0; i < 5; i++) button.click()
  })
  await expect.poll(() => page.evaluate(() => window.cropProbe.held.length)).toBe(1)
  await releaseExport(page)
  await expect.poll(() => downloads.length).toBe(1)
  await press(page, 'Rotate right')
  await expectMatch(page, (await save(page)).bytes, turnRight(SOURCE))
  expect(downloads).toHaveLength(2)
})

test('format changes keep edits, transparency and the JPG background', async ({ page, browserName }) => {
  await open(page, 300, 600, true)
  await press(page, 'Rotate right')
  const clear = ['green', 'clear', 'yellow', 'blue']
  let result = await compare(page, (await save(page)).bytes)
  expect(result.saved).toEqual(clear)
  expect(result.difference).toBe(0)

  await page.getByLabel('Save as').selectOption('jpeg')
  result = await compare(page, (await save(page)).bytes)
  expect(result.saved).toEqual(['green', 'white', 'yellow', 'blue'])
  expect(result.shown).toEqual(clear)

  const webp = await page.locator('select[name=fmt] option[value=webp]').count()
  // Playwright's Firefox opens saved WebP files in a new tab, which stalls the driver.
  if (webp && browserName !== 'firefox') {
    await page.getByLabel('Save as').selectOption('webp')
    result = await compare(page, (await save(page)).bytes)
    expect(result.saved).toEqual(clear)
  }
  await page.getByLabel('Save as').selectOption('png')
  await press(page, 'Flip horizontal')
  result = await compare(page, (await save(page)).bytes)
  expect(result.saved).toEqual(['clear', 'green', 'blue', 'yellow'])
  expect(result.difference).toBe(0)
})

test('a large image keeps editing after downloads on a phone layout', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 4000, 8000)
  await save(page)
  await press(page, 'Rotate right')
  expect(await previewCorners(page)).toEqual({ w: 1400, h: 700, corners: turnRight(SOURCE) })
  const saved = await save(page)
  expect([saved.bytes.readUInt32BE(16), saved.bytes.readUInt32BE(20)]).toEqual([8000, 4000])
  expect(await resources(page)).toMatchObject({ bitmaps: 1, canvases: 0 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
