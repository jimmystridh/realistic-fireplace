import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const width = 320,
  height = 180,
  fps = Number(process.env.FPS || 10),
  displayFps = Number(process.env.DISPLAY_FPS || 30),
  frames = Number(process.env.FRAMES || fps * 12),
  seed = Number(process.env.SEED || 31881)
if (![10, 30].includes(fps) || !Number.isInteger(frames) || frames < 2)
  throw Error('Use FPS=10 or 30 and at least two frames')
if (![30, 60].includes(displayFps)) throw Error('Use DISPLAY_FPS=30 or 60')
const out = 'dist/review'
await mkdir(out, { recursive: true })

// Subtract each pixel's time average to exclude the stationary grate and logs.
// Find how closely each moving pattern resembles the next frame as it rises.
function plumeMotion(pixels) {
  const stride = width / 4
  const size = stride * height
  const signal = new Float32Array(frames * size)
  const mean = new Float64Array(size)
  for (let i = 0; i < signal.length; i++) {
    const pixel = Math.floor(i / stride) * width + width / 4 + (i % stride) * 2
    signal[i] = pixels[3 * pixel + 1]
    mean[i % size] += signal[i] / frames
  }
  for (let i = 0; i < signal.length; i++) signal[i] -= mean[i % size]

  function band(top, bottom) {
    let best = -Infinity,
      rise = null
    for (let dy = 0; dy <= Math.min(top, 24); dy++) {
      let aa = 0,
        ab = 0,
        bb = 0
      for (let frame = 0; frame < frames - 1; frame++) {
        const start = frame * size
        for (let i = start + top * stride; i < start + bottom * stride; i++) {
          const a = signal[i],
            b = signal[i + size - dy * stride]
          aa += a * a
          ab += a * b
          bb += b * b
        }
      }
      const corr = ab / Math.sqrt(aa * bb)
      if (corr > best) {
        best = corr
        rise = dy
      }
    }
    return rise === null ? null : { rise, correlation: Math.round(best * 1000) / 1000 }
  }
  return { tips: band(14, 53), plume: band(59, 92), wood: band(98, 133) }
}

// Trace the flame from the bottom of the image band. Diagonal neighbors
// count as connected so a single thin curl can still reach the plume.
function connectedArea(mask) {
  const pending = []
  const seen = mask.slice()
  function visit(i) {
    if (seen[i]) {
      seen[i] = 0
      pending.push(i)
    }
  }
  for (let i = mask.length - width; i < mask.length; i++) visit(i)
  for (let cursor = 0; cursor < pending.length; cursor++) {
    const i = pending[cursor]
    const x = i % width
    for (let offset = -width; offset <= width; offset += width) {
      if (x > 0) visit(i + offset - 1)
      visit(i + offset)
      if (x < width - 1) visit(i + offset + 1)
    }
  }
  return pending.length
}

// Track shared light changes across a patch, averaging individual sparks out.
// The two mirrored strips meet at the center for the bed.
function flicker(pixels, left, right) {
  const means = []
  for (let frame = 0; frame < frames; frame++) {
    let total = 0
    for (let y = height - 18; y < height; y++) {
      const start = (frame * height + y) * width
      for (let x = left; x < right; x++) {
        total += pixels[(start + x) * 3 + 1] + pixels[(start + width - 1 - x) * 3 + 1]
      }
    }
    means.push(total / (36 * (right - left)))
  }
  const mean = means.reduce((a, b) => a + b) / frames
  const variance = means.reduce((sum, v) => sum + (v - mean) ** 2, 0) / frames
  return Math.round(Math.sqrt(variance) * 10) / 10
}

