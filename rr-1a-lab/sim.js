import { Vector3 as V, Quaternion } from './vendor/three.module.min.js'
import { Y, clamp, fixture } from './road.js'
export const STEP = 1 / 120
export const segment = (id) => (id === 'S09' || id === 'S10' ? id : 'S11')
const { flight, body, boost } = fixture
export const pads = (edge) => (boost[edge.id] || []).map((k) => (k < 0 ? edge.length + k : k))
const HALF = body.halfWidth
// Validate both the contact and the projected footprint on the receiver.
// A sweep against an unrelated road, including its underside, cannot count.
export function legalLanding(road, fromId, hit, velocity) {
  if (!hit || fromId !== 'S09' || !road.next[fromId].includes(hit.id)) return false
  if (velocity.dot(hit.normal) >= 0) return false
  const along = velocity.dot(hit.t),
    across = velocity.dot(hit.r)
  const norm = Math.hypot(along, across)
  if (norm === 0 || along / norm < flight.minForwardDot) return false
  const w = (HALF * along + body.halfLength * Math.abs(across)) / norm
  const length = (body.halfLength * along + HALF * Math.abs(across)) / norm
  if (hit.s - length < flight.landingStart || hit.s + length > flight.landingEnd) return false
  return [-length, length].every((ds) => Math.abs(hit.u) + w <= road.edges[hit.id].at(hit.s + ds).w / 2)
}
export class Driver {
  constructor(road) {
    this.road = road
    this.reset()
  }
  reset(id = 'S09', s = 14, v = 0) {
    Object.assign(this, {
      id,
      s,
      v,
      u: 0,
      angle: 0,
      yaw: 0,
      layers: [],
      sliding: false,
      drift: 0,
      side: 0,
      stage: 0,
      air: null,
      time: 0,
      finished: false,
      recovery: null,
      rescues: 0,
      fromStart: id === 'S09' && s === 14 && v === 0,
      gates: [],
      branch: null,
      validFinish: false,
      events: [],
      punch: 0,
      travel: 0,
      barrier: false,
    })
  }
  get failed() {
    return !!this.recovery
  }
  get edge() {
    return this.road.edges[this.id]
  }
  get progress() {
    if (this.recovery) return this.recovery.progress
    if (this.air) {
      const lip = this.edge.frames.at(-1).p
      const axis = this.road.edges.S10.frames[0].p.clone().sub(lip).normalize()
      return this.edge.length + clamp(this.air.pos.clone().sub(lip).dot(axis), 0, this.road.airLength)
    }
    return this.road.progress(this.id, this.s)
  }
  get pose() {
    if (this.recovery) {
      const { pos } = this.recovery
      return {
        p: pos.clone(),
        t: new V(0, 0, -1),
        normal: Y.clone(),
        r: new V(1, 0, 0),
        bank: 0,
        w: 0,
        u: pos.x,
      }
    }
    if (!this.air) return this.edge.at(this.s, this.u)
    const { pos, vertical, forward, r } = this.air
    const t = forward.clone().multiplyScalar(this.v).addScaledVector(Y, vertical).normalize()
    return { p: pos.clone(), t, r, normal: r.clone().cross(t), bank: 0, w: 0, u: pos.x }
  }
  log(type, other = {}) {
    if (['launch', 'land', 'fork', 'merge', 'finish'].includes(type)) {
      if (type === 'fork') this.branch = this.id
      this.gates.push(type + '/' + this.id)
      if (type === 'finish')
        this.validFinish =
          this.fromStart &&
          ['L', 'R'].includes(this.branch) &&
          this.gates.join(',') === 'launch/S09,land/S10,fork/' + this.branch + ',merge/OUT,finish/OUT'
    }
    this.events.push({ type, id: this.id, time: this.time, v: this.v, s: this.s, u: this.u, ...other })
  }
  surge(seconds) {
    this.layers.push(seconds)
    this.punch = 1
  }
  // UI-01 local driving subset. Keep boost lifetimes independent and avoid
  // overwriting speed to force a match to the timing of a reference clip.
  control({ gas = false, brake = false, dir = 0, drift = false }, dt) {
    const air = !!this.air
    brake = brake && !air
    if (brake) this.layers = []
    this.layers = this.layers.map((x) => x - dt).filter((x) => x > 0)
    this.punch = Math.max(0, this.punch - 3 * dt)
    if (!this.sliding && drift && !brake && gas && !air && Math.abs(dir) > 0.24 && this.v > 17) {
      this.sliding = true
      this.side = Math.sign(dir)
    }
    if (this.sliding) {
      if (!drift || brake || !gas || air || this.v < 13) {
        if (!drift && !brake && gas && !air && this.stage) this.surge([0, 0.78, 1.42, 2.15][this.stage])
        this.drift = this.stage = 0
        this.sliding = false
      } else {
        this.drift += dt
        this.stage = this.drift >= 1.26 ? 3 : this.drift >= 0.78 ? 2 : this.drift >= 0.34 ? 1 : 0
      }
    }
    const pace = 69
    if (brake) this.v = Math.max(0, this.v - dt * (116 + this.v * 0.72))
    else if (this.layers.length)
      this.v +=
        dt * ((this.v < pace ? 70 : 0) + (this.layers.length * 31) / (1 + Math.max(0, this.v - 105) / 55))
    // No drive wheel traction in free flight. Keep launch momentum when boosts expire.
    else if (!air)
      this.v = clamp(
        this.v + dt * (gas ? 42 : -20),
        0,
        Math.max(this.sliding ? 66 : pace, this.v - dt * (this.sliding ? 22 : 80)),
      )
    const lateral =
      (this.sliding ? this.side * 3.6 + dir * 8.4 : dir * (air ? 26 : brake ? 14 : 24)) *
      (1 + Math.max(0, this.v - 145) / 180)
    const target = clamp(Math.asin(clamp(lateral / Math.max(32, this.v), -0.55, 0.55)), -0.46, 0.46)
    this.angle += (target - this.angle) * (1 - Math.exp(-dt * (this.sliding ? 6.8 : dir ? 11 : 16)))
    this.yaw +=
      ((this.sliding ? this.side * 0.51 + 0.14 * dir : 0) - this.yaw) *
      (1 - Math.exp(-dt * (this.sliding ? 10 : 8)))
  }
  launch() {
    const f = this.pose
    const forward = f.t.clone().setY(0)
    const r = forward.clone().cross(Y).normalize()
    this.air = { pos: f.p, vertical: this.v * f.t.y * Math.cos(this.angle), forward, r }
    this.log('launch', { height: f.p.y })
  }
  fly(dt) {
    const a = this.air,
      prev = a.pos.clone(),
      g = this.road.cfg.gravity
    a.pos.addScaledVector(a.r, Math.sin(this.angle) * this.v * dt)
    a.pos.addScaledVector(a.forward, Math.cos(this.angle) * this.v * dt)
    a.pos.y += a.vertical * dt - 0.5 * g * dt * dt
    a.vertical -= g * dt
    const target = this.road.edges[this.road.next[this.id][0]]
    const hit = target.sweep(prev, a.pos)
    if (hit) {
      if (!legalLanding(this.road, this.id, hit, a.pos.clone().sub(prev))) {
        this.miss('footprint or approach')
        return
      }
      this.travel += hit.distance
      this.id = hit.id
      this.s = hit.s
      this.u = hit.u
      this.air = null
      this.log('land', {
        height: hit.p.y,
        vertical: a.vertical + g * dt * (1 - hit.fraction),
        error: hit.contact.distanceTo(hit.p),
      })
      this.advance(dt * (1 - hit.fraction))
    } else {
      this.travel += prev.distanceTo(a.pos)
      if (a.pos.y < flight.missHeight) this.miss('below deck')
      else if (a.pos.z < this.road.receiver.min.z) this.miss('past receiver')
    }
  }
  miss(reason) {
    const pos = this.air.pos.clone()
    this.log('miss', { reason, world: pos.toArray(), height: pos.y })
    const progress = this.progress
    this.air = null
    const bounds = this.road.receiver
    // Move out from under the deck before lifting a missed kart.
    const path = pos.clone()
    if (pos.z <= bounds.max.z && pos.y < bounds.min.y) {
      path.x = pos.x < 0 ? Math.min(pos.x, bounds.min.x - 5) : Math.max(pos.x, bounds.max.x + 5)
    }
    this.recovery = {
      from: pos.clone(),
      pos,
      path,
      progress,
      elapsed: 0,
      to: this.road.edges.S09.at(flight.rescueStation).p,
    }
    this.v = this.angle = this.yaw = this.drift = this.stage = this.punch = 0
    this.sliding = this.barrier = false
    this.layers = []
    this.gates = []
    this.branch = null
    this.rescues++
  }
  recover(dt) {
    // A visible lift, return and descent. Do not award forward progress or
    // stop the run clock. Resume from rest before the launch, never on S10.
    const a = this.recovery
    const t = clamp((a.elapsed += dt) / flight.rescueSeconds, 0, 1)
    const ease = (x) => {
      x = clamp(x, 0, 1)
      return x * x * (3 - 2 * x)
    }
    a.pos.lerpVectors(a.from, a.path, ease(t / 0.14)).lerp(a.to, ease((t - 0.36) / 0.42))
    const top = Math.max(a.from.y, a.to.y, this.road.receiver.max.y) + flight.liftClearance
    a.pos.y = a.from.y + (top - a.from.y) * ease((t - 0.14) / 0.22) + (a.to.y - top) * ease((t - 0.78) / 0.22)
    if (t >= 1) {
      this.recovery = null
      this.id = 'S09'
      this.s = flight.rescueStation
      this.u = 0
      this.log('rescued')
    }
  }
  advance(dt) {
    const edge = this.edge,
      old = this.s
    const step = this.v * dt
    const start = edge.at(old, this.u)
    const ds = (step * Math.cos(this.angle)) / Math.max(0.25, start.metric)
    this.s = Math.min(edge.length, old + ds)
    const fraction = ds > 0 ? (this.s - old) / ds : 1
    this.travel += step * fraction
    this.u += step * Math.sin(this.angle) * fraction
    const blendIn = this.id === 'L' || this.id === 'R' ? clamp(this.s / 40, 0, 1) : 1
    const lim = edge.at(this.s).w / 2 - HALF * blendIn
    if (Math.abs(this.u) > lim) {
      this.u = clamp(this.u, -lim, lim)
      if (!this.barrier && blendIn === 1) this.log('rail')
      this.barrier = true
    } else this.barrier = false
    // Carry the incoming heading into the next contact plane. Curvature
    // creates lateral slip. Steering still acts through the UI-01 response.
    const end = edge.at(this.s, this.u)
    const incoming = start.t.applyQuaternion(new Quaternion().setFromUnitVectors(start.normal, end.normal))
    this.angle += Math.atan2(incoming.dot(end.r), incoming.dot(end.t))
    for (const pad of pads(edge)) {
      if (old < pad && this.s >= pad && Math.abs(this.u) <= lim * 0.62) {
        this.surge(boost.duration)
        this.log('boost', { pad })
      }
    }
    if (this.s < edge.length) return
    if (this.id === 'S09') this.launch()
    else if (this.id === 'OUT') {
      this.finished = true
      this.log('finish')
      return
    } else {
      const isSplit = this.id === 'S10'
      const next = this.road.next[this.id][isSplit && this.u > 0 ? 1 : 0]
      const position = this.pose.p
      this.id = next
      this.s = 0
      const local = this.edge.at(0)
      this.u = position.sub(local.p).dot(local.r)
      this.log(isSplit ? 'fork' : 'merge')
    }
    if (fraction < 1) {
      if (this.air) this.fly(dt * (1 - fraction))
      else this.advance(dt * (1 - fraction))
    }
  }
  step(input, dt = STEP) {
    if (this.finished) return
    this.time += dt
    if (this.recovery) return this.recover(dt)
    this.control(input, dt)
    if (this.air) this.fly(dt)
    else this.advance(dt)
  }
}

