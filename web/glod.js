import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { randomGenerator } from './hearth.js'
import surface from './glod.glsl'
import glow from './glow.glsl'

// A shallow porous layer. Air enters at the front and passes between
// neighboring coals. The interior supplies heat after each gust subsides.
export function createBank(random) {
  const width = 96,
    depth = 64
  const cells = width * depth
  const data = new Uint8Array(2 * cells)
  const texture = new T.DataTexture(data, width, depth, T.RGFormat)
  texture.magFilter = texture.minFilter = T.LinearFilter
  let heat = new Float32Array(cells).fill(0.48),
    next = heat.slice()
  const air = new Float32Array(cells)
  const pores = Float32Array.from(air, () => 0.35 + random() * 0.65)
  const gusts = []
  let delay = 0,
    lag = 0
  function fan() {
    const center = width * (0.33 + 0.34 * random())
    for (const offset of [-9, 0, 9]) {
      gusts.push({
        x: center + offset,
        y: random() * 5,
        size: 7 + random() * 5,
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
    for (let i = 0; i < cells; i++) {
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
      data[2 * i] = data[2 * i + 1]
      data[2 * i + 1] = Math.round(255 * Math.min(1, next[i]))
    }
    ;[heat, next] = [next, heat]
    texture.needsUpdate = true
  }
  for (let i = 0; i < 150; i++) tick()
  return {
    texture,
    fan,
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

function charcoal(random) {
  const pieces = []
  function chunk(x, y, z, r) {
    const cuts = r < 0.08 ? 3 : 7
    const geo = new T.BoxGeometry(2, 2, 2, cuts, cuts, cuts)
    const points = geo.attributes.position
    const seed = random()
    geo.setAttribute('seed', new T.BufferAttribute(new Float32Array(points.count).fill(seed), 1))
    const local = points.clone()
    geo.setAttribute('wood', local)
    const phase = seed * 46
    const length = r * (0.9 + random() ** 2 * 1.73)
    const height = r * (0.34 + 0.49 * random())
    const width = r * (0.54 + 0.54 * random())
    const n = 2.65 + random() * 3.5
    const gradient = (t) => Math.sign(t) * Math.abs(t) ** (n - 1)
    for (let i = 0; i < points.count; i++) {
      const a = points.getX(i),
        b = points.getY(i),
        c = points.getZ(i)
      const scale = (Math.abs(a) ** n + Math.abs(b) ** n + Math.abs(c) ** n) ** (-1 / n)
      const chip =
        scale *
        (1 +
          0.082 * Math.sin(4 * a + 2 * c + phase) * Math.cos(3 * b - phase) +
          0.048 * Math.cos(8 * c - 5 * a + phase) +
          0.14 * a * b +
          0.054 * Math.sin(13 * a + phase) * Math.cos(10 * c - 4 * b) +
          0.13 * a * Math.sin(phase))
      const u = length * a * chip,
        v = height * (b * chip + 0.16 * Math.sin(3 * a + phase)),
        w = width * (c * chip + 0.15 * a * a)
      local.setXYZ(i, u, v, w)
      geo.attributes.normal.setXYZ(
        i,
        gradient(a) / length,
        gradient(b) / height,
        gradient(c) / width,
      )
      points.setXYZ(i, u, v, w)
    }
    geo
      .rotateZ((random() - 0.5) * 1.5)
      .rotateX((random() - 0.5) * 1.9)
      .rotateY(random() * Math.PI)
    geo.computeBoundingBox()
    const { min, max } = geo.boundingBox
    const base = -0.22 + 0.18 * Math.exp(-0.8 * (z + 0.44) ** 2 - 0.18 * x * x)
    geo.translate(
      T.MathUtils.clamp(x, -2.68 - min.x, 2.68 - max.x),
      Math.min(y, base - min.y + 0.17),
      z,
    )
    pieces.push(geo)
  }
  for (let layer = 0; layer < 3; layer++) {
    const step = [0.265, 0.18, 0.273][layer]
    for (let z = -1.62; z <= 1.62; z += step)
      for (let x = -2.54; x < 2.55; x += step) {
        if (layer === 2 && random() < 0.31) continue
        const rise =
          0.065 * Math.sin(4 * x + z * 2) +
          0.04 * Math.sin(z * 6 - x) +
          0.24 * Math.exp(-0.88 * (z + 0.44) ** 2 - 0.18 * x * x)
        chunk(
          x + step * (random() - 0.5),
          layer * 0.104 - 0.145 + rise + 0.07 * random() - 0.095 * Math.max(0, z - 0.65),
          z + step * (random() - 0.5),
          step * (0.28 + 0.48 * random()),
        )
      }
  }
  for (let i = 0; i < 620; i++) {
    const x = (random() - 0.5) * 5.29
    const z = 1.27 + 0.58 * random() + 0.072 * Math.sin(4 * x)
    const r = 0.024 + 0.078 * random() ** 2
    chunk(x, -0.218 + 0.21 * (1.9 - z) + 0.34 * r, z, r)
  }
  // Small chips trail off across the ash in front of the bank.
  for (let i = 0; i < 320; i++) {
    const r = 0.009 + 0.062 * random() ** 3
    chunk((random() - 0.5) * 5.23, -0.22 + 0.25 * r, 1.65 + 0.78 * random() ** 3, r)
  }
  function slab(w, h, d, x, y, z, material = -1) {
    const geo = new T.BoxGeometry(w, h, d).translate(x, y, z)
    const points = geo.attributes.position
    geo.setAttribute(
      'seed',
      new T.BufferAttribute(new Float32Array(points.count).fill(material), 1),
    )
    geo.setAttribute('wood', points.clone())
    pieces.push(geo)
  }
  slab(6, 0.2, 4.65, 0, -0.32, 0.225)
  slab(6, 5, 0.2, 0, 2.25, -1.96)
  for (const sign of [-1, 1]) {
    slab(0.55, 5, 4.55, sign * 2.96, 2.25, 0.25)
    slab(1.6, 5, 0.25, sign * 3.48, 2.2, 2.5, -2)
    slab(0.078, 5, 0.095, sign * 2.702, 2.2, 2.65, -2)
  }
  slab(7, 0.47, 0.72, 0, -0.415, 2.78, -2)
  slab(7, 0.047, 0.046, 0, -0.173, 2.51, -2)
  slab(7, 0.028, 0.052, 0, -0.198, 3.14, -2)
  return mergeGeometries(pieces)
}

export function createGlod(renderer, grain, pass) {
  const bank = createBank(Math.random)
  const camera = new T.PerspectiveCamera(20, 1, 0.1, 18)
  camera.position.set(0.06, 2.06, 10.1)
  camera.lookAt(0, 0.5, 0)
  const bed = new T.Mesh(
    charcoal(randomGenerator(678)),
    new T.ShaderMaterial({
      uniforms: { grain: { value: grain } },
      vertexShader: `
    attribute float seed;
    attribute vec3 wood;
    varying float id;
    varying vec3 p,q,slope;
    void main(){
      p=position;q=wood;id=seed;slope=normal;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
      fragmentShader: surface,
    }),
  )
  const relief = new T.WebGLRenderTarget(1, 1)
  const lit = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipMapLinearFilter,
  })
  const params = {
    relief: { value: relief.texture },
    heat: { value: bank.texture },
    lit: { value: lit.texture },
    blend: { value: 0 },
    draft: { value: 0 },
    exposure: { value: 1 },
  }
  const shade = pass('#define SHADE\n' + glow, params)
  const finish = pass(glow, params)
  function draw(dt, settings, w, h) {
    if (w !== relief.width || h !== relief.height) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(0.381 / Math.max(1.32, camera.aspect)))
      camera.updateProjectionMatrix()
      relief.setSize(w, h)
      lit.setSize(w, h)
      renderer.setRenderTarget(relief)
      renderer.render(bed, camera)
    }
    params.blend.value = bank.advance(dt, settings.draft / 100)
    params.draft.value = settings.draft / 100
    params.exposure.value = 0.35 + settings.brightness * 0.008
    renderer.setRenderTarget(lit)
    renderer.render(shade, camera)
    renderer.setRenderTarget(null)
    renderer.render(finish, camera)
    return { bed: 0.55 + 0.45 * params.draft.value, fuel: 0, canAdd: false, events: [] }
  }
  function dispose() {
    for (const mesh of [bed, shade, finish]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    bank.texture.dispose()
    relief.dispose()
    lit.dispose()
  }
  return { draw, fan: bank.fan, dispose }
}
