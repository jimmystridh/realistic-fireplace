import * as T from 'three'
import { splitAngle, cutDepth, secondDepth } from './wood.js'

function splinters(seed, originalLength, offset, length, sides, rows) {
  let state = Math.floor(seed * 4294967296)
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const strips = []
  for (let i = 0; i < originalLength * 168; i++) {
    const root = (random() - 0.5) * originalLength - offset
    const side = Math.floor(random() * sides)
    const direction = random() < 0.5 ? -1 : 1
    const reach = 0.035 + 0.17 * random() ** 2
    const width = 0.34 + 2.4 * random() ** 2
    const lift = 0.004 + 0.027 * random() ** 2
    const twist = (random() - 0.5) * 1.8
    if (Math.abs(root) > length / 2) continue
    const start = Math.round((root / length + 0.5) * rows)
    const end = Math.min(rows, Math.max(0, start + direction * Math.round((reach * rows) / length)))
    if (Math.abs(start - end) >= 4) strips.push({ start, end, side, width, lift, twist })
  }
  return strips
}

// Slice a wandering trunk with two split planes. Keep the parent coordinates
// through a fracture so that knots and grain continue across both halves.
export function splitWood({ length, radius, seed, offset, originalLength = length, face }) {
  const sides = 128
  const rows = Math.ceil(length * 139)
  const rings = 18
  const strips = splinters(seed, originalLength, offset, length, sides, rows)
  const vertices = (rows + 1 + 2 * (rings + 1)) * sides + strips.length * 15
  const position = new Float32Array(vertices * 3)
  const grain = new Float32Array(vertices * 3)
  const layers = new Float32Array(vertices * 3)
  const IndexArray = vertices > 65535 ? Uint32Array : Uint16Array
  const index = new IndexArray((rows + 2 * rings - 1) * sides * 6 + strips.length * 78)
  let cursor = 0
  const phase = seed * Math.PI * 2
  let next = 0
  function loop(row, cap = 0, ring = rings) {
    const first = next
    const x = (row / rows - 0.5) * length
    const u = offset + x
    const distanceToEnd = (Math.min(row, rows - row) * length) / rows
    const end = Math.exp(-distanceToEnd / 0.059)
    const twist = face + 0.12 * Math.sin(2.2 * u + phase) + 0.055 * Math.sin(6 * u + phase)
    const width =
      radius * (1 + 0.049 * Math.sin(4.3 * u + phase) + 0.057 * Math.cos(1.7 * u + phase * 2))
    const y0 = 0.015 * Math.sin(3.2 * u + phase) + 0.009 * Math.sin(7.7 * u + phase)
    const z0 = 0.012 * Math.cos(2.5 * u + phase)
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides
      const ca = Math.cos(a),
        sa = Math.sin(a)
      const trunk =
        1.09 +
        0.046 * Math.cos(5 * a + 2.7 * u + phase) +
        0.047 * Math.sin(3 * a + phase) +
        0.028 * Math.sin(9 * a + u)
      const cut = (cutDepth + 0.055 * Math.sin(u * 3 + phase)) / Math.max(0.1, Math.cos(a - twist))
      const second =
        (secondDepth + 0.05 * Math.sin(u * 4 - phase)) / Math.max(0.1, Math.cos(a - twist + splitAngle))
      const r = Math.min(trunk, cut, second) * width
      const bark = Math.min(1, Math.max(0, 13 * (Math.min(cut, second) - trunk) + 0.5))
      const fraction = ring / rings
      const y = sa * r * fraction,
        z = ca * r * fraction
      const splinter =
        Math.sin(93 * y + phase + Math.sin(44 * z)) * 0.51 +
        Math.sin(166 * z + 58 * y) * 0.31 +
        Math.sin(47 * z + phase) * 0.7
      const sign = row < rows / 2 ? -1 : 1
      const torn = Math.abs(offset + sign * length * 0.5) < originalLength * 0.5 - 1e-5
      const check = (torn ? 0.043 : 0.014) * splinter
      const chip =
        Math.min(0.09, 0.18 * length) *
        (1 + 0.53 * Math.cos(7 * a + phase) + 0.39 * Math.sin(17 * a + 2 * phase))
      const bevel = Math.max(0, (fraction - 0.84) / 0.16)
      const tip = 0.13 * y + 0.21 * z + check - sign * chip * bevel * 0.22
      const taper = 1 - end * (0.055 + 0.039 * Math.cos(4 * a + phase))
      const k = next++
      position[3 * k] = x + Math.exp(-distanceToEnd / 0.13) * tip
      position[3 * k + 1] = y0 + y * taper
      position[3 * k + 2] = z0 + z * taper
      grain[3 * k] = x
      grain[3 * k + 1] = y
      grain[3 * k + 2] = z
      layers[3 * k] = bark * fraction ** 12
      layers[3 * k + 1] = torn ? cap * 2 : cap
    }
    return first
  }
  function connect(previous, current, reverse, center = false, size = sides) {
    for (let i = 0; i < size; i++) {
      const j = (i + 1) % size
      const a = previous + i,
        b = current + i,
        c = current + j,
        d = previous + j
      index[cursor++] = a
      index[cursor++] = reverse ? c : b
      index[cursor++] = reverse ? b : c
      if (center) continue
      index[cursor++] = a
      index[cursor++] = reverse ? d : c
      index[cursor++] = reverse ? c : d
    }
  }
  let previous = loop(0)
  for (let row = 1; row <= rows; row++) {
    const current = loop(row)
    connect(previous, current, false)
    previous = current
  }
  for (const sign of [-1, 1]) {
    const row = sign < 0 ? 0 : rows
    previous = loop(row, sign, 0)
    for (let ring = 1; ring <= rings; ring++) {
      const current = loop(row, sign, ring)
      connect(previous, current, sign > 0, ring === 1)
      previous = current
    }
  }
  // Anchor each sliver in the actual split surface, with a triangular
  // cross-section tapering to a curled tip. Use parent grain coordinates.
  for (const { start, end, side, width, lift, twist } of strips) {
    const first = next
    const reverse = end < start
    for (let step = 0; step <= 4; step++) {
      const t = step / 4
      const row = Math.round(start + (end - start) * t)
      const anchor = row * sides + side
      const bark = layers[anchor * 3]
      const rise = lift * (0.6 + 0.65 * bark) * t * t - 0.004 * (1 - t)
      for (const corner of [-1, 1, 0]) {
        const k = next++
        const u = side + sides + t * twist + corner * width * (1 - 0.88 * t * t) * (0.32 + 0.45 * bark)
        const left = row * sides + (Math.floor(u) % sides)
        const right = row * sides + ((Math.floor(u) + 1) % sides)
        const f = u - Math.floor(u)
        const height = rise + (corner === 0 ? -0.004 : 0.001 * corner) * (1 - 0.73 * t)
        for (let axis = 0; axis < 3; axis++) {
          const a = 3 * left + axis,
            b = 3 * right + axis,
            i = 3 * k + axis
          grain[i] = grain[a] + (grain[b] - grain[a]) * f
          position[i] = position[a] + (position[b] - position[a]) * f
          if (axis) position[i] += (grain[i] * height) / radius
        }
        layers[3 * k] = bark
        layers[3 * k + 2] = rise
      }
      if (step) connect(next - 6, next - 3, reverse, false, 3)
    }
    for (const cap of [first, next - 3]) {
      const flip = (cap === first) === reverse
      index[cursor++] = cap
      index[cursor++] = cap + (flip ? 2 : 1)
      index[cursor++] = cap + (flip ? 1 : 2)
    }
  }
  const geo = new T.BufferGeometry()
  geo.userData = { rows, sides, rings }
  geo.setAttribute('position', new T.BufferAttribute(position, 3))
  geo.setAttribute('grainPoint', new T.BufferAttribute(grain, 3))
  geo.setAttribute('layers', new T.BufferAttribute(layers, 3))
  geo.setIndex(new T.BufferAttribute(index, 1))
  geo.computeVertexNormals()
  return geo
}

