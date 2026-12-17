import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 as V } from '../../rr-1a-lab/vendor/three.module.min.js'
import { build, D, fixture } from '../../rr-1a-lab/road.js'
import { Driver, chase, STEP, legalLanding } from '../../rr-1a-lab/sim.js'

const road = build()
const { S09, S10, L, R, OUT } = road.edges
const near = (actual, want, eps = 1e-6) => assert.ok(Math.abs(actual - want) < eps, actual + ' != ' + want)
test('unknown measurements stay null when fixture parameters change', () => {
  const changed = build({ height: 1.26, width: 0.9, bank: 0.5 })
  assert.ok(changed.edges.S10.length > S10.length)
  near(changed.edges.L.at(0).w, 39.6)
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
  const down = new V(-462, -80, 135),
    high = new V(-462, 120, 135),
    mid = new V(-462, 0, 135)
  const upper = L.sweep(high, down),
    lower = R.sweep(high, down)
  assert.equal(upper.id, 'L')
  assert.equal(lower.id, 'R')
  const gap = upper.p.y - lower.p.y
  near(gap, 94, 0.08)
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
    const a = S10.at(S10.length, side * 22),
      b = e.at(0),
      c = e.at(e.length),
      d = OUT.at(0, -side * 22)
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
      console.log(
        'case',
        JSON.stringify({
          speed,
          gas,
          layers,
          offset: take.u,
          vLaunch: take.v,
          vAtHit: land.v,
          flightTime: land.time - take.time,
          station: land.s,
          u: land.u,
          height: land.height,
          vy: land.vertical,
          contactError: land.error,
        }),
      )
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
    for (const start of [176, 171, 166]) {
      const d = new Driver(road)
      let maxSpeed = 0,
        maxStack = 0,
        prev = d.pose.p,
        previousProgress = 0
      while (d.time < 60 && !d.finished && !d.failed) {
        d.step({
          gas: true,
          dir:
            d.id === 'S10' && d.s > 600 && d.s < 632
              ? -1
              : d.id === 'S10' &&
                  S10.length - d.s <= start &&
                  S10.length - d.s > start - (dir === -1 ? 92 : 66)
                ? dir
                : 0,
        })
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
      assert.ok(d.finished && d.validFinish && d.rescues === 0)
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
      if (start === 171) console.log('route', dir, 'time', d.time, 'speed', maxSpeed, 'layers', maxStack)
    }
  })
}

test('fork and merge do not bend through neighbouring shoulders', () => {
  for (const width of [0.8, 1, 1.3]) {
    const { L, R } = build({ width }).edges
    for (let s = 1; s < 110; s++) {
      const inner = (f, sign) => f.p.x + (sign * f.r.x * f.w) / 2
      assert.ok(inner(L.at(s), 1) > inner(R.at(s), -1))
      assert.ok(inner(R.at(R.length - s), 1) > inner(L.at(L.length - s), -1))
    }
  }
})

