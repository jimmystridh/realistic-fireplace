import { Body, Box, Cylinder, Quaternion, Vec3, World } from 'cannon-es'

const turn = new Quaternion().setFromEuler(0, 0, Math.PI / 2)
const along = new Vec3(1, 0, 0)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export const MAX_PIECES = 12

export function createStack(scene, random = Math.random) {
  const world = new World({ gravity: new Vec3(0, -9.81, 0), allowSleep: true })
  world.defaultContactMaterial.friction = 0.83
  world.defaultContactMaterial.restitution = 0.075
  world.solver.iterations = 16
  const logs = new Set()
  let serial = 0,
    elapsed = 0,
    lastLoad = -10,
    bed = 1
  function barrier(x, y, z, w, h, d) {
    world.addBody(
      new Body({ mass: 0, position: new Vec3(x, y, z), shape: new Box(new Vec3(w / 2, h / 2, d / 2)) }),
    )
  }
  barrier(0, 0.098, 0, 3.55, 0.196, 1.8)
  for (const s of [-1, 1]) {
    barrier(s * 1.65, 1, 0, 0.1, 2, 2)
    barrier(0, 0.58, s * 0.745, 3.5, 1.3, 0.08)
  }
  function fit(log) {
    const { body, radius, length, remaining } = log
    const r = radius * Math.sqrt(remaining)
    if (Math.abs(log.collider - r) < 0.004) return
    if (body.shapes.length) body.removeShape(body.shapes[0])
    body.mass = 430 * Math.PI * r * r * length
    body.addShape(new Cylinder(r, r, length, 9), new Vec3(), turn)
    body.updateMassProperties()
    body.wakeUp()
    log.collider = r
    for (const other of logs) other.body.wakeUp()
  }
  function place(length, radius, remaining, pos, rot, source, offset = 0) {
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
      seed: source?.seed ?? random(),
      id: ++serial,
      collider: 0,
      fragment: !!source,
      split: source?.fragment ? 0 : source ? 0.1 + 0.06 * random() : 0.32 + 0.16 * random(),
    }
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
  function split(log) {
    const { body, length, radius, remaining } = log
    const ratio = 0.37 + random() * 0.26
    remove(log)
    for (const sign of [-1, 1]) {
      const len = length * (sign < 0 ? ratio : 1 - ratio)
      const shift = sign * (length - len) * 0.5
      const axis = body.quaternion.vmult(along)
      const pos = body.position.vadd(axis.scale(shift))
      const half = place(len - 0.004, radius, remaining, pos, body.quaternion, log, log.offset + shift)
      half.body.velocity.copy(body.velocity)
      half.body.velocity.x += sign * 0.055
      half.body.velocity.y += random() * 0.11
      half.body.angularVelocity.set(random() - 0.5, sign * 0.31, sign * 0.41)
    }
  }
  const rotation = (slope, yaw) => new Quaternion().setFromEuler(0, yaw, slope)
  place(2.42, 0.235, 0.77, new Vec3(0, 0.46, -0.248), rotation(0.01, 0.023))
  place(1.11, 0.195, 0.63, new Vec3(-0.776, 0.45, 0.301), rotation(0.04, 0.23))
  place(1.25, 0.211, 0.81, new Vec3(0.771, 0.47, 0.29), rotation(0.023, -0.235))
  place(
    scene ? 2.12 : 2.27,
    0.232,
    0.84,
    new Vec3(-0.018, 0.91, 0.023),
    rotation(-0.074, scene ? -0.092 : 0.034),
  )
  for (let i = 0; i < 118; i++) world.step(1 / 90)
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
    const x = (random() - 0.5) * 0.4
    const z = (random() - 0.5) * 0.46
    const log = place(
      length,
      0.177 + random() * 0.047,
      1,
      new Vec3(x, 2.4, z),
      rotation((random() - 0.5) * 0.19, (random() - 0.5) * 0.32),
    )
    log.body.velocity.set(-0.1 * x, -0.34, -0.065)
    log.body.angularVelocity.set(random() - 0.5, 0, random() - 0.5)
    lastLoad = elapsed
    bed = Math.max(bed, 0.38)
    return true
  }
  function tick(dt, settings) {
    const events = []
    const seconds = dt * settings.speed
    elapsed += dt
    for (const log of [...logs]) {
      const p = log.body.position
      const contact = clamp(1.45 - 0.67 * p.y - 0.27 * Math.abs(p.x), 0.08, 1)
      const exposure = 0.49 + contact * 0.64
      log.temperature = clamp(log.temperature + dt * contact * (0.24 + 0.042 * settings.speed), 0, 1)
      const rate = (0.38 + (0.86 * settings.intensity) / 100) * exposure * (scene ? 1.18 : 1)
      log.remaining -=
        (seconds * rate * log.temperature * (log.fragment ? 1.66 : 1) * (0.203 / log.radius)) / 960
      if (log.remaining <= 0.015) {
        remove(log)
        events.push({ x: p.x, power: 0.45 })
      } else if (log.length > 0.52 && log.remaining < log.split && logs.size < MAX_PIECES) {
        split(log)
        events.push({ x: p.x, power: 1 })
      } else fit(log)
    }
    const supply = fuel()
    bed = clamp(bed + seconds * (supply > 0.016 ? 0.012 : -0.004), 0, 1)
    if (settings.auto && supply < 0.135) add()
    for (const log of logs) {
      if (log.body.velocity.y < -0.8 && log.body.position.y < 1.8) log.falling = true
    }
    if (dt > 0) world.step(1 / 90, dt, 10)
    for (const log of logs) {
      if (log.falling && log.body.velocity.y > -0.36) {
        log.falling = false
        events.push({ x: log.body.position.x, power: 0.83 })
      }
    }
    return events
  }
  return {
    logs,
    add,
    canAdd,
    tick,
    fuel,
    get bed() {
      return bed
    },
  }
}
