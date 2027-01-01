import { createBank } from '../web/bank.js'
import assert from 'node:assert/strict'
import { Vec3 } from 'cannon-es'
import { createStack, MAX_PIECES, cutDepth, secondDepth, splitAngle } from '../web/wood.js'
import { MAX_CINDERS } from '../web/charcoal.js'
import { splitWood, vents, endVents } from '../web/timber.js'

function checkGeometry(log, phases) {
  const mesh = splitWood(log)
  const { position, normal, layers } = mesh.attributes
  for (const attr of Object.values(mesh.attributes)) {
    assert.equal(attr.count, position.count)
    assert(attr.array.every(Number.isFinite))
  }
  assert(mesh.index.array.every((i) => i < position.count))
  assert.equal(layers.itemSize, 3)
  const sources = vents(log, mesh)
  assert.equal(sources.length, log.zones.length)
  for (const [i, { point, zone, phase }] of sources.entries()) {
    assert.equal(zone, log.zones[i])
    assert(Math.abs(point.x / log.length + 0.5 - (i + 0.5) / sources.length) < 0.5 / sources.length)
    assert(point.y > 0 && Math.hypot(point.y, point.z) < 1.5 * log.radius)
    if (log.fragment) {
      assert(Math.abs(phases.get(zone) - phase) < 1e-8, 'a fracture must preserve the flame source')
    } else phases.set(zone, phase)
  }
  let roots = 0,
    tips = 0
  for (let i = 0; i < layers.count; i++) {
    const lift = layers.getZ(i)
    if (lift > 0) tips++
    if (lift < 0) roots++
    if (lift !== 0) {
      assert.equal(layers.getY(i), 0)
      assert(Math.abs(mesh.attributes.grainPoint.getX(i)) <= log.length / 2 + 1e-6)
    }
  }
  assert(roots > 0 && tips > 0, 'raised fibers need anchors and lifted tips')
  const ends = endVents(log, mesh)
  assert.deepEqual(
    ends.map(({ sign }) => sign),
    [-1, 1],
  )
  for (const { sign: side, point, zone } of ends) {
    assert.equal(zone, side < 0 ? log.zones[0] : log.zones.at(-1))
    const torn = Math.abs(log.offset + (side * log.length) / 2) < log.originalLength / 2 - 1e-5
    let outward = 0
    let anchored = false
    for (let i = 0; i < position.count; i++) {
      if (layers.getY(i) !== side * (torn ? 2 : 1)) continue
      if (normal.getX(i) * side > 0) outward++
      if (
        position.getX(i) === point.x &&
        position.getY(i) === point.y &&
        position.getZ(i) === point.z
      )
        anchored = true
    }
    assert(outward > 0, 'each end needs an outward-facing cap')
    assert(anchored, 'end vent must lie on its cut surface')
  }
  for (const [i, shape] of log.body.shapes.entries()) {
    for (const [angle, depth] of [
      [log.face, cutDepth],
      [log.face - splitAngle, secondDepth],
    ]) {
      const distances = shape.vertices.map(({ x, y, z }) => {
        const radius = log.collider[x < 0 ? i : i + 1]
        return (y * Math.sin(angle) + z * Math.cos(angle)) / radius
      })
      assert(Math.abs(Math.max(...distances) - depth) < 1e-6)
    }
  }
  mesh.dispose()
}
const settings = { speed: 30, intensity: 73, auto: 0 }
let seed = 321
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
function cycle(scene, auto) {
  const stack = createStack(scene, random)
  const [left, right] = [...stack.logs]
    .filter((log) => log.body.position.z > 0.2 && log.body.position.y < 0.45)
    .sort((a, b) => a.body.position.x - b.body.position.x)
  const leftEnd = left.body.pointToWorldFrame(new Vec3(left.length / 2, 0, 0))
  const rightEnd = right.body.pointToWorldFrame(new Vec3(-right.length / 2, 0, 0))
  assert(rightEnd.x - leftEnd.x > 0.2, 'settled front logs must leave room for the rising flames')
  const phases = new Map()
  for (const log of stack.logs) checkGeometry(log, phases)
  let split = false,
    refilled = false
  const fresh = stack.fuel()
  const originalSections = new Set([...stack.logs].flatMap((log) => log.zones))
  let snaps = 0
  const cinders = new Map()
  let cooled = false,
    settled = false
  let remaining = fresh
  for (let i = 0; i < 60 * 90; i++) {
    const events = stack.tick(1 / 60, { ...settings, auto })
    for (const event of events) {
      assert([event.x, event.y, event.z, event.power].every(Number.isFinite))
      if (event.type === 'snap') {
        snaps++
        assert(event.water >= 0 && event.water <= 1)
      }
    }
    if (!auto) assert(stack.fuel() <= remaining + 1e-10)
    remaining = stack.fuel()
    assert(stack.logs.size <= MAX_PIECES)
    assert(stack.cinders.size <= MAX_CINDERS)
    for (const piece of stack.cinders) {
      const { x, y, z } = piece.body.position
      assert(piece.body.world && Math.abs(x) < 1.7 && Math.abs(z) < 0.79 && y > 0.1 && y < 2.5)
      const previous = cinders.get(piece)
      if (previous) {
        assert(piece.remaining < previous.remaining)
        if (piece.size < 1) cooled = true
        if (y < previous.startY - 0.02 && piece.body.velocity.length() < 0.05) settled = true
        previous.remaining = piece.remaining
      } else {
        assert(events.some((e) => e.type === 'crumble'))
        cinders.set(piece, { remaining: piece.remaining, startY: y })
      }
    }
    for (const log of stack.logs) {
      assert(log.zones.length > 0 && log.zones.length <= 16)
      if (log.fragment && !split) {
        checkGeometry(log, phases)
        assert(events.some((event) => event.type === 'break'))
        if (!auto) {
          const sections = [...stack.logs].flatMap((piece) => piece.zones)
          assert.equal(sections.length, originalSections.size)
          assert.deepEqual(new Set(sections), originalSections)
          assert(sections.every((section) => originalSections.has(section)))
        }
        split = true
      }
      if (log.id > 4 && !log.fragment) refilled = true
      const { x, y, z } = log.body.position
      if (log.carry) {
        assert.equal(log.body.world, null)
        assert(z > -0.18 && z < 2.61)
        continue
      }
      assert(log.body.world)
      assert(
        Math.abs(x) < 1.6 && y > 0.11 && y < 2.5 && Math.abs(z) < 0.79,
        JSON.stringify({ x, y, z }),
      )
    }
    if (i === 240) assert(stack.fuel() < fresh)
  }
  assert(split)
  assert(snaps > 0)
  assert.equal(refilled, !!auto)
  if (auto) assert(stack.fuel() > 0.01)
  else {
    assert.equal(cinders.size, originalSections.size)
    assert(cooled && settled)
    assert.equal(stack.cinders.size, 0)
    for (const { body } of cinders.keys()) assert.equal(body.world, null)
    assert.equal(stack.bed, 0)
    assert.equal(stack.logs.size, 0)
    assert(stack.add())
    assert(!stack.add())
    const [wood] = stack.logs
    assert(wood.carry && wood.body.position.z > 2)
    const wet = wood.zones.map((z) => z.water)
    for (let i = 0; i < 120; i++) stack.tick(1 / 60, settings)
    assert(!wood.carry && wood.body.world)
    assert(wood.zones.every((z, i) => z.water < wet[i]))
    assert(new Set(wood.zones.map((z) => z.fuel)).size > 1)
    assert(wood.body.position.y < 0.6)
    assert(wood.temperature > 0.5)
  }
}
cycle(0, 0)
cycle(1, 1)
console.log('Log contacts, fracture, charcoal, burnout, manual and automatic loading passed')

