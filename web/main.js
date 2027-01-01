import './style.css'
import { GLÖDBÄDD, scenes } from './scenes.js'
import { createRenderer } from './renderer.js'
import { mixer } from './audio.js'

const $ = (id) => document.getElementById(id)
const canvas = document.querySelector('canvas')
const defaults = {
  intensity: 73,
  draft: 65,
  brightness: 83,
  sparks: 48,
  volume: 86,
  rumble: 64,
  crackle: 83,
  pops: 73,
}
const settings = { ...defaults, scene: 0, speed: 1, auto: 1 }
try {
  const saved = JSON.parse(localStorage.fireplaces)
  for (const key of Object.keys(settings)) {
    if (key === 'speed' && ![1, 5, 30].includes(saved[key])) continue
    const limit = key === 'scene' ? scenes.length - 1 : key === 'auto' ? 1 : 100
    if (Number.isInteger(saved[key]) && saved[key] >= 0 && saved[key] <= limit)
      settings[key] = saved[key]
  }
} catch {}
if (location.hash === '#glodbadd') settings.scene = GLÖDBÄDD
const icons = {
  play: '<path fill="currentColor" d="M6 4v16l13-8z"/>',
  pause: '<path stroke-width="3.5" d="M8 5v14m8-14v14"/>',
  muted: '<path d="M11 4 5.7 9H2v6h3.7l5.3 5zM16 9l6 6m0-6-6 6"/>',
  sound: '<path d="M11 4 5.7 9H2v6h3.7l5.3 5zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  fan: '<path d="M2 7h12a3 3 0 1 0-3-3M4 12h15a3 3 0 1 0-3-3M2 17h11a3 3 0 1 1-3 3"/>',
  wood: '<ellipse cx="6" cy="15.5" rx="3.7" ry="5.1"/><path d="m4.5 10.8 11-6.8c4.8-2.6 8.7 6.7 4.7 9.5L8.1 19.8M12 10l5-3M13 14l4-2.4M6 15v1"/>',
  adjust:
    '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  full: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  exit: '<path d="M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5"/>',
  timer:
    '<path d="M20.8 14.4A9.2 9.2 0 0 1 9.6 3.2a9.1 9.1 0 1 0 11.2 11.2Z"/><path d="M17 3v5m-2.5-2.5h5"/>',
}
function icon(id, name, label) {
  $(id).innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + '</svg>'
  if (label) $(id).setAttribute('aria-label', label)
}
icon('play', 'pause')
icon('sound', 'muted')
for (const id of ['timer', 'adjust', 'full', 'wood', 'fan']) icon(id, id)
const compact = matchMedia('(max-width: 620px), (pointer: coarse)')
const fanLabel = document.createElement('span')
fanLabel.textContent = 'Fan coals'
$('fan').append(fanLabel)
icon('quick-add', 'wood')
const logLabel = document.createElement('span')
logLabel.textContent = 'Add log'
$('quick-add').append(logLabel)

function layoutActions() {
  if (compact.matches) $('actions').append($('fan'))
  else $('wood').before($('fan'))
  $('actions').hidden = !compact.matches || settings.scene !== GLÖDBÄDD
}
compact.addListener(layoutActions)
layoutActions()

const grateCapacity = 0.37
let reserve = -1
let ctx,
  mix,
  paused = false,
  cold = false,
  muted = true,
  dirty = true,
  sleepAt = 0
let draw,
  time = 1.86,
  quality = 768,
  woodWidth = 1920,
  maxWoodWidth = 3840,
  resizePending = false,
  last = 0,
  frames = 0,
  baseline = 0
function resize() {
  const scale = Math.min(
    devicePixelRatio,
    woodWidth / innerWidth,
    Math.max(1440, (woodWidth * 9) / 16) / innerHeight,
  )
  canvas.width = Math.round(innerWidth * scale)
  canvas.height = Math.round(innerHeight * scale)
  dirty = true
  resizePending = false
}
resize()
addEventListener('resize', resize)
canvas.addEventListener('webglcontextrestored', () => location.reload())

