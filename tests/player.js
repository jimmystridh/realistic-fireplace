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
  await page.waitForFunction(
    (old) => document.querySelector('#percent').textContent !== old,
    before,
  )
  assert(parseInt(await el('#percent').textContent()) > parseInt(before))
  await el('#wood').click()
  await el('#auto').click()
  assert.equal(await el('#auto').getAttribute('aria-checked'), 'false')
  await el('[data-speed="30"]').click()
  await key('Escape')
  await el('#scene').click()
  await el('#scenes button').nth(1).click()
  assert.equal(await el('#scene span').innerText(), 'Silver Birch')
  await page.reload()
  assert.equal(await slider.inputValue(), '78')
  assert.equal(await el('#scene span').innerText(), 'Silver Birch')
  assert.equal(await el('[data-speed="30"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await el('#auto').getAttribute('aria-checked'), 'false')
  await el('#scene').click()
  await el('#scenes button').last().click()
  assert.equal(await el('#scene span').innerText(), 'Glödbädd')
  assert((await el('#fan').isVisible()) && (await el('#wood').isVisible()))
  await el('#adjust').click()
  const draft = el('input[name=draft]')
  assert((await draft.isVisible()) && (await el('input[name=intensity]').isVisible()))
  await draft.focus()
  await key('ArrowRight')
  await key('Escape')
  await page.reload()
  assert.equal(await draft.inputValue(), '70')
  assert.equal(await el('#scene span').innerText(), 'Glödbädd')
  await key('Space')
  const resting = await frame()
  // Keep the firebox in frame on a 16:9 screen, clear of the controls below.
  let inside = 0,
    outside = 0,
    above = 0
  for (let y = 110; y < 425; y++) {
    for (let x = 0; x < 960; x++) {
      if (resting[(y * 960 + x) * 4] < 110) continue
      if (y < 218) above++
      else if (x < 75 || x >= 885) outside++
      else inside++
    }
  }
  assert(inside > 10000 && outside < 100, 'expected dark walls on both sides of the ember bed')
  assert(above < 150, 'expected to see the back wall above the low bank of embers')
  await page.waitForTimeout(140)
  assert((await frame()).equals(resting))
  await key('l')
  await page.waitForTimeout(950)
  const glowing = await frame()
  let brightened = 0
  for (let i = 0; i < glowing.length; i += 4) if (glowing[i] - resting[i] > 30) brightened++
  assert(brightened > 1000, 'expected a wave of glowing coals after fanning')
  await el('#wood').click()
  assert(await el('#auto').isHidden())
  await el('[data-speed="30"]').click()
  await el('#add').click()
  await page.waitForFunction(() => document.querySelector('#percent').textContent === '100%')
  assert.equal(await el('#add').getAttribute('aria-disabled'), 'true')
  await el('#fan').click()
  await page.waitForFunction(() =>
    document.querySelector('#wood-status').textContent.startsWith('Burning'),
  )
  await page.waitForFunction(() => parseInt(document.querySelector('#percent').textContent) < 99)
  let flamePixels = 0
  for (let retry = 0; retry < 8 && flamePixels < 80; retry++) {
    const burning = await frame()
    flamePixels = 0
    for (let i = 0; i < 960 * 217 * 4; i += 4)
      if (burning[i] > 210 && burning[i + 1] > 85) flamePixels++
  }
  assert(flamePixels >= 80, 'expected flames above the new log')
  await key('a')
  await page.waitForFunction(() => document.querySelector('#add').textContent === 'Adding log')
  await el('#scene').click()
  await el('#scenes button').first().click()
  assert((await el('#wood').isVisible()) && (await el('#fan').isHidden()))
  await page.waitForFunction(() => parseInt(document.querySelector('#percent').textContent) > 0)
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
  await page.addScriptTag({
    content: `
    let audioSeed
    const originalRandom = Math.random
    Math.random = () => (audioSeed = (Math.imul(audioSeed, 1664525) + 1013904223) >>> 0) / 4294967296
    ${bundle.outputFiles[0].text}
    Math.random = originalRandom
  `,
  })
  let lowDraft
  for (const name of ['lowDraft', 'rumble', 'crackle', 'pops', 'silent']) {
    const stats = await page.evaluate(async (name) => {
      audioSeed = 31
      const ctx = new OfflineAudioContext(2, 96000, 48000)
      const audio = engine.mixer(ctx)
      const channel = name === 'lowDraft' ? 'rumble' : name
      const settings = {
        intensity: 73,
        volume: 100,
        rumble: 0,
        crackle: 0,
        pops: 0,
        [channel]: 100,
      }
      audio.update(settings)
      audio.plume(name === 'lowDraft' ? 0 : 0.5)
      audio.schedule(settings, 2)
      audio.impact({ type: 'snap', x: 0.51, power: 0.78, water: 0.29 }, 0.44)
      audio.impact({ type: 'break', x: -0.56, power: 0.71 }, 1.04)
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
    if (name === 'lowDraft') lowDraft = stats.peak
    if (name === 'rumble')
      assert(stats.peak > lowDraft * 2, 'a stronger plume should raise the roar')
    if (name === 'silent') assert.equal(stats.peak, 0)
    else
      assert(
        stats.peak > 0.001 && stats.peak < 1 && stats.difference > 0,
        JSON.stringify({ name, stats }),
      )
  }
  console.log('Independent stereo layers and silent mix passed')
  const [restingBed, gust, mutedBed] = await page.evaluate(async () => {
    async function render(flow, volume) {
      audioSeed = 31
      const ctx = new OfflineAudioContext(2, 96000, 48000)
      const audio = engine.mixer(ctx)
      const settings = { scene: 2, draft: 65, volume, rumble: 64, crackle: 83, pops: 73 }
      audio.update(settings)
      audio.plume(0.03)
      audio.firePower(0.84, 0, flow)
      audio.schedule(settings, 2)
      const samples = (await ctx.startRendering()).getChannelData(0).subarray(48000)
      return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
    }
    return [await render(0.08, 86), await render(0.45, 86), await render(1, 0)]
  })
  assert(restingBed > 0.002 && gust > 1.25 * restingBed && mutedBed === 0)
  console.log('Bare coals, fanned coals and muted coals RMS', restingBed, gust, mutedBed)
  await key('Space')
  const scorch = await build({
    entryPoints: ['tests/scorch.js'],
    format: 'iife',
    globalName: 'thermalTest',
    loader: { '.glsl': 'text' },
    write: false,
    bundle: true,
  })
  await page.addScriptTag({ content: scorch.outputFiles[0].text })
  const result = await page.evaluate(() => thermalTest.checkScorch())
  assert(
    result.charred > 0 && result.ash > 0 && result.lost === 0 && result.sameSlot && result.fresh,
    JSON.stringify(result),
  )
  console.log(
    'GPU expansion, updraft, vapor, exposure, flame deflection and occlusion, grain, cracks, scorching, erosion, ash and fracture continuity passed',
  )
  assert.deepEqual(errors, [])
  await page.close()
  const phone = await browser.newPage({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    offline: true,
  })
  await phone.goto(pathToFileURL(process.cwd() + '/dist/index.html').href + '#glodbadd')
  const log = phone.locator('#quick-add')
  const fan = phone.locator('#fan')
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 844, height: 390 },
  ]) {
    await phone.setViewportSize(viewport)
    for (const button of [log, fan]) {
      const box = await button.boundingBox()
      assert(box && box.width >= 44 && box.height >= 44)
      assert(box.x >= 0 && box.x + box.width <= viewport.width)
      assert(box.y >= 0 && box.y + box.height <= viewport.height)
    }
    assert.equal(await fan.innerText(), 'Fan coals')
    await phone.tap('#play')
    await fan.tap()
    assert.equal(await phone.getAttribute('#play', 'aria-label'), 'Pause')
  }
  await phone.setViewportSize({ width: 390, height: 844 })
  await phone.touchscreen.tap(195, 220)
  await phone.touchscreen.tap(195, 250)
  assert.equal(await log.innerText(), 'Add log')
  await log.tap()
  await phone.waitForSelector('#quick-add:disabled')
  assert.match(await log.innerText(), /Adding log|Grate full/)
  await phone.waitForSelector('#quick-add:enabled')
  await log.tap()
  await phone.waitForSelector('#quick-add:disabled')
  await phone.tap('#wood')
  assert(await fan.isHidden())
  await phone.tap('#wood')
  await fan.tap()
  console.log('Touch controls, rotation, fanning and log placement passed')
} finally {
  await browser.close()
}