// Smooth the camera independently of steering, slide yaw and physical wheel contact.
export function chase(driver) {
  const { p, t, normal } = driver.pose,
    cfg = driver.road.cfg
  if (driver.recovery) return { look: new V(0, -0.28, -1).normalize(), up: new V(0, 1, -0.28).normalize() }
  const distance = clamp(driver.v * cfg.preview, 16, 68)
  let focus = driver.edge.at(driver.s + distance, driver.u).p
  const extra = driver.s + distance - driver.edge.length
  if (driver.air) {
    focus = p.clone().addScaledVector(t, distance)
    const toward = driver.road.edges.S10.at(
      Math.max(0, driver.road.edges.S10.frames[0].p.z - p.z) + 65,
      p.x * 0.4,
    ).p
    focus.lerp(toward, 0.13)
  } else if (extra > 0) {
    const next = driver.road.next[driver.id][driver.id === 'S10' && driver.u > 0 ? 1 : 0]
    if (next && driver.id !== 'S09') {
      const point = driver.edge.at(driver.edge.length, driver.u).p
      const f = driver.road.edges[next].at(0)
      focus = driver.road.edges[next].at(extra, point.sub(f.p).dot(f.r)).p
    } else focus.addScaledVector(t, extra)
  }
  const look = focus.sub(p).normalize().lerp(t, 0.45).normalize()
  const up = Y.clone().lerp(normal, driver.air ? fixture.camera.bankAir : cfg.roll)
  up.addScaledVector(look, -up.dot(look)).normalize()
  return { look, up }
}
