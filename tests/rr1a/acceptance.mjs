import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Vector3 as V, Triangle } from '../../rr-1a-lab/vendor/three.module.min.js'
import { build, fixture } from '../../rr-1a-lab/road.js'
import { Driver, STEP, V0 } from '../../rr-1a-lab/sim.js'
import { overlaps, crossGate, rankKey, sphereTriangle } from '../../rr-1a-lab/contact.js'

const out = process.argv[2]
assert.ok(out, 'supply the output directory')
mkdirSync(out, { recursive: true })
function csv(name, rows) {
  const keys = Object.keys(rows[0])
  const data = rows.map((row) => keys.map((k) => row[k]).join(','))
  writeFileSync(join(out, name + '.csv'), [keys.join(','), ...data].join('\n') + '\n')
  console.log(name, rows.length)
}
const road = build(),
  fine = build({ density: 4 }),
  W = fixture.carWidth
const { S09, S10, L, R, OUT } = road.edges
const arcs = []
for (const e of [...Object.values(road.edges), road.air]) {
  const reference = fine.edges[e.id] || fine.air,
    delta = Math.abs(e.length / reference.length - 1) * 100
  assert.ok(delta < 0.2)
  if (e.arc)
    for (let i = 1; i < e.arc.length; i++) {
      assert.ok(e.arc[i] > e.arc[i - 1])
      assert.ok(Math.abs(e.toT(e.toS(i / e.arc.length)) - i / e.arc.length) < 1e-8)
    }
  arcs.push({
    edge: e.id,
    layer: e.layerId,
    from: e.gates[0],
    to: e.gates[1],
    length: e.length,
    finer: reference.length,
    percent: delta,
    intervals: e.arc ? e.arc.length - 1 : 1,
  })
}
csv('arcs', arcs)
const joins = []
for (const alternate of [false, true])
  for (const width of [0.8, 1, 1.3]) {
    const e = build({ width, alternate }).edges
    for (const branch of [e.L, e.R]) {
      const sign = branch.id === 'L' ? -1 : 1
      for (const dir of ['fork', 'merge'])
        for (const q of [-0.45, 0, 0.45]) {
          const split = dir === 'fork',
            main = split ? e.S10 : e.OUT
          const u = branch.at(0).w * q
          const a = main.at(split ? main.length : 0, u + (split ? sign : -sign) * 22 * width)
          const b = branch.at(split ? 0 : branch.length, u)
          const diffW = a.p.distanceTo(b.p) / W,
            angle = (a.t.angleTo(b.t) * 180) / Math.PI
          assert.ok(diffW < 0.01 && angle < 1)
          joins.push({ alternate, width, branch: branch.id, dir, q, diffW, angle })
        }
    }
    for (const edge of Object.values(e))
      for (let i = 1; i < edge.frames.length; i++) {
        const a = edge.frames[i - 1],
          b = edge.frames[i]
        for (const rim of ['lipL', 'lipR'])
          assert.ok(b[rim].clone().sub(a[rim]).dot(a.t) > 0, 'folded ' + edge.id)
      }
  }
csv('joins', joins)
const contacts = []
for (const [factor, layers] of [
  [0.7, 0],
  [1, 0],
  [1.5, 0],
  [2, 0],
  [1, 2],
])
  for (const lane of [-1, 1])
    for (let trial = 0; trial < 10; trial++) {
      const d = new Driver(road)
      d.reset('S09', S09.length, V0 * factor)
      d.u = lane * (trial + 3)
      for (let i = 0; i < layers; i++) d.surge(1.4)
      d.launch()
      for (let j = 0; j < 1200 && d.air; j++) d.step({ gas: true })
      assert.deepEqual(d.gates, ['launch/S09', 'land/S10'])
      const [a, b] = d.events
      const tangent = Math.sqrt(b.impactSpeed ** 2 - b.normalSpeed ** 2)
      assert.ok(b.error < 1e-5 && b.normalSpeed < 0 && Math.abs(tangent - b.v) < 1e-6)
      assert.equal(d.rescues, 0)
      for (let i = 0; i < 120; i++) d.step({ gas: true })
      assert.equal(d.events.filter((e) => e.type === 'land').length, 1)
      contacts.push({
        factor,
        layers,
        lane,
        trial,
        u: a.u,
        launchV: a.v,
        flight: b.time - a.time,
        firstWheel: b.wheel,
        contactS: b.s,
        landU: b.u,
        worldX: b.world[0],
        worldY: b.world[1],
        worldZ: b.world[2],
        impactV: b.impactSpeed,
        inwardV: b.normalSpeed,
        tangentV: b.v,
        gap: b.error,
        pitch: b.pitch,
        roll: b.roll,
        yaw: b.yaw,
        layer: d.edge.layerId,
        gates: d.gates.join('|'),
      })
    }
