import * as T from 'three'

// A shallow porous layer. Air enters at the front and passes between
// neighboring coals. The interior supplies heat after each gust subsides.
export function createBank(random) {
  const width = 96,
    depth = 64
  const cells = width * depth
  const data = new Uint8Array(4 * cells)
  const texture = new T.DataTexture(data, width, depth, T.RGBAFormat)
  texture.magFilter = texture.minFilter = T.LinearFilter
  let heat = new Float32Array(cells).fill(0.48),
    next = heat.slice()
  const air = new Float32Array(cells)
  const pores = Float32Array.from(air, () => 0.35 + random() * 0.65)
  const ash = Float32Array.from(pores, (p) => 0.5 - p * 0.38)
  const stress = new Float32Array(cells)
  const gusts = []
  let delay = 0,
    airflow = 0,
    lag = 0
  function fan() {
    const center = width * (0.41 + 0.18 * random())
    for (const offset of [-9, 0, 9]) {
      gusts.push({
        x: center + offset,
        y: random() * 5,
        size: 9 + random() * 4,
        strength: 1.28 + random() * 0.72,
      })
    }
  }
  function tick(draft = 0.65) {
    if (--delay <= 0) {
      delay = 3 + Math.floor(random() * 13)
      gusts.push({
        x: random() * width,
        y: random() * depth,
        size: 3 + random() * 9,
        strength: 0.35 + random() * 0.85,
      })
    }
    // Sweep backwards so incoming air is always from the previous step.
    for (let i = cells - 1; i >= 0; i--)
      air[i] = 0.83 * (i < width ? 0 : air[i - width]) + 0.08 * air[i]
    for (const g of gusts) {
      g.y += 0.46
      g.strength *= 0.953
      for (let y = Math.max(0, Math.floor(g.y - g.size)); y < Math.min(depth, g.y + g.size); y++)
        for (
          let x = Math.max(0, Math.floor(g.x - g.size));
          x < Math.min(width, g.x + g.size);
          x++
        ) {
          const r = ((x - g.x) ** 2 + (y - g.y) ** 2) / g.size ** 2
          if (r < 1) air[y * width + x] += g.strength * 0.22 * (1 - r) ** 2
        }
    }
    while (gusts.length && gusts[0].strength < 0.016) gusts.shift()
    let flow = 0
    for (let i = 0; i < cells; i++) {
      flow += Math.min(1, air[i])
      const x = i % width
      const diffusion =
        (x ? heat[i - 1] : heat[i]) +
        (x < width - 1 ? heat[i + 1] : heat[i]) +
        (i >= width ? heat[i - width] : heat[i]) +
        (i < cells - width ? heat[i + width] : heat[i]) -
        4 * heat[i]
      const target =
        0.29 +
        0.18 * pores[i] +
        0.16 * (draft - 0.65) +
        Math.min(1, air[i] * (0.48 + 0.8 * draft)) * (0.41 + 0.36 * pores[i])
      next[i] = heat[i] + 0.11 * diffusion + (target - heat[i]) * (target > heat[i] ? 0.23 : 0.064)
      const scouring = Math.min(1, Math.max(0, air[i] - 0.25))
      const deposit = 0.0016 * next[i] * (1 - ash[i])
      ash[i] += deposit - ash[i] * (0.00025 + 0.12 * scouring)
      stress[i] = Math.min(1, stress[i] * 0.992 + Math.max(0, next[i] - heat[i]) * 1.15)
      const k = 4 * i
      data[k] = data[k + 1]
      data[k + 1] = Math.round(255 * Math.min(1, next[i]))
      data[k + 2] = Math.round(255 * ash[i])
      data[k + 3] = Math.round(255 * stress[i])
    }
    ;[heat, next] = [next, heat]
    airflow = Math.min(1, (4 * flow) / cells)
    texture.needsUpdate = true
  }
  for (let i = 0; i < 150; i++) tick()
  return {
    texture,
    fan,
    get airflow() {
      return airflow
    },
    sample(x, z) {
      const col = T.MathUtils.clamp(Math.floor(width * (0.5 + x / 2.8)), 0, width - 1)
      const row = T.MathUtils.clamp(Math.floor(depth * (0.5 - z / 1.9)), 0, depth - 1)
      const i = col + row * width
      return { heat: heat[i], air: Math.min(1, air[i]), ash: ash[i], stress: stress[i] }
    },
    advance(dt, draft) {
      lag += dt
      while (lag >= 0.05) {
        tick(draft)
        lag -= 0.05
      }
      return lag / 0.05
    },
  }
}