// Keep vents on the same fibers when the log rolls or fractures.
export function vents(log, geometry) {
  const { position } = geometry.attributes
  const { rows, sides } = geometry.userData
  return log.zones.map((zone, i) => {
    const t = (i + 0.5) / log.zones.length
    const parentX = log.offset + (t - 0.5) * log.length
    const phase = 37 * log.seed + 11 * parentX
    const side = Math.round(sides * (0.25 + 0.136 * Math.sin(phase * 3.13)))
    const along = t + (0.32 * Math.sin(phase * 5.31)) / log.zones.length
    const vertex = Math.round(rows * along) * sides + side
    const point = new T.Vector3().fromBufferAttribute(position, vertex)
    return { point, zone, phase, world: new T.Vector3(), heat: 0 }
  })
}

// Anchor each end vent to a ring on its cap, including fresh fracture faces.
export function endVents(log, geometry) {
  const { position } = geometry.attributes
  const { rows, sides, rings } = geometry.userData
  return [-1, 1].map((sign, index) => {
    const zone = sign < 0 ? log.zones[0] : log.zones[log.zones.length - 1]
    const phase = 37 * log.seed + 11 * (log.offset + (sign * log.length) / 2) + sign * 3.1
    const cap = rows + 1 + index * (rings + 1)
    const ring = Math.round(rings * (0.69 + 0.17 * Math.sin(phase * 3.62)))
    const angle = Math.round(sides * (1.025 + 0.079 * Math.cos(phase * 4.9))) % sides
    const point = new T.Vector3().fromBufferAttribute(position, (cap + ring) * sides + angle)
    return { point, zone, phase, world: new T.Vector3(), heat: 0, sign, direction: new T.Vector3() }
  })
}
