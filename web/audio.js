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
      if (t > 0.012) samples[i] = 0.024 * diffuse * Math.exp(-t * 14)
    }
    for (const t of [0.0032, 0.0057, 0.0103, 0.0168, 0.022, 0.031, 0.045])
      samples[Math.floor((t + rand() * 0.0012) * ctx.sampleRate)] = bipolar() * 0.28 * Math.exp(-t * 32)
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
  output.connect(limiter).connect(ctx.destination)
  const activityGain = ctx.createGain()
  activityGain.connect(output)
  activityGain.connect(room)
  const channels = {}
  for (const name of ['rumble', 'crackle', 'pops']) {
    const channel = ctx.createGain()
    channel.connect(activityGain)
    channels[name] = channel
  }
  const bank = [
    Array.from({ length: 44 }, () => brokenWood(ctx, false)),
    Array.from({ length: 26 }, () => brokenWood(ctx, true)),
  ]
  let bedTime = ctx.currentTime,
    nextTick = bedTime + 0.02,
    nextSnap = bedTime + 0.48
  let activity = 1,
    popQueue = [],
    initialized = false
  function bed(time) {
    const rate = ctx.sampleRate
    const buffer = ctx.createBuffer(2, rate * 3, rate)
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c)
      let slow = 0,
        body = 0,
        air = 0,
        draft = 0
      for (let i = 0; i < data.length; i++) {
        const white = bipolar()
        slow += 0.002 * (white - slow)
        body += 0.014 * (white - body)
        air += 0.39 * (white - air)
        draft += 0.00036 * (bipolar() - draft)
        const envelope = Math.sin((Math.PI * i) / data.length)
        data[i] = envelope * ((body - slow) * 0.157 * (1 + draft * 19) + air * 0.0025)
      }
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(channels.rumble)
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
    pan.pan.value = x * 0.77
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
    nextSnap = Math.max(nextSnap, now)
    while (bedTime < until) {
      bed(bedTime)
      bedTime += 1.5
    }
    const rate = (0.42 + settings.intensity * 0.009) * (settings.scene ? 1.26 : 1)
    while (nextTick < until) {
      if (rand() < 0.06) activity = 0.17 + rand() * 1.82
      snap(nextTick, false, bipolar(), 0.004 + rand() ** 5 * 0.125)
      nextTick += 0.004 - Math.log(1 - rand()) / (rate * activity * 39)
    }
    while (nextSnap < until) {
      const x = bipolar() * 0.84
      const power = 0.17 + rand() ** 2 * 0.83
      snap(nextSnap, true, x, power * 0.85)
      if (rand() < 0.57) snap(nextSnap + 0.046 + rand() * 0.24, true, x, 0.16 * power)
      popQueue.push({ time: nextSnap, x, power })
      nextSnap += 0.24 - (Math.log(1 - rand()) * 1.74) / rate
    }
  }
  function pop() {
    let event
    while (popQueue.length && popQueue[0].time <= ctx.currentTime) event = popQueue.shift()
    return event
  }
  let previousPower = -1
  function firePower(bed, fuel) {
    const value = Math.min(1, fuel * 10 + 0.22 * bed)
    if (Math.abs(value - previousPower) < 0.01 && value !== 0) return
    if (value === previousPower) return
    previousPower = value
    activityGain.gain.setTargetAtTime(value, ctx.currentTime, 0.25)
  }
  function impact({ x, power }) {
    const now = ctx.currentTime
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
    body.connect(channels.pops)
    body.start(now)
    for (let i = 0; i < 9; i++)
      snap(now + rand() ** 2 * 0.37, i < 2, Math.max(-1, Math.min(1, x)), rand() * 0.21 * power)
  }
  return { update, schedule, pop, impact, firePower }
}