test('adaptive steps follow angle, bank and width, keeping all knot positions', () => {
  for (const e of Object.values(road.edges)) {
    const { maxAngleDeg, maxWidthStep, longest } = fixture.sampling
    const steps = []
    for (let i = 1; i < e.frames.length; i++) {
      const a = e.frames[i - 1],
        b = e.frames[i]
      assert.ok(b.s > a.s && b.s - a.s <= longest)
      assert.ok(Math.abs(b.w - a.w) <= maxWidthStep)
      assert.ok(((a.t.angleTo(b.t) + Math.abs(a.bank - b.bank)) * 180) / Math.PI <= maxAngleDeg)
      steps.push(b.s - a.s)
    }
    for (const xyz of fixture.geometry[e.id])
      assert.ok(e.frames.some((f) => f.p.distanceTo(new V(...xyz)) < 1e-6))
    console.log(e.id, 'sections', e.frames.length, 'step', Math.min(...steps), Math.max(...steps))
    if (e === S10) assert.ok(Math.max(...steps) > 5 * Math.min(...steps))
  }
})
test('landing rejects wrong road, backwards, grazing approach and unsupported body', () => {
  const hit = (s, u = 0) => ({ ...S10.at(s, u), id: 'S10' })
  const f = hit(100)
  const velocity = f.t.clone().addScaledVector(f.normal, -0.45)
  assert.ok(legalLanding(road, 'S09', f, velocity))
  for (const bad of [{ ...f, id: 'L' }, hit(0.5), hit(fixture.flight.landingEnd), hit(100, f.w / 2 - 0.1)])
    assert.ok(!legalLanding(road, 'S09', bad, velocity))
  assert.ok(!legalLanding(road, 'L', f, velocity))
  for (const v of [
    f.normal,
    velocity.clone().negate(),
    f.r.clone().addScaledVector(f.normal, -0.1),
    velocity.clone().addScaledVector(f.t, -2),
  ])
    assert.ok(!legalLanding(road, 'S09', f, v))
})
test('very long downward sweeps stop at first surface without tunnelling', () => {
  for (const e of [S10, L, R])
    for (let j = 1; j <= 40; j++) {
      const f = e.at((e.length * j) / 41, ((j % 3) - 1) * 4)
      const from = f.p.clone().addScaledVector(f.normal, 50)
      const to = f.p.clone().addScaledVector(f.normal, -50)
      const hit = e.sweep(from, to)
      assert.ok(hit && hit.distance < 50.22 && hit.distance > 49.78)
      assert.ok(hit.contact.distanceTo(f.p) < 0.22)
      assert.equal(e.sweep(to, from), null)
    }
})
test('unpowered slow launch and overshoot: no artificial speed floor or cap, continuous recovery', () => {
  for (const speed of [20, 31, 42, 210, 260]) {
    const d = new Driver(road)
    d.reset('S09', S09.length - 0.01, speed)
    d.step({})
    const v = d.v
    assert.ok(d.air)
    while (d.time < 10 && !d.failed) {
      near(d.v, v)
      d.step({ gas: true })
    }
    assert.ok(d.recovery)
    const when = d.time
    const pos = d.pose.p
    let last = pos,
      maxStep = 0
    while (d.recovery && d.time < when + 5) {
      d.step({ gas: true, dir: 1 })
      maxStep = Math.max(maxStep, d.pose.p.distanceTo(last))
      last = d.pose.p
      assert.equal(d.v, 0)
      assert.equal(d.gates.length, 0)
    }
    assert.ok(maxStep < 6)
    near(d.time - when, fixture.flight.rescueSeconds, STEP + 0.00001)
    assert.equal(d.id, 'S09')
    near(d.s, fixture.flight.rescueStation)
    near(last.distanceTo(S09.at(d.s).p), 0)
    assert.deepEqual(
      d.events.map((e) => e.type),
      ['launch', 'miss', 'rescued'],
    )
    console.log('miss V', v, d.events[1].reason, 'rescue max step', maxStep)
    while (d.time < when + 16 && d.id === 'S09') d.step({ gas: true })
    assert.equal(d.id, 'S10')
    assert.deepEqual(d.gates, ['launch/S09', 'land/S10'])
  }
})
test('recovery after real input keeps the clock running and requires a fresh full gate sequence', () => {
  const d = new Driver(road)
  while (d.time < 60 && !d.finished) d.step({ gas: true, dir: d.air && !d.rescues ? 1 : 0 })
  assert.equal(d.rescues, 1)
  assert.ok(d.validFinish && d.time > 48)
  assert.deepEqual(
    d.events.filter((e) => ['land', 'merge', 'finish'].includes(e.type)).map((e) => e.type),
    ['land', 'merge', 'finish'],
  )
})
test('debug access cannot qualify and branch distance is not ranking distance', () => {
  for (const e of [S10, L, R, OUT]) {
    const d = new Driver(road)
    d.reset(e.id, 32)
    while (!d.finished && d.time < 45) d.step({ gas: true })
    assert.ok(d.finished && !d.validFinish)
  }
  assert.notEqual(L.length, R.length)
  for (let i = 0; i <= 100; i++)
    near(road.progress('L', (L.length * i) / 100), road.progress('R', (R.length * i) / 100))
})
test('steering changes trajectory through an actual bend, free rolling drifts outward', () => {
  const lateral = [-1, 0, 1].map((dir) => {
    const d = new Driver(road)
    d.reset('S10', 690, 69)
    for (let i = 0; i < 108; i++) d.step({ gas: true, dir: i < 36 ? dir : 0 })
    return d.u
  })
  console.log('Steered left, released, steered right offsets', lateral)
  assert.ok(lateral[0] < lateral[1] - 5 && lateral[2] > lateral[1] + 5 && Math.abs(lateral[1]) > 1)
})