// Follow the incline of the upper log in the reference. Average each
// pixel over time so a stationary bright crack doesn't count as motion.
function acrossWood(pixels) {
  let count = 0,
    variance = 0,
    bright = 0
  for (let x = 83; x < 235; x++) {
    const edge = Math.round(110.5 + 0.141 * (x - width / 2))
    for (let y = edge + 5; y < edge + 28; y++) {
      let sum = 0,
        squares = 0
      for (let i = (y * width + x) * 3 + 1; i < pixels.length; i += width * height * 3) {
        const green = pixels[i]
        sum += green
        squares += green * green
        if (green > 180) bright++
      }
      variance += squares / frames - (sum / frames) ** 2
      count++
    }
  }
  return {
    brightPercent: Math.round((1000 * bright) / (count * frames)) / 10,
    flicker: Math.round(10 * Math.sqrt(variance / count)) / 10,
  }
}

// The upper half measures the plume. Track the next quarter separately
// to see how much light reaches the log faces without including the grate.
function metrics(name, pixels) {
  const values = []
  const history = []
  const delays = [1, 2, 3, 6, 15, 30]
    .filter((d) => (d * fps) % 30 === 0 && (d * fps) / 30 < frames)
    .map((d) => ({ lag: (d * fps) / 30, matches: 0, union: 0 }))
  let stackBright = 0,
    spans = 0,
    verticalSpans = 0,
    gapPixels = 0,
    detached = 0,
    edge = 0,
    top = 0,
    bright = 0,
    saturatedGreen = 0,
    white = 0
  for (let frame = 0; frame < frames; frame++) {
    const mask = new Uint8Array((width * height) / 2)
    const offset = frame * width * height * 3
    let area = 0,
      clipped = false
    for (let i = 0; i < mask.length; i++) {
      const n = offset + i * 3
      // A bright silhouette can hide a featureless center. Measure how
      // often a dark pixel lies between two luminous folds on the same row.
      const x = i % width
      const separation = 10
      if (
        x >= separation &&
        x < width - separation &&
        pixels[n + 1] < 85 &&
        pixels[n + 1 - 3 * separation] > 145 &&
        pixels[n + 1 + 3 * separation] > 145
      )
        gapPixels++
      if (pixels[n] > 190 && pixels[n + 1] > 90) {
        mask[i] = 1
        area++
        if (x === 0 || !mask[i - 1]) spans++
        if (i < width || !mask[i - width]) verticalSpans++
        if (x > 0) edge += Math.abs(pixels[n + 1] - pixels[n - 2])
        if (i < width * 4) clipped = true
        if (pixels[n + 1] > 200) bright++
        if (pixels[n + 1] >= 250) saturatedGreen++
        if (pixels[n + 2] > 190) white++
      }
    }
    for (let i = mask.length; i < mask.length * 1.5; i++) {
      const n = offset + i * 3
      if (pixels[n] > 190 && pixels[n + 1] > 90) stackBright++
    }
    for (const entry of delays) {
      const older = history[entry.lag - 1]
      if (!older) continue
      for (let i = 0; i < mask.length; i++) {
        entry.matches += mask[i] & older[i]
        entry.union += mask[i] | older[i]
      }
    }
    detached += area - connectedArea(mask)
    top += Number(clipped)
    history.unshift(mask)
    if (history.length > fps) history.pop()
    values.push(area / mask.length)
  }
  const mean = values.reduce((a, b) => a + b) / frames
  const spread = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / frames)
  const total = (mean * frames * width * height) / 2
  const pct = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 10 : null)
  const overlapByMs = Object.fromEntries(
    delays.map((d) => [Math.round((d.lag * 1000) / fps), d.union ? pct(d.matches / d.union) : null]),
  )
  const stats = {
    name,
    ...(name.endsWith('.html') ? { displayFps } : {}),
    fps,
    frames,
    acrossWood: acrossWood(pixels),
    bedFlicker: flicker(pixels, 126, 160),
    grateFlicker: flicker(pixels, 90, 126),
    stackArea: pct(stackBright / ((frames * width * height) / 4)),
    area: pct(mean),
    gapPixelsPerFrame: Math.round((10 * gapPixels) / frames) / 10,
    detached: pct(detached / total),
    heightToWidth: verticalSpans ? Math.round((100 * spans) / verticalSpans) / 100 : null,
    variation: pct(spread / mean),
    topFrames: top,
    overlap: overlapByMs[100],
    overlapByMs,
    ...(fps === 30 ? { motion: plumeMotion(pixels) } : {}),
    meanWidth: spans ? Math.round((total / spans) * 10) / 10 : 0,
    meanGradient: total ? Math.round((edge / total) * 10) / 10 : 0,
    bright: pct(bright / total),
    saturatedGreen: pct(saturatedGreen / total),
    white: pct(white / total),
  }
  console.log(stats)
  return { ...stats, values }
}