csv('safe-window', contacts)
const tri = new Triangle(new V(-2, 0, 2), new V(2, 0, 2), new V(-2, 0, -2))
assert.ok(sphereTriangle(new V(-2.4, 15, 1), new V(0, -30, 0), 0.54, tri))
assert.ok(!sphereTriangle(new V(-2.4, -15, 1), new V(0, 30, 0), 0.54, tri))
const missed = []
for (let n = 0; n < 10; n++) {
  const d = new Driver(road)
  while (!d.rescues && d.time < 12)
    d.step({ gas: true, dir: d.air && d.time > 3.5 + 0.06 * n ? (n % 2 ? 1 : -1) : 0 })
  assert.ok(d.recovery)
  while (d.recovery && d.time < 20) d.step({})
  assert.equal(d.gates.length, 0)
  assert.equal(d.s, fixture.flight.rescueStation)
  while (!d.finished && d.time < 62) d.step({ gas: true })
  assert.ok(d.validFinish && d.rescues === 1)
  const count = (type) => d.events.filter((e) => e.type === type).length
  assert.equal(count('launch'), 2)
  for (const type of ['land', 'miss', 'rescued', 'fork', 'merge', 'finish']) assert.equal(count(type), 1)
  const [launch, miss, recover, retry, land] = d.events
  missed.push({
    n,
    launch: launch.time,
    miss: miss.time,
    x: miss.world[0],
    height: miss.height,
    rescued: recover.time,
    safeS: recover.s,
    retry: retry.time,
    landing: land.time,
    finish: d.time,
    gates: d.gates.join('|'),
  })
}
csv('rescue', missed)
const probes = []
function kart(e, s, u = 0) {
  return { ...e.at(s, u), id: e.id, radius: W / 2, height: 3.1 }
}
for (let i = 0; i < 10; i++) {
  const x = -462 + (i - 4.5) * 0.43
  const cast = (e) => e.sweep(new V(x, 130, 135), new V(x, -100, 135))
  const a = cast(L),
    b = cast(R)
  const top = kart(L, a.s, a.u),
    bottom = kart(R, b.s, b.u)
  const coin = { ...bottom, radius: 0.58, height: 1 }
  const shared = kart(OUT, 0.1, -22 + i * 0.1)
  const prior = kart(R, R.length - 0.1, i * 0.1)
  const history = []
  const reverse = crossGate(history, 'launch', 'S09', 1, -1)
  assert.ok(!reverse && history.length === 0)
  assert.ok(crossGate(history, 'launch', 'S09', -1, 0.4))
  assert.ok(!crossGate(history, 'launch', 'S09', -1, 0.4))
  assert.ok(!crossGate(history, 'finish', 'OUT', -1, 0.4))
  assert.ok(!overlaps(road, top, bottom) && !overlaps(road, top, coin) && overlaps(road, bottom, coin))
  assert.ok(overlaps(road, prior, shared))
  assert.ok(!overlaps(road, prior, kart(OUT, 0.1, 22)))
  probes.push({
    i,
    x,
    gap: a.p.y - b.p.y,
    upperHit: overlaps(road, top, bottom),
    wrongCoin: overlaps(road, top, coin),
    ownCoin: overlaps(road, bottom, coin),
    merge: overlaps(road, prior, shared),
    reverse,
    gateCount: history.length,
  })
}
csv('probes', probes)
const timing = []
for (const side of [-1, 1]) {
  let original
  for (const hz of [30, 60, 120]) {
    const d = new Driver(road)
    let prev = [0, 0]
    for (let frame = 0; frame < hz * 50 && !d.finished; frame++) {
      const t = frame / hz
      const dir = t >= 14.4 && t < 14.9 ? -1 : t >= 27.3 && t < (side < 0 ? 28.3 : 28.1) ? side : 0
      for (let i = 0; i < 120 / hz && !d.finished; i++) {
        d.step({ gas: true, dir }, STEP)
        const k = rankKey(d)
        assert.ok(k[0] > prev[0] || (k[0] === prev[0] && k[1] + 1e-8 >= prev[1]))
        prev = k
      }
    }
    assert.ok(d.validFinish && !d.rescues && d.branch === (side === -1 ? 'L' : 'R'))
    if (original) assert.deepEqual(d.events, original)
    original = d.events
    timing.push({
      hz,
      route: d.branch,
      time: d.time,
      distance: d.travel,
      events: d.events.map((e) => e.type).join('|'),
      gates: d.gates.join('|'),
    })
  }
}
csv('cadence', timing)
const crest = new Driver(road)
crest.reset('S10', 200, 160)
crest.u = 0
crest.surge(1.7)
while (crest.time < 2.6 && !crest.failed) crest.step({ gas: true })
const off = crest.events.find((e) => e.type === 'crest'),
  on = crest.events.find((e) => e.type === 'rejoin')
assert.ok(on && off && on.time - off.time > 0.1 && on.s > off.s && on.id === off.id)
writeFileSync(join(out, 'crest.json'), JSON.stringify(crest.events, null, 2))
console.log('Crest release duration', on.time - off.time)
