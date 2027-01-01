import { Body, Box, ConvexPolyhedron, Quaternion, Vec3, World } from 'cannon-es'
import { createCharcoal } from './charcoal.js'

export const gratePitch = 0.596
export const splitAngle = 1.93
export const cutDepth = 0.66
export const secondDepth = 0.72
const outer = 1.045
const start = Math.acos(cutDepth / outer)
const stop = Math.acos(secondDepth / outer)
const outline = [-splitAngle + stop, -start]
for (let i = 0; i <= 6; i++)
  outline.push(start + ((2 * Math.PI - splitAngle - stop - start) * i) / 6)

function hull(angle, left, right, half) {
  const vertices = [],
    faces = [],
    a = [],
    b = []
  for (const [i, t] of outline.entries()) {
    const y = outer * Math.sin(t + angle),
      z = outer * Math.cos(t + angle)
    vertices.push(new Vec3(-half, y * left, z * left), new Vec3(half, y * right, z * right))
    const j = (i + 1) % outline.length
    faces.push([2 * i, 2 * i + 1, 2 * j + 1, 2 * j])
    a.push(2 * i)
    b.push(2 * i + 1)
  }
  faces.push(a, b.reverse())
  return new ConvexPolyhedron({ vertices, faces })
}
const along = new Vec3(1, 0, 0)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export const MAX_PIECES = 12

