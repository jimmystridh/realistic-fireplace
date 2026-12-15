import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { PNG } from 'pngjs'
import { build } from 'esbuild'

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: [
    '--enable-gpu',
    '--enable-unsafe-swiftshader',
    ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, offline: true })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  page.setDefaultTimeout(15000)
  await page.goto(pathToFileURL(process.cwd() + '/dist/index.html').href)
  const el = (sel) => page.locator(sel)
  const key = (k) => page.keyboard.press(k)
  const frame = async () => PNG.sync.read(await page.screenshot()).data
  await page.waitForFunction(() => document.getElementById('status').hidden)
  const first = await frame()
  await page.waitForTimeout(330)
  const next = await frame()
  let changed = 0,
    hot = 0
  for (let i = 0; i < first.length * 0.7; i += 4) {
    if (first[i] > 210 && first[i + 1] > 80) hot++
    if (Math.abs(first[i] - next[i]) > 30) changed++
  }
  assert(hot > 800 && changed > 1000, 'expected a moving flame above the logs')
  await key('Space')
  assert.equal(await el('#play').getAttribute('aria-label'), 'Play')
  const paused = await frame()
  await page.waitForTimeout(160)
  assert((await frame()).equals(paused), 'scene should freeze when paused')
  await key('Space')
  await key('m')
  assert.equal(await el('#sound').getAttribute('aria-label'), 'Mute')
  await el('#adjust').click()
  const slider = el('input[name=crackle]')
  await slider.focus()
  await key('ArrowLeft')
  assert.equal(await slider.inputValue(), '78')
  await key('Escape')
  await key('ArrowLeft')
  assert(await el('#wood').evaluate((node) => node === document.activeElement))
  await key('Enter')
  assert(await el('#add').evaluate((node) => node === document.activeElement))
  const before = await el('#percent').textContent()
  await key('Enter')
  await page.waitForFunction((old) => document.querySelector('#percent').textContent !== old, before)
  assert(parseInt(await el('#percent').textContent()) > parseInt(before))
  await el('#wood').click()
  await el('#auto').click()
  assert.equal(await el('#auto').getAttribute('aria-checked'), 'false')
  await el('[data-speed="30"]').click()
  await key('Escape')
  await el('#scene').click()
  await el('#scenes button').last().click()
  assert.equal(await el('#scene span').innerText(), 'Silver Birch')
  await page.reload()
  assert.equal(await slider.inputValue(), '78')
  assert.equal(await el('#scene span').innerText(), 'Silver Birch')
  assert.equal(await el('[data-speed="30"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await el('#auto').getAttribute('aria-checked'), 'false')
  await page.setViewportSize({ width: 390, height: 844 })
  await el('#adjust').click()
  const rect = await el('#mix').boundingBox()
  assert(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 390 && rect.y + rect.height < 844)
  await el('#reset').click()
  assert.equal(await slider.inputValue(), '83')
  await key('Escape')
  await el('#timer').click()
  await el('[data-min="15"]').click()
  await page.evaluate(() => {
    const now = Date.now()
    Date.now = () => now + 16 * 60 * 1000
  })
  await page.waitForSelector('body.asleep', { state: 'attached' })
  assert.equal(await el('#play').getAttribute('aria-label'), 'Play')
  await key('Space')
  assert.equal(await el('#play').getAttribute('aria-label'), 'Pause')
  console.log(
    'Offline rendering, movement, pause, controls, remote, persistence, mobile and timer passed',
  )

  const bundle = await build({
    entryPoints: ['web/audio.js'],
    format: 'iife',
    globalName: 'engine',
    write: false,
    bundle: true,
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  for (const name of ['rumble', 'crackle', 'pops', 'silent']) {
    const stats = await page.evaluate(async (name) => {
      const ctx = new OfflineAudioContext(2, 96000, 48000)
      const audio = engine.mixer(ctx)
      const settings = { intensity: 73, volume: 100, rumble: 0, crackle: 0, pops: 0, [name]: 100 }
      audio.update(settings)
      audio.schedule(settings, 2)
      const data = await ctx.startRendering()
      let peak = 0,
        difference = 0
      const l = data.getChannelData(0),
        r = data.getChannelData(1)
      for (let i = 0; i < l.length; i++) {
        peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]))
        difference += Math.abs(l[i] - r[i])
      }
      return { peak, difference }
    }, name)
    if (name === 'silent') assert.equal(stats.peak, 0)
    else
      assert(
        stats.peak > 0.001 && stats.peak < 1 && stats.difference > 0,
        JSON.stringify({ name, stats }),
      )
  }
  console.log('Independent stereo layers and silent mix passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