function checkAsh() {
  const bank = createBank(() => 0.5)
  const sample = () => bank.sample(0, 0.64)
  const initial = sample()
  bank.advance(40, 0.65)
  const settled = sample()
  assert(settled.ash > initial.ash)
  bank.fan()
  bank.advance(0.75, 0.65)
  const exposed = sample()
  assert(
    exposed.ash < settled.ash && exposed.heat > settled.heat && exposed.stress > settled.stress,
  )
  bank.advance(22, 0.65)
  assert(sample().ash > exposed.ash)
}
checkAsh()

function emberBurn(interval, draft) {
  function sequence() {
    let n = 1
    return () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296
  }
  const bank = createBank(sequence())
  const stack = createStack(0, sequence(), bank)
  const controls = { speed: 1, auto: 1, draft, intensity: 73 }
  function step() {
    bank.advance(0.1, draft / 100)
    stack.tick(0.1, controls)
  }
  step()
  assert(!stack.logs.size && stack.add() && !stack.add())
  const [log] = stack.logs
  const wet = log.zones.map((z) => z.water)
  let ignition = 0
  let smoke = 0,
    flicker = 0
  for (let i = 1; i <= 1100; i++) {
    if (interval && i % interval === 0) bank.fan()
    step()
    if (!smoke && stack.stage === 'Smoking') smoke = i / 10
    if (!flicker && log.zones.some((z) => z.pilot > 0.1)) flicker = i / 10
    if (i === 50) {
      assert(!log.carry && log.body.position.y < 0.55)
      assert(log.zones.every((z, j) => z.water < wet[j] && z.flame === 0))
    }
    if (stack.flamePower > 0.2) {
      ignition = i / 10
      assert(log.zones.some((z) => z.flame < 0.1))
      break
    }
  }
  assert(ignition > 5)
  assert(
    smoke > 0 && smoke < flicker && flicker < ignition,
    JSON.stringify({ smoke, flicker, ignition }),
  )
  if (draft === 65) console.log({ interval, smoke, flicker, ignition })
  if (!interval && draft === 65) {
    controls.speed = 30
    let broken = false
    for (let i = 0; i < 1200; i++) {
      step()
      if (stack.logs.size > 1) broken = true
    }
    assert(broken && !stack.logs.size && !stack.cinders.size)
    assert(stack.bed === 1 && stack.add())
  }
  return ignition
}
const quiet = emberBurn(0, 65)
const fanned = emberBurn(40, 65)
const rapid = emberBurn(2, 65)
const low = emberBurn(0, 0)
assert(
  rapid > quiet * 0.45 && rapid < quiet * 0.8 && rapid < fanned && fanned < quiet && quiet < low,
)
console.log(
  'Glödbädd ignition in seconds, rapid, occasional, quiet and low draft',
  rapid,
  fanned,
  quiet,
  low,
)

