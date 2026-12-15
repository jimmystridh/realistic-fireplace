import assert from 'node:assert/strict'
import { createStack, MAX_PIECES } from '../web/wood.js'
const settings = { speed: 30, intensity: 73, auto: 0 }
let seed = 321
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
function cycle(scene, auto) {
  const stack = createStack(scene, random)
  let split = false,
    refilled = false
  const fresh = stack.fuel()
  for (let i = 0; i < 60 * 90; i++) {
    stack.tick(1 / 60, { ...settings, auto })
    assert(stack.logs.size <= MAX_PIECES)
    for (const log of stack.logs) {
      if (log.fragment) split = true
      if (log.id > 4 && !log.fragment) refilled = true
      const { x, y, z } = log.body.position
      assert(Math.abs(x) < 1.6 && y > 0.11 && y < 2.5 && Math.abs(z) < 0.79, JSON.stringify({ x, y, z }))
    }
    if (i === 240) assert(stack.fuel() < fresh)
  }
  assert(split)
  assert.equal(refilled, !!auto)
  if (auto) assert(stack.fuel() > 0.01)
  else {
    assert.equal(stack.bed, 0)
    assert.equal(stack.logs.size, 0)
    assert(stack.add())
    assert(!stack.add())
    const [wood] = stack.logs
    for (let i = 0; i < 120; i++) stack.tick(1 / 60, settings)
    assert(wood.body.position.y < 0.6)
    assert(wood.temperature > 0.5)
  }
}
cycle(0, 0)
cycle(1, 1)
console.log('Log contacts, fracture, burnout, manual and automatic loading passed')