function animate(now) {
  if (resizePending) resize()
  if ((!paused && !cold) || dirty) {
    const dt = last ? Math.max(0, Math.min(0.1, (now - last) / 1000)) : 0
    if (!paused) time += dt
    last = now
    const state = draw(time, settings, quality)
    cold = !state.bed && !state.fuel
    if (cold) last = 0
    const percent = Math.min(100, Math.ceil((100 * state.fuel) / (state.capacity ?? grateCapacity)))
    if (percent !== reserve) {
      reserve = percent
      $('reserve').style.width = percent + '%'
      $('percent').textContent = percent + '%'
    }
    const add = $('add')
    const status = state.stage ? state.stage + ' · Wood remaining' : 'Wood remaining'
    if ($('wood-status').textContent !== status) $('wood-status').textContent = status
    const caption = state.canAdd
      ? 'Add log'
      : state.stage === 'Adding log'
        ? state.stage
        : 'Grate full'
    if (add.textContent !== caption) {
      add.textContent = caption
      logLabel.textContent = caption
    }
    if (add.getAttribute('aria-disabled') !== String(!state.canAdd)) {
      add.setAttribute('aria-disabled', !state.canAdd)
      $('quick-add').disabled = !state.canAdd
    }
    if (!paused && !muted) {
      mix?.firePower(state.bed, state.fuel * (state.flamePower ?? 1), state.airflow)
      for (const event of state.events) mix?.impact(event)
    }
    if (dirty) {
      $('status').hidden = true
      frames = 0
      baseline = now
      dirty = false
    } else if (++frames === 40) {
      const fps = 40000 / (now - baseline)
      const previousWidth = woodWidth
      if (fps < 26) {
        if (woodWidth > 1920) {
          woodWidth = woodWidth === 3840 ? 2560 : 1920
          maxWoodWidth = woodWidth
        } else quality = Math.max(384, quality - 192)
      }
      if (fps > 48) {
        quality = Math.min(1152, quality + 192)
        if (innerWidth * devicePixelRatio > woodWidth)
          woodWidth = Math.min(maxWoodWidth, quality >= 1152 ? 3840 : 2560)
      }
      resizePending = previousWidth !== woodWidth
      frames = 0
      baseline = now
    }
  }
  requestAnimationFrame(animate)
}
try {
  draw = createRenderer(canvas)
  animate(performance.now())
} catch (err) {
  $('status').textContent = 'This fire needs WebGL 2. Check hardware acceleration on this device.'
  console.error(err)
}

function audioState() {
  icon('sound', muted ? 'muted' : 'sound', muted ? 'Enable sound' : 'Mute')
  $('toggle').textContent = muted ? 'Enable sound' : 'Mute'
  if (muted || paused || document.hidden) {
    ctx?.suspend()
    return
  }
  if (!ctx) {
    ctx = new AudioContext()
    mix = mixer(ctx)
  }
  ctx.resume()
  mix.update(settings)
  if (!cold) mix.schedule(settings)
}
function toggleSound() {
  muted = !muted
  audioState()
}
$('sound').onclick = $('toggle').onclick = toggleSound
function togglePlay() {
  paused = !paused
  last = 0
  icon('play', paused ? 'play' : 'pause', paused ? 'Play' : 'Pause')
  audioState()
  reveal()
}
$('play').onclick = togglePlay
document.addEventListener('visibilitychange', () => {
  last = 0
  audioState()
})
document.addEventListener('focusin', reveal)
let samplePlume = true
setInterval(() => {
  if (ctx?.state === 'running' && !paused && !muted && !cold) {
    mix.schedule(settings)
    if (samplePlume)
      draw
        ?.samplePlume()
        .then((heat) => {
          if (heat !== undefined) mix.plume(heat)
        })
        .catch(() => {
          samplePlume = false
          mix.plume()
        })
  }
  if (sleepAt) {
    const remaining = Math.ceil((sleepAt - Date.now()) / 60000)
    $('timer').setAttribute('aria-label', 'Sleep timer · ' + remaining + ' min')
    if (remaining <= 0) {
      sleep(0)
      if (!paused) togglePlay()
      closePanel()
      document.body.classList.add('asleep')
    }
  }
}, 110)

