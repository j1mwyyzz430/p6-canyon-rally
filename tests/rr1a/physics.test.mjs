import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 as V } from '../../rr-1a-lab/vendor/three.module.min.js'
import { build, D } from '../../rr-1a-lab/road.js'
import { Driver, chase, STEP } from '../../rr-1a-lab/sim.js'

const road = build()
const { S09, S10, L, R, OUT } = road.edges
const near = (actual, want, eps = 1e-6) => assert.ok(Math.abs(actual - want) < eps, actual + ' != ' + want)
test('unknown measurements stay null when fixture parameters change', () => {
  const changed = build({ height: 1.26, width: 0.9, bank: 0.5 })
  assert.ok(changed.edges.S10.length > S10.length)
  near(changed.edges.L.at(0).w, 18.9)
  assert.ok(Object.values(D).every((x) => x === null))
})
test('arc-length LUT and surface frames at centre and shoulders', () => {
  for (const e of Object.values(road.edges)) {
    let chord = 0
    for (let i = 1; i < e.frames.length; i++) {
      const a = e.frames[i - 1],
        b = e.frames[i]
      chord += b.p.distanceTo(a.p)
      assert.ok(b.up.dot(a.up) > 0.998)
      near(b.lipR.distanceTo(b.lipL), b.w)
      for (const u of [0, b.w * 0.45, -b.w * 0.45]) {
        const { p, r, normal, t, metric } = e.at(b.s, u)
        near(r.length(), 1)
        near(t.length(), 1)
        near(normal.length(), 1)
        near(r.dot(normal), 0)
        near(r.dot(t), 0)
        near(t.dot(normal), 0)
        assert.ok(metric > 0.4 && metric < 1.6)
        near(p.distanceTo(b.p), Math.abs(u))
      }
    }
    near(chord / e.length, 1, 0.0001)
    if (e === S10) assert.ok(chord > e.frames[0].p.distanceTo(e.frames.at(-1).p) * 1.2)
  }
})
test('separate contact surfaces above the same plan position, no underside attraction', () => {
  const down = new V(40, -80, -1680),
    high = new V(40, 120, -1680),
    mid = new V(40, 0, -1680)
  const upper = L.sweep(high, down),
    lower = R.sweep(high, down)
  assert.equal(upper.id, 'L')
  assert.equal(lower.id, 'R')
  const gap = upper.p.y - lower.p.y
  near(gap, 112, 0.08)
  console.log('crossing vertical gap', gap)
  for (let n = 0; n < 10; n++) {
    const top = high.clone()
    top.x += n * 0.1
    assert.equal(L.sweep(mid, down), null)
    assert.equal(R.sweep(top, mid), null)
    assert.equal(R.sweep(down, top), null)
    assert.equal(L.sweep(down, top), null)
  }
})
test('fork edges share join progress, positions and tangents', () => {
  for (const [side, e] of [
    [-1, L],
    [1, R],
  ]) {
    const a = S10.at(S10.length, side * 10.5),
      b = e.at(0),
      c = e.at(e.length),
      d = OUT.at(0, -side * 10.5)
    near(road.progress(e.id, 0), road.progress('S10', S10.length))
    near(road.progress(e.id, e.length), road.progress('OUT', 0))
    for (const [p, q] of [
      [a, b],
      [c, d],
    ]) {
      assert.ok(p.p.distanceTo(q.p) < 0.005)
      assert.ok(p.t.angleTo(q.t) < 0.001)
      assert.ok(p.normal.angleTo(q.normal) < 0.001)
    }
  }
})
test('UI-01 drift boost timing, stacking, independent expiry and braking', () => {
  const d = new Driver(road)
  d.reset('S10', 0, 69)
  for (let i = 0; i < 52; i++) d.control({ dir: 1, drift: true, gas: true }, STEP)
  assert.equal(d.stage, 1)
  d.control({ gas: true }, STEP)
  assert.equal(d.layers[0], 0.78)
  d.surge(2)
  const old = d.v
  d.control({ gas: true }, STEP)
  assert.ok(old < 69)
  near(d.v - old, STEP * (70 + 62))
  for (let i = 0; i < 96; i++) d.control({ gas: true }, STEP)
  assert.equal(d.layers.length, 1)
  d.control({ brake: true }, STEP)
  assert.equal(d.layers.length, 0)
})
for (const [speed, layers, gas] of [
  [52, 0, false],
  [69, 0, true],
  [69, 2, true],
  [138, 0, true],
]) {
  test('takeoff approach ' + speed + ' with ' + layers + ' extra layers', () => {
    for (let trial = 0; trial < 10; trial++) {
      const d = new Driver(road)
      d.reset('S09', S09.length - 0.01, speed)
      d.u = (trial - 5) * 1.5
      for (let i = 0; i < layers; i++) d.surge(1.4)
      for (let i = 0; i < 1200 && d.id === 'S09' && !d.failed; i++) d.step({ gas })
      assert.deepEqual(
        d.events.map((e) => e.type),
        ['launch', 'land'],
      )
      const [take, land] = d.events
      assert.ok(land.vertical < 0 && land.error < 0.06)
      if (trial === 5)
        console.log(
          'launch V',
          take.v,
          'flight',
          land.time - take.time,
          'landing s',
          land.s,
          'error',
          land.error,
        )
      assert.equal(d.id, 'S10')
    }
  })
}
test('flying wide misses, reset clears the flight and all transient state', () => {
  for (let i = 0; i < 10; i++) {
    const d = new Driver(road)
    d.reset('S09', S09.length - 0.1, 69)
    while (d.time < 8 && !d.failed) d.step({ gas: true, dir: i % 2 ? 1 : -1 })
    assert.ok(d.failed)
    assert.equal(d.events.at(-1).type, 'miss')
    d.reset()
    assert.ok(!d.failed && !d.air && !d.finished && d.events.length === 0)
  }
})
for (const dir of [-1, 1]) {
  test('three full drives via ' + (dir === -1 ? 'upper' : 'lower') + ' without pose edits', () => {
    for (const start of [23.8, 24, 24.2]) {
      const d = new Driver(road)
      let maxSpeed = 0,
        maxStack = 0,
        prev = d.pose.p,
        previousProgress = 0
      while (d.time < 60 && !d.finished && !d.failed) {
        d.step({ gas: true, dir: d.time >= start && d.time < start + 0.42 ? dir : 0 })
        const p = d.pose.p
        assert.ok(d.progress + 1e-6 >= previousProgress)
        previousProgress = d.progress
        assert.ok(p.distanceTo(prev) < 1.4)
        prev = p
        const cam = chase(d)
        near(cam.look.dot(cam.up), 0)
        maxSpeed = Math.max(d.v, maxSpeed)
        maxStack = Math.max(d.layers.length, maxStack)
      }
      assert.ok(d.finished)
      assert.deepEqual(
        d.events.filter((e) => e.type !== 'boost').map((e) => e.type),
        ['launch', 'land', 'fork', 'merge', 'finish'],
      )
      assert.equal(d.events.find((e) => e.type === 'fork').id, dir < 0 ? 'L' : 'R')
      assert.equal(maxStack, 2)
      assert.ok(maxSpeed > 110)
      assert.equal(
        new Set(d.events.filter((e) => e.pad).map((e) => e.id + '-' + e.pad)).size,
        d.events.filter((e) => e.pad).length,
      )
      if (start === 24) console.log('route', dir, 'time', d.time, 'speed', maxSpeed, 'layers', maxStack)
    }
  })
}

test('fork and merge do not bend through neighbouring shoulders', () => {
  for (const width of [0.8, 1, 1.3]) {
    const { L, R } = build({ width }).edges
    for (let s = 1; s < 110; s++) {
      const inner = (f, sign) => f.p.x + (sign * f.r.x * f.w) / 2
      assert.ok(inner(L.at(s), 1) < inner(R.at(s), -1))
      assert.ok(inner(R.at(R.length - s), 1) < inner(L.at(L.length - s), -1))
    }
  }
})
