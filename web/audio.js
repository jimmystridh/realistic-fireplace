import { GLÖDBÄDD } from './scenes.js'
const rand = Math.random
const bipolar = () => rand() * 2 - 1

// A fracture excites short, inharmonic resonances inside the wood.
function fracture(samples, offset, rate, amplitude, big) {
  const pitch = (big ? 630 : 1780) * (0.58 + 1.62 * rand())
  const duration = (big ? 0.0038 : 0.00115) * (0.36 + rand() * 1.7)
  const size = Math.min(samples.length - offset, Math.ceil(duration * rate * 8))
  const fall = Math.exp(-1 / (duration * rate))
  let gain = amplitude,
    low = 0,
    mid = 0
  const filter = 0.25 + rand() * 0.73
  for (let i = 0; i < size; i++) {
    low += filter * (bipolar() - low)
    mid += 0.18 * (low - mid)
    samples[i + offset] += gain * (low - mid * 0.65)
    gain *= fall
  }
  for (let k = 0; k < 6; k++) {
    const freq = Math.min(rate * 0.43, pitch * (1 + k * (0.48 + rand() * 0.69)))
    const speed = (2 * Math.PI * freq) / rate
    let amp = amplitude * (0.035 + 0.068 * rand())
    const decay = Math.exp(-(1 + rand() + k * 0.22) / (duration * rate * 1.35))
    for (let i = 0; i < size; i++) {
      samples[i + offset] += Math.sin(speed * i) * amp
      amp *= decay
    }
  }
}

function brokenWood(ctx, large) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(rate * (large ? 0.34 : 0.13)), rate)
  const data = buffer.getChannelData(0)
  const fragments = 1 + Math.floor(rand() ** 2 * (large ? 16 : 9))
  fracture(data, 0, rate, 1, large)
  for (let i = 1; i < fragments; i++) {
    const when = rand() ** 2 * (large ? 0.19 : 0.076)
    fracture(
      data,
      Math.floor(rate * when),
      rate,
      (0.07 + 0.58 * rand()) * Math.exp(-when * 12),
      rand() < 0.25,
    )
  }
  let peak = 0.001
  for (const sample of data) peak = Math.max(peak, Math.abs(sample))
  for (let i = 0; i < data.length; i++) data[i] /= peak
  return buffer
}

function reflections(ctx) {
  const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.52), ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = ir.getChannelData(channel)
    let diffuse = 0
    for (let i = 0; i < samples.length; i++) {
      const t = i / ctx.sampleRate
      diffuse += 0.32 * (bipolar() - diffuse)
      if (t > 0.012) samples[i] = 0.016 * diffuse * Math.exp(-t * 14)
    }
    for (const t of [0.0032, 0.0057, 0.0103, 0.0168, 0.022, 0.031, 0.045])
      samples[Math.floor((t + rand() * 0.0012) * ctx.sampleRate)] =
        bipolar() * 0.19 * Math.exp(-t * 32)
  }
  return ir
}