function sync() {
  const coals = settings.scene === GLÖDBÄDD
  $('auto').hidden = coals
  $('fan').hidden = !coals
  $('actions').hidden = !compact.matches || !coals
  canvas.setAttribute('aria-label', coals ? 'Glowing charcoal bed' : 'Wood fire rendered in 3D')
  document.querySelectorAll('input').forEach((input) => {
    if (['draft', 'intensity'].includes(input.name))
      input.parentElement.hidden = input.name === 'draft' && !coals
    const value = settings[input.name]
    input.value = value
    input.style.setProperty('--value', value + '%')
    input.nextElementSibling.textContent = value
  })
  $('auto').setAttribute('aria-checked', !!settings.auto)
  document
    .querySelectorAll('[data-speed]')
    .forEach((button) =>
      button.setAttribute('aria-pressed', +button.dataset.speed === settings.speed),
    )
  $('scene').querySelector('span').textContent = scenes[settings.scene]
  document
    .querySelectorAll('#scenes button')
    .forEach((el, i) => el.setAttribute('aria-pressed', i === settings.scene))
  try {
    localStorage.fireplaces = JSON.stringify(settings)
  } catch {}
  mix?.update(settings)
  dirty = true
}
for (const [key, text] of Object.entries({
  intensity: 'Flames',
  draft: 'Draft',
  brightness: 'Brightness',
  sparks: 'Sparks',
  volume: 'Volume',
  rumble: 'Low roar',
  crackle: 'Crackle',
  pops: 'Wood pops',
})) {
  const sound = ['volume', 'rumble', 'crackle', 'pops'].includes(key)
  const label = document.createElement('label')
  label.innerHTML =
    '<span>' +
    text +
    '</span><input type="range" min="0" max="100" step="1" name="' +
    key +
    '"><output></output>'
  label.querySelector('input').oninput = (e) => {
    settings[key] = Number(e.target.value)
    if (sound && muted) toggleSound()
    sync()
  }
  $(sound ? 'layers' : 'fire').append(label)
}
function tendFire() {
  if (settings.scene === GLÖDBÄDD) {
    draw?.fan()
    if (paused) togglePlay()
    return
  }
  addLog()
}
function addLog() {
  if (!draw?.add()) return
  dirty = true
  if (paused) togglePlay()
  closePanel()
}
$('fan').onclick = tendFire
$('quick-add').onclick = addLog
$('add').onclick = addLog
$('auto').onclick = () => {
  settings.auto = 1 - settings.auto
  sync()
}
document.querySelectorAll('[data-speed]').forEach((button) => {
  button.onclick = () => {
    settings.speed = +button.dataset.speed
    sync()
  }
})
$('reset').onclick = () => {
  Object.assign(settings, defaults)
  sync()
}
document.querySelectorAll('#scenes button').forEach(
  (el, i) =>
    (el.onclick = () => {
      if (location.hash === '#glodbadd' && i !== GLÖDBÄDD) location.hash = ''
      settings.scene = i
      sync()
      closePanel()
    }),
)
sync()
function sleep(min) {
  sleepAt = min ? Date.now() + min * 60000 : 0
  $('timer').classList.toggle('active', !!min)
  $('timer').setAttribute('aria-label', 'Sleep timer')
  document
    .querySelectorAll('#sleep button')
    .forEach((el) => el.setAttribute('aria-pressed', Number(el.dataset.min) === min))
}
document.querySelectorAll('#sleep button').forEach(
  (el) =>
    (el.onclick = () => {
      sleep(Number(el.dataset.min))
      closePanel()
    }),
)
sleep(0)
$('full').hidden =
  !document.fullscreenEnabled ||
  !!window.tizen ||
  (location.protocol === 'https:' && location.hostname === 'fireplaces.local')