async function capture(browser, name) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, offline: true })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.addInitScript(
    ({ settings, seed, displayFps }) => {
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
      localStorage.fireplaces = JSON.stringify(settings)
      let queue = [],
        clock = 1
      performance.now = () => clock
      window.requestAnimationFrame = (cb) => queue.push(cb)
      window.stepFrames = (n) => {
        for (let f = 0; f < n; f++) {
          clock += 1000 / displayFps
          const batch = queue
          queue = []
          for (const cb of batch) cb(clock)
        }
      }
    },
    { settings: JSON.parse(process.env.SETTINGS || '{}'), seed, displayFps },
  )
  await page.goto(pathToFileURL(name).href)
  await page.evaluate((rate) => {
    window.stepFrames(rate + 1)
    document.getElementById('controls').hidden = true
  }, displayFps)
  const results = []
  for (let i = 0; i < frames; i++) {
    const { pixelData, still } = await page.evaluate(
      ({ i, steps }) => {
        window.stepFrames(steps)
        const canvas = document.createElement('canvas')
        canvas.width = 320
        canvas.height = 180
        const context = canvas.getContext('2d')
        const screen = document.querySelector('canvas')
        context.drawImage(screen, 0, 0, 320, 180)
        const rgba = context.getImageData(0, 0, 320, 180).data
        const rgb = new Uint8Array(320 * 180 * 3)
        for (let j = 0, k = 0; j < rgba.length; j++) if (j % 4 !== 3) rgb[k++] = rgba[j]
        let raw = ''
        for (let j = 0; j < rgb.length; j += 8192)
          raw += String.fromCharCode(...rgb.subarray(j, j + 8192))
        return {
          pixelData: btoa(raw),
          still: i % 7 === 0 ? screen.toDataURL('image/jpeg', 0.97).split(',')[1] : null,
        }
      },
      { i, steps: displayFps / fps },
    )
    if (errors.length) throw Error(errors.join('\n'))
    results.push(Buffer.from(pixelData, 'base64'))
    if (still)
      await writeFile(out + '/' + String(i).padStart(3, '0') + '.jpg', Buffer.from(still, 'base64'))
  }
  await page.close()
  return Buffer.concat(results)
}

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: [
    '--enable-gpu',
    '--enable-unsafe-swiftshader',
    ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
  ],
})
try {
  const files = process.argv.slice(2)
  if (!files.length) files.push('references/eyU3bRy2x44.mp4', 'dist/index.html')
  const data = []
  for (const name of files) {
    const pixels = name.endsWith('.html')
      ? await capture(browser, name)
      : execFileSync(
          'ffmpeg',
          [
            '-v',
            'error',
            '-ss',
            '5',
            '-i',
            name,
            '-vf',
            `fps=${fps},scale=320:180`,
            '-frames:v',
            String(frames),
            '-f',
            'rawvideo',
            '-pix_fmt',
            'rgb24',
            '-',
          ],
          { maxBuffer: width * height * frames * 3 + 1000 },
        )
    if (pixels.length !== frames * width * height * 3) throw Error('Insufficient footage in ' + name)
    data.push(metrics(name, pixels))
  }
  await writeFile(out + '/comparison.json', JSON.stringify(data, null, 2))
} finally {
  await browser.close()
}