export function mixer(ctx) {
  const output = ctx.createGain(),
    room = ctx.createConvolver()
  room.normalize = false
  room.buffer = reflections(ctx)
  room.connect(output)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -9
  limiter.knee.value = 6
  limiter.ratio.value = 8
  limiter.attack.value = 0.002
  limiter.release.value = 0.13
  const rolloff = ctx.createBiquadFilter()
  rolloff.type = 'lowpass'
  rolloff.frequency.value = Math.min(ctx.sampleRate * 0.41, 12300)
  rolloff.Q.value = -2
  output.connect(rolloff).connect(limiter).connect(ctx.destination)
  const activityGain = ctx.createGain()
  activityGain.connect(output)
  activityGain.connect(room)
  const channels = {}
  const draftGain = ctx.createGain()
  for (const name of ['rumble', 'crackle', 'pops']) {
    const channel = ctx.createGain()
    channel.connect(activityGain)
    channels[name] = channel
  }
  draftGain.connect(channels.rumble)
  const emberGain = ctx.createGain()
  emberGain.gain.value = 0
  emberGain.connect(channels.rumble)
  // Let the air through the coals sit above the low chimney rumble.
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 980
  band.Q.value = 0.64
  band.connect(emberGain)
  let airflow
  const bank = [
    Array.from({ length: 44 }, () => brokenWood(ctx, false)),
    Array.from({ length: 26 }, () => brokenWood(ctx, true)),
  ]
  let bedTime = ctx.currentTime,
    nextTick = bedTime + 0.02
  let activity = 1,
    initialized = false
  function bed(time) {
    const rate = ctx.sampleRate
    const buffer = ctx.createBuffer(2, rate * 3, rate)
    const left = buffer.getChannelData(0),
      right = buffer.getChannelData(1)
    const pole = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / rate)
    const low = pole(22),
      middle = pole(77),
      upper = pole(139),
      flutter = pole(2.4)
    let slow = 0,
      body = 0,
      draft = 0,
      air = 0,
      leftAir = 0,
      rightAir = 0,
      roar = 0
    const scale = Math.sqrt(rate / 48000)
    for (let i = 0; i < left.length; i++) {
      const white = bipolar()
      slow += low * (white - slow)
      body += middle * (white - body)
      roar += upper * (body - slow - roar)
      draft += flutter * (bipolar() - draft)
      air += 0.65 * (white - air)
      const wind = scale * draft
      const rumble = roar * 0.147 * Math.max(0.2, 1 + wind * 37)
      const hiss = air * 0.00095
      leftAir += middle * (bipolar() - leftAir)
      rightAir += middle * (bipolar() - rightAir)
      const fade = scale * Math.sin((Math.PI * i) / left.length)
      left[i] = fade * (rumble + hiss + 0.013 * leftAir)
      right[i] = fade * (rumble + hiss + 0.013 * rightAir)
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(draftGain)
    source.connect(band)
    source.start(time)
  }
  function snap(time, big, x, level) {
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner()
    const buffers = bank[Number(big)]
    source.buffer = buffers[Math.floor(rand() * buffers.length)]
    source.playbackRate.value = 0.68 + rand() * 0.56
    gain.gain.value = level
    pan.pan.value = Math.max(-1, Math.min(1, x * 0.43))
    source
      .connect(gain)
      .connect(pan)
      .connect(big ? channels.pops : channels.crackle)
    source.start(time)
  }
  function update(settings) {
    const { volume, rumble, crackle, pops } = settings
    for (const [node, value] of [
      [output, volume],
      [channels.rumble, rumble],
      [channels.crackle, crackle],
      [channels.pops, pops],
    ]) {
      const gain = (value / 100) ** 1.5
      if (initialized) node.gain.setTargetAtTime(gain, ctx.currentTime, 0.028)
      else node.gain.value = gain
    }
    initialized = true
  }
  function schedule(settings, until = ctx.currentTime + 0.36) {
    const now = ctx.currentTime
    bedTime = Math.max(bedTime, now)
    nextTick = Math.max(nextTick, now)
    while (bedTime < until) {
      bed(bedTime)
      bedTime += 1.5
    }
    const ember = settings.scene === GLÖDBÄDD
    const rate = ember
      ? 0.24 + settings.draft * 0.002 + 0.65 * (airflow ?? 0)
      : (0.42 + settings.intensity * 0.009) * (settings.scene ? 1.26 : 1)
    while (nextTick < until) {
      if (rand() < 0.06) activity = 0.17 + rand() * 1.82
      snap(
        nextTick,
        false,
        bipolar(),
        ember ? 0.018 + rand() ** 4 * 0.18 : 0.0016 + rand() ** 6 * 0.096,
      )
      nextTick += 0.004 - Math.log(1 - rand()) / (rate * activity * 31)
    }
  }
  let previousPower = -1
  function firePower(bed, fuel, flow) {
    const coals = flow !== undefined
    if (flow !== airflow) {
      airflow = flow
      emberGain.gain.setTargetAtTime(coals ? 16 + 46 * flow : 0, ctx.currentTime, 0.09)
    }
    const value = Math.min(1, fuel * 10 + (coals ? 0.76 : 0.22) * bed)
    if (Math.abs(value - previousPower) < 0.01 && value !== 0) return
    if (value === previousPower) return
    previousPower = value
    activityGain.gain.setTargetAtTime(value, ctx.currentTime, 0.25)
  }
  function impact({ x, power, type, water = 0 }, now = ctx.currentTime) {
    if (type === 'snap') {
      snap(now, true, x, power * 0.85)
      if (rand() < 0.57 + water) snap(now + 0.046 + rand() * 0.24, true, x, 0.16 * power)
      for (let i = 0; i < water * 40; i++)
        snap(now + rand() ** 2 * 0.38, false, x, 0.01 + rand() * 0.048)
      return
    }
    if (type === 'break') snap(now, true, x, 0.52 * power)
    const body = ctx.createBufferSource()
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.32), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    const frequency = 92 + rand() * 74
    let low = 0
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate
      low += 0.07 * (bipolar() - low)
      data[i] =
        power *
        Math.exp(-32 * t) *
        (0.44 * low + 0.09 * Math.sin(t * frequency * 6.28) + 0.068 * Math.sin(t * frequency * 9.1))
    }
    body.buffer = buffer
    const pan = ctx.createStereoPanner()
    pan.pan.value = Math.max(-1, Math.min(1, x * 0.63))
    body.connect(pan).connect(channels.pops)
    body.start(now)
    for (let i = 0; i < 9; i++)
      snap(now + rand() ** 2 * 0.37, i < 2, Math.max(-1, Math.min(1, x)), rand() * 0.21 * power)
  }
  function plume(heat = 0.364) {
    draftGain.gain.setTargetAtTime(Math.min(1.6, 0.12 + 2.42 * heat), ctx.currentTime, 0.098)
  }
  return { update, schedule, impact, firePower, plume }
}