$('full').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen()
document.onfullscreenchange = () =>
  icon(
    'full',
    document.fullscreenElement ? 'exit' : 'full',
    document.fullscreenElement ? 'Exit full screen' : 'Full screen',
  )

let panel, opener, idle
function reveal() {
  document.body.classList.remove('asleep')
  document.body.classList.remove('idle')
  clearTimeout(idle)
  if (!paused && !panel) idle = setTimeout(hide, 5500)
}
function hide() {
  if (!panel && !paused) {
    document.body.classList.add('idle')
    document.activeElement.blur()
  }
}
function closePanel() {
  if (panel) {
    panel.hidden = true
    $('controls').classList.remove('panel-open')
    opener.setAttribute('aria-expanded', 'false')
    panel = null
    if (document.body.classList.contains('keyboard')) opener.focus()
  }
  reveal()
}
for (const button of document.querySelectorAll('[aria-controls]')) {
  button.onclick = () => {
    const same = panel && button === opener
    closePanel()
    if (same) return
    opener = button
    panel = $(button.getAttribute('aria-controls'))
    panel.hidden = false
    $('controls').classList.add('panel-open')
    opener.setAttribute('aria-expanded', 'true')
    if (document.body.classList.contains('keyboard'))
      (
        panel.querySelector('#add,[aria-pressed=true],label:not([hidden]) input') ||
        panel.querySelector('button')
      ).focus()
    reveal()
  }
}
canvas.onclick = () =>
  document.body.classList.contains('asleep')
    ? reveal()
    : panel
      ? closePanel()
      : document.body.classList.contains('idle')
        ? reveal()
        : hide()
canvas.ondblclick = () => {
  if (!$('full').hidden) $('full').click()
}
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    document.body.classList.remove('keyboard')
    reveal()
  }
})
addEventListener('pointerdown', () => document.body.classList.remove('keyboard'))
$('controls').addEventListener('click', reveal)
function back() {
  if (panel) {
    closePanel()
    return true
  }
  if (!document.body.classList.contains('idle') && !paused) {
    hide()
    return true
  }
  return false
}
window.fireplaceBack = back
document.addEventListener('keydown', (e) => {
  document.body.classList.add('keyboard')
  const key = e.key
  if (key === 'Escape' || e.keyCode === 10009 || key === 'Backspace') {
    if (back()) e.preventDefault()
    else if (window.tizen) window.tizen.application.getCurrentApplication().exit()
    return
  }
  reveal()
  if (settings.scene === GLÖDBÄDD && (key === 'a' || key === 'A') && !e.repeat) addLog()
  if ((key === 'l' || key === 'L') && !e.repeat) tendFire()
  if (key === 'm' || key === 'M') toggleSound()
  if (key === 'f' || key === 'F') {
    if (!$('full').hidden) $('full').click()
  }
  if (key === ' ' || key === 'MediaPlayPause') {
    e.preventDefault()
    togglePlay()
  }
  const focus = document.activeElement
  if (key === 'Enter' && focus === document.body) {
    e.preventDefault()
    $('sound').focus()
    return
  }
  if (!key.startsWith('Arrow')) return
  e.preventDefault()
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
  const delta = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1
  if (horizontal && focus.tagName === 'INPUT') {
    focus.value = Number(focus.value) + delta * 5
    focus.dispatchEvent(new Event('input'))
    return
  }
  const items = Array.from(
    (panel || document.querySelector('nav')).querySelectorAll(
      'button:not([hidden]),label:not([hidden]) input',
    ),
  )
  const visible = items.filter((item) => !item.disabled && item.getClientRects().length)
  const index = visible.indexOf(focus)
  visible[index < 0 ? 0 : (index + delta + visible.length) % visible.length].focus()
})
reveal()
