import { test, expect } from './ready'

// Both renders happen in one browser. No reference regeneration or network snapshots.
for (const width of [320, 390, 768, 1348]) {
  test('approved homepage pixels at ' + width, async ({ page }, report) => {
    await page.setViewportSize({ width, height: 1000 })
    async function render(path: string) {
      await page.goto(path)
      // The About link was approved after the reference was frozen, so the reference gets it here before comparing.
      if (path === '/__reference.html') {
        await expect(page.locator('footer .legal a')).toHaveText(['Privacy Policy', 'Terms of Use'])
        await page.locator('footer .legal').evaluate((legal) => {
          const about = legal.querySelector('a')!.cloneNode() as HTMLElement
          about.textContent = 'About'
          legal.prepend(about)
        })
      }
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(Array.from(document.images, image => image.decode()))
      })
      return page.screenshot({ fullPage: true, animations: 'disabled' })
    }
    const before = await render('/__reference.html')
    const after = await render('/')
    const delta = await page.evaluate(async frames => {
      const canvases = await Promise.all(frames.map(async src => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + src
        await image.decode()
        const canvas = document.createElement('canvas')
        const w = canvas.width = image.width
        const h = canvas.height = image.height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(image,0,0)
        return ctx.getImageData(0,0,w,h)
      }))
      const a = canvases[0]!, b = canvases[1]!
      if (a.width !== b.width || a.height !== b.height) return 1
      let count = 0
      for (let i = 0; i < a.data.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          if (Math.abs(a.data[i+c]! - b.data[i+c]!) > 12) { count++; break }
        }
      }
      return count / (a.width * a.height)
    }, [before.toString('base64'), after.toString('base64')])
    if (delta > 0.005) {
      await report.attach('approved', {body: before, contentType:'image/png'})
      await report.attach('current', {body: after, contentType:'image/png'})
    }
    console.log(width, 'fraction of pixels differing by >12:', delta)
    expect(delta).toBeLessThanOrEqual(0.005)
  })
}