function checkStackOnCoals() {
  let seed = 12
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const bank = createBank(random)
  const stack = createStack(0, random, bank)
  const settings = { speed: 1, auto: 1, draft: 65, intensity: 73 }
  function advance(steps) {
    for (let i = 0; i < steps; i++) {
      bank.advance(0.1, 0.65)
      stack.tick(0.1, settings)
    }
  }
  for (let i = 0; i < 3; i++) {
    assert(stack.add() && !stack.canAdd())
    advance(21)
    assert.equal(stack.logs.size, i + 1)
    assert(Math.abs(stack.fuel() - stack.capacity) < 1e-6)
  }
  const capacity = stack.capacity
  advance(900)
  assert([...stack.logs].every((log) => log.zones.some((zone) => zone.flame >= 1)))
  assert(stack.fuel() < capacity && stack.capacity === capacity)
  assert(stack.add())
  const fresh = [...stack.logs].at(-1)
  advance(180)
  assert(
    fresh.zones.some((zone) => zone.flame > 0.2),
    'a hot stack should ignite fresh wood sooner',
  )
  settings.speed = 30
  advance(1300)
  assert(!stack.logs.size && !stack.cinders.size && stack.canAdd())
  assert(stack.add() && stack.capacity < capacity)
}
checkStackOnCoals()
console.log('Stacked logs, heat transfer, combined fuel, burnout and reloading passed')