export function createStack(scene, random = Math.random, embers = null) {
  const world = new World({ gravity: new Vec3(0, -9.81, 0), allowSleep: true })
  world.defaultContactMaterial.friction = 0.83
  world.defaultContactMaterial.restitution = 0.075
  world.solver.iterations = 16
  const logs = new Set()
  let serial = 0,
    elapsed = 0,
    lastLoad = -10,
    peakLoad = 0,
    bed = 1
  const charcoal = createCharcoal(world, random)
  function barrier(x, y, z, w, h, d, collisionFilterMask = -1) {
    world.addBody(
      new Body({
        mass: 0,
        collisionFilterMask,
        position: new Vec3(x, y, z),
        shape: new Box(new Vec3(w / 2, h / 2, d / 2)),
      }),
    )
  }
  barrier(0, 0.098, 0, 3.55, 0.196, 1.8, ~charcoal.charcoalGroup)
  for (const s of [-1, 1]) {
    barrier(s * 1.65, 1, 0, 0.1, 2, 2)
    barrier(0, 0.58, s * 0.745, 3.5, 1.3, 0.08)
  }
  function fit(log) {
    const { body, radius, length, zones } = log
    const mid = Math.floor(zones.length / 2)
    const radii = [zones[0], zones[mid], zones[zones.length - 1]].map((z) => radius * z.width)
    if (log.collider && radii.every((r, i) => Math.abs(log.collider[i] - r) < 0.003)) return
    while (body.shapes.length) body.removeShape(body.shapes[0])
    body.mass = 430 * Math.PI * radius ** 2 * length * log.remaining
    for (let i = 0; i < 2; i++) {
      const offset = new Vec3((i - 0.5) * length * 0.5, 0, 0)
      body.addShape(hull(log.face, radii[i], radii[i + 1], length * 0.25), offset)
    }
    body.updateMassProperties()
    log.collider = radii
    for (const other of logs) other.body.wakeUp()
    body.wakeUp()
  }
  function place(length, radius, remaining, pos, rot, source, offset = 0, inherited) {
    const seed = source?.seed ?? random()
    const zones =
      inherited ??
      Array.from({ length: Math.ceil(length / 0.16) }, (_, i) => {
        const grain = 0.5 + 0.5 * Math.sin(seed * 48 + i * 1.72)
        return {
          fuel: remaining + (1 - remaining) * (0.32 * (grain - 0.5)),
          temperature: remaining < 1 ? 0.96 : 0.045,
          flame: embers ? 0 : 1,
          smoke: 0,
          pilot: 0,
          water: remaining < 1 ? 0.03 : 0.43 + 0.34 * grain,
          grain,
        }
      })
    const body = new Body({
      mass: 1,
      position: pos,
      quaternion: rot,
      linearDamping: 0.42,
      angularDamping: 0.82,
      sleepSpeedLimit: 0.055,
      sleepTimeLimit: 0.64,
    })
    const log = {
      body,
      length,
      radius,
      remaining,
      offset,
      temperature: source?.temperature ?? (remaining < 1 ? 0.96 : 0.045),
      seed,
      face: source?.face ?? ([1.46, 2.93, 1.54, -0.74][serial] ?? seed * 5.7) + 0.37 * (seed - 0.5),
      zones,
      id: ++serial,
      collider: 0,
      fragment: !!source,
      trunk: source?.trunk ?? serial,
      originalLength: source?.originalLength ?? length,
      split: source?.fragment ? 0 : source ? 0.159 : 0.29 + 0.07 * seed,
    }
    average(log)
    fit(log)
    logs.add(log)
    world.addBody(body)
    return log
  }
  function remove(log) {
    logs.delete(log)
    world.removeBody(log.body)
    for (const other of logs) other.body.wakeUp()
  }
  function split(log, cut) {
    const { body, length, radius, remaining } = log
    const ratio = cut / log.zones.length
    remove(log)
    for (const sign of [-1, 1]) {
      const len = length * (sign < 0 ? ratio : 1 - ratio)
      const shift = sign * (length - len) * 0.5
      const axis = body.quaternion.vmult(along)
      const pos = body.position.vadd(axis.scale(shift))
      const sections = sign < 0 ? log.zones.slice(0, cut) : log.zones.slice(cut)
      const half = place(
        len,
        radius,
        remaining,
        pos,
        body.quaternion,
        log,
        log.offset + shift,
        sections,
      )
      body.getVelocityAtWorldPoint(pos, half.body.velocity)
      half.body.velocity.addScaledVector(sign * 0.064, axis, half.body.velocity)
      half.body.velocity.y += random() * 0.11
      half.body.angularVelocity.copy(body.angularVelocity)
      half.body.angularVelocity.x += random() - 0.5
      half.body.angularVelocity.y += sign * 0.31
      half.body.angularVelocity.z += sign * 0.41
    }
  }
  const rotation = (slope, yaw) => new Quaternion().setFromEuler(0, yaw, slope)
  if (!embers) {
    place(2.28, 0.212, 0.77, new Vec3(0, 0.46, -0.291), rotation(0.01, 0.023))
    place(1.01, 0.19, 0.7, new Vec3(-0.766, 0.48, 0.369), rotation(0.05, 0.28))
    place(1.285, 0.156, 0.62, new Vec3(0.671, 0.47, 0.398), rotation(-0.074, -0.265))
    place(
      scene ? 1.98 : 2.06,
      0.214,
      0.84,
      new Vec3(-0.092, 0.91, 0.06),
      rotation(-0.1, scene ? -0.14 : -0.154),
    )
    for (let i = 0; i < 118; i++) world.step(1 / 90)
  }
  function fuel() {
    let total = 0
    for (const log of logs) total += log.remaining * log.length * log.radius ** 2
    return total
  }
  function canAdd() {
    return (
      elapsed - lastLoad >= 1.8 &&
      logs.size < 8 &&
      fuel() < 0.305 &&
      ![...logs].some((log) => log.body.position.y > 1.16)
    )
  }
  function add() {
    if (!canAdd()) return false
    const length = 1.55 + random() * 0.69
    const radius = 0.177 + random() * 0.047
    const side = random() < 0.5 ? -1 : 1
    let height = 0.196
    for (const piece of logs) {
      const tilt = Math.abs(piece.body.quaternion.vmult(along).y)
      height = Math.max(
        height,
        piece.body.position.y +
          piece.length * 0.5 * tilt +
          piece.radius * Math.sqrt(piece.remaining),
      )
    }
    const log = place(length, radius, 1, new Vec3(side * 2.7, 1.3, 2.4), rotation(0, 0))
    world.removeBody(log.body)
    log.carry = {
      side,
      height: height + radius + 0.19,
      duration: 0.76 + 0.25 * random(),
      targetX: (random() - 0.5) * 0.37,
      targetZ: (random() - 0.5) * 0.35 - (embers && logs.size === 1 ? 0.19 : 0),
      slope: (random() - 0.5) * 0.18,
      yaw: (random() - 0.5) * 0.51,
    }
    peakLoad = Math.max(peakLoad, fuel())
    lastLoad = elapsed
    bed = Math.max(bed, 0.38)
    return true
  }
  function lower(log) {
    const { body, carry } = log
    const { side, height, duration, targetX, targetZ, slope, yaw } = carry
    const t = Math.min(1, (elapsed - lastLoad) / duration)
    const reach = 1 - (1 - t) ** 2
    const lift = Math.sin(t * Math.PI)
    body.position.set(
      targetX + side * 2.7 * (1 - reach),
      height + 0.21 * lift + (1.27 - height) * (1 - reach),
      targetZ + 2.42 * (1 - reach) + 0.15 * lift,
    )
    body.quaternion.copy(
      rotation(
        slope + side * (0.29 * (1 - reach) - 0.08 * lift),
        yaw - side * (0.83 * (1 - reach) + 0.25 * lift),
      ),
    )
    if (t < 1) return
    log.carry = null
    body.velocity.set(-side * 0.1, -0.6, -0.36)
    body.angularVelocity.set(random() - 0.5, side * 0.35, side * 0.23)
    body.aabbNeedsUpdate = true
    world.addBody(body)
    body.wakeUp()
  }
  function average(log) {
    let fuel = 0,
      temperature = 0
    // Char keeps some volume after the fuel has gone. A section shares
    // support with the grain on either side until the wood breaks.
    const zones = log.zones
    for (let i = 0; i < zones.length; i++) {
      const zone = zones[i]
      const neighbors = (zones[i - 1] ?? zone).fuel + (zones[i + 1] ?? zone).fuel
      zone.width = Math.sqrt(0.064 + 0.936 * (0.62 * zone.fuel + 0.19 * neighbors))
      fuel += zone.fuel
      temperature += zone.temperature
    }
    log.temperature = temperature / log.zones.length
    log.remaining = fuel / log.zones.length
  }
  function burn(log, seconds, settings) {
    const { body, zones, length } = log
    const axis = body.quaternion.vmult(along)
    const intensity = settings.intensity
    const rate =
      ((0.38 + 0.0086 * intensity) * (scene ? 1.18 : 1) * (log.fragment ? 1.58 : 1) * 0.203) /
      log.radius
    let weakest = Infinity,
      cut = 0
    const previousFlames = embers && zones.map((zone) => zone.flame)
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i]
      const transport = ((i + 0.5) / zones.length - 0.5) * length
      const p = body.position.vadd(axis.scale(transport))
      const radiant =
        bed * Math.exp(-0.72 * p.x ** 2 - 0.68 * p.z ** 2 - 1.6 * Math.max(0, p.y - 0.27))
      let nearby = 0
      for (const other of logs) {
        if (other === log || other.carry) continue
        const local = other.body.pointToLocalFrame(p)
        const end = Math.max(0, Math.abs(local.x) - other.length / 2)
        const distance = end * end + local.y ** 2 + local.z ** 2
        nearby += (0.32 * other.temperature ** 3) / (1 + 7 * distance)
      }
      const drive = clamp(0.19 + radiant + nearby, 0.1, 1.4)
      const localAir = embers?.sample(p.x, p.z)
      z.pilot = 0
      if (localAir && z.flame < 1) {
        const { heat, air } = localAir
        const gap = Math.max(0, p.y - log.radius * z.width - 0.196)
        const contact = Math.exp(-5 * gap - 0.8 * p.x * p.x)
        // The surface flashes bright, but only part of that heat reaches the wet core.
        const oxygen = 0.52 + 0.0067 * settings.draft + 0.48 * air
        const drying = contact * (0.86 + 0.19 * Math.min(1, heat)) * oxygen + 6 * nearby
        const neighbors = ((previousFlames[i - 1] ?? 0) + (previousFlames[i + 1] ?? 0)) * 0.5
        z.water *= Math.exp(-seconds * 0.055 * drying)
        const input = 0.025 * drying + 0.003 + 0.065 * neighbors
        z.temperature = clamp(
          z.temperature + seconds * (input * (1 - 0.78 * z.water) - 0.007 * z.temperature),
          0,
          1,
        )
        const pyrolysis = clamp((z.temperature - 0.49 - 0.39 * z.water) / 0.32, 0, 1)
        z.flame = pyrolysis * pyrolysis * (3 - 2 * pyrolysis)
        const vapor = clamp((z.temperature - 0.36 - 0.24 * z.water) / 0.16, 0, 1)
        const pulse = Math.sin(elapsed * 8.6 + log.seed * 32 + i * 2.7)
        z.pilot = vapor * (1 - z.flame) * clamp((pulse + air * 0.9 - 0.64) * 2, 0, 1)
      }
      if (localAir && z.flame >= 1) {
        const height = Math.max(0, p.y - 0.4)
        z.flame = 1 + 0.24 * localAir.air * Math.exp(-3 * height)
      }
      const heating = z.flame * (0.062 + 0.24 / settings.speed)
      z.water *= Math.exp(-seconds * drive * heating * 1.95)
      z.temperature = clamp(z.temperature + seconds * drive * heating * (1 - 0.64 * z.water), 0, 1)
      const warm = clamp((z.temperature - 0.12) * 4, 0, 1)
      z.smoke =
        warm *
        Math.min(1, z.water * 2.8) *
        Math.max(0, 1 - 0.9 * z.flame * z.temperature) *
        (0.24 + 0.76 * z.grain)
      const flux = (0.56 + 0.51 * drive) * (0.81 + 0.38 * z.grain) * (1 - 0.84 * z.water)
      z.fuel = Math.max(0, z.fuel - (seconds * rate * z.temperature * flux * z.flame) / 960)
      if (i >= zones.length * 0.23 && i <= zones.length * 0.77) {
        const lever = (4 * i * (zones.length - i)) / (zones.length * zones.length)
        const bending = (lever * length ** 2 * log.remaining) / 10
        const section = ((zones[i - 1].fuel + z.fuel) * 0.5) / (1 + bending)
        if (section < weakest) {
          weakest = section
          cut = i
        }
      }
    }
    average(log)
    return weakest < log.split ? cut : 0
  }
  function flamePower() {
    if (!embers) return 1
    let peak = 0
    for (const log of logs) for (const zone of log.zones) peak = Math.max(peak, zone.flame)
    return peak
  }
  function spark() {
    let source = { x: random() - 0.5, y: 0.23, z: 0.28, power: 0.48, water: 0 }
    let weight = 0
    for (const log of logs) {
      if (log.carry) continue
      for (const [i, z] of log.zones.entries()) {
        const w =
          (z.temperature ** 3 *
            (0.22 + z.grain + 3 * z.water) *
            Math.min(z.fuel * 5, 1) *
            log.length) /
          log.zones.length
        weight += w
        if (random() * weight >= w) continue
        const local = new Vec3(log.length * ((i + random()) / log.zones.length - 0.5), 0, 0)
        const point = log.body.pointToWorldFrame(local)
        const radius = log.radius * z.width
        source = {
          x: point.x,
          y: point.y + radius * 0.8,
          z: point.z + radius * 0.84,
          water: z.water,
          power: 0.49,
        }
      }
    }
    return source
  }
  let nextPop = 0.48
  function tick(dt, settings) {
    const events = []
    const seconds = dt * settings.speed
    elapsed += dt
    charcoal.cool(seconds)
    for (const log of [...logs]) {
      if (log.carry) {
        lower(log)
        continue
      }
      const p = log.body.position
      const cut = burn(log, seconds, settings)
      if (log.remaining <= 0.072) {
        charcoal.crumble(log)
        remove(log)
        events.push({ ...p, type: 'crumble', power: 0.34 })
      } else if (cut && log.length > 0.52 && logs.size < MAX_PIECES) {
        const point = log.body.pointToWorldFrame(
          new Vec3(log.length * (cut / log.zones.length - 0.5), 0, 0),
        )
        split(log, cut)
        events.push({ ...point, type: 'break', power: 0.93 })
      } else fit(log)
    }
    const supply = fuel()
    if (!logs.size) peakLoad = 0
    if ((!embers || flamePower() > 0.08) && dt > 0 && elapsed >= nextPop && supply > 0.001) {
      const pop = spark()
      const rate =
        (0.42 + (embers ? settings.draft : settings.intensity) * 0.009) *
        (scene ? 1.26 : 1) *
        (0.36 + 0.64 * Math.min(1, supply * 9))
      events.push({
        ...pop,
        type: 'snap',
        power: Math.min(1, 0.17 + random() ** 2 * 0.78 + 0.32 * pop.water),
      })
      nextPop = elapsed + 0.24 - (Math.log(1 - random()) * 1.74) / rate
    }
    bed = embers ? 1 : clamp(bed + seconds * (supply > 0.016 ? 0.012 : -0.004), 0, 1)
    if (!embers && settings.auto && supply < 0.135) add()
    for (const log of logs) {
      if (log.body.velocity.y < -0.8 && log.body.position.y < 1.8) log.falling = true
    }
    if (dt > 0) world.step(1 / 90, dt, 10)
    for (const log of logs) {
      if (log.falling && log.body.velocity.y > -0.36) {
        log.falling = false
        events.push({ ...log.body.position, power: 0.83 })
      }
    }
    return events
  }
  return {
    logs,
    cinders: charcoal.cinders,
    spark,
    add,
    canAdd,
    tick,
    fuel,
    get stage() {
      if (!embers || !logs.size) return
      if (elapsed - lastLoad < 1.8) return 'Adding log'
      if (flamePower() > 0.08) return 'Burning'
      if ([...logs].some((log) => log.zones.some((z) => z.smoke > 0.21))) return 'Smoking'
      if ([...logs].some((log) => log.temperature > 0.3)) return 'Heating'
      return 'Drying'
    },
    get capacity() {
      return embers ? peakLoad || 1 : undefined
    },
    get flamePower() {
      return flamePower()
    },
    get bed() {
      return bed
    },
  }
}
