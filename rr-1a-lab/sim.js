import { Vector3 as V, Quaternion } from './vendor/three.module.min.js'
import { Y, clamp, fixture } from './road.js'
export const STEP = 1 / 120
export const segment = (id) => (id === 'S09' || id === 'S10' ? id : 'S11')
const { flight, body, boost } = fixture
export const pads = (edge) => (boost[edge.id] || []).map((k) => (k < 0 ? edge.length + k : k))
const HALF = body.halfWidth
import { crossGate, wheelsFor, sweepWheels, legalLanding } from './contact.js'
export { legalLanding } from './contact.js'
export const V0 = 69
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
      settle: new V(),
      freeAfter: 0,
      safe: { id: 'S09', s: flight.rescueStation, u: 0, gates: [] },
      lastContact: null,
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
      if (this.air.crest) return this.road.progress(this.id, this.air.projected)
      return this.edge.length + this.road.air.project(this.air.pos)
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
    if (!this.air) {
      const f = this.edge.at(this.s, this.u)
      f.p.add(this.settle)
      return f
    }
    if (this.air.crest) return { ...this.air.frame, p: this.air.pos.clone() }
    const { pos, vertical, forward, r } = this.air
    const t = forward.clone().multiplyScalar(this.v).addScaledVector(Y, vertical).normalize()
    return { p: pos.clone(), t, r, normal: r.clone().cross(t), bank: 0, w: 0, u: pos.x }
  }
  log(type, other = {}) {
    if (['launch', 'land', 'fork', 'merge', 'finish'].includes(type)) {
      const valid = crossGate(this.gates, type, this.id, other.before ?? -1, other.after ?? 0)
      if (type === 'fork') this.branch = this.id
      if (type === 'finish') this.validFinish = this.fromStart && valid && this.gates.length === 5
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
    const pace = V0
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
  launch(crest = false, crossing = { before: -1, after: 0 }) {
    const f = this.pose,
      forward = f.t.clone().setY(0),
      r = forward.clone().cross(Y).normalize()
    const velocity = f.t
      .clone()
      .multiplyScalar(Math.cos(this.angle) * this.v)
      .addScaledVector(f.r, Math.sin(this.angle) * this.v)
    this.air = {
      pos: f.p.clone(),
      vertical: velocity.y,
      forward,
      r,
      crest,
      frame: f,
      velocity,
      projected: this.s,
      wheels: wheelsFor(f, this.angle + this.yaw),
      start: this.time,
    }
    this.settle.set(0, 0, 0)
    this.log(crest ? 'crest' : 'launch', {
      ...(crest ? {} : crossing),
      height: f.p.y,
      world: f.p.toArray(),
      pitch: Math.asin(f.t.y),
      roll: Math.asin(f.r.y),
      yaw: this.angle + this.yaw,
    })
  }
  fly(dt) {
    const a = this.air,
      g = this.road.cfg.gravity
    const count = Math.max(1, Math.ceil((Math.hypot(this.v, a.vertical) * dt) / flight.maxChord))
    const h = dt / count
    for (let n = 0; n < count; n++) {
      const prev = a.pos.clone()
      if (!a.crest)
        a.velocity
          .copy(a.forward)
          .multiplyScalar(Math.cos(this.angle) * this.v)
          .addScaledVector(a.r, this.v * Math.sin(this.angle))
          .setY(a.vertical)
      a.pos.addScaledVector(a.velocity, h)
      a.pos.y -= 0.5 * g * h * h
      const target = a.crest ? this.edge : this.road.edges.S10
      const hit = sweepWheels(target, prev, a.pos, a.wheels, (c) => {
        const impact = a.velocity.clone().addScaledVector(Y, -g * h * c.fraction)
        if (a.crest) return c.s > this.s + 0.05 && Math.abs(c.u) + HALF < c.w / 2 && impact.dot(c.normal) < 0
        return legalLanding(this.road, this.id, c, impact)
      })
      if (hit) {
        const impact = a.velocity.clone().addScaledVector(Y, -g * h * hit.fraction)
        this.travel += prev.distanceTo(hit.center)
        const dot = impact.dot(hit.normal)
        const tangent = impact.clone().addScaledVector(hit.normal, -dot)
        this.v = tangent.length()
        this.angle = Math.atan2(tangent.dot(hit.r), tangent.dot(hit.t))
        this.id = hit.id
        this.s = hit.s
        this.u = hit.u
        this.settle.subVectors(hit.center, hit.p)
        this.air = null
        this.freeAfter = this.time + 0.18
        this.lastContact = hit
        const spare = h * (count - n - hit.fraction)
        this.log(a.crest ? 'rejoin' : 'land', {
          time: this.time - spare,
          world: hit.contact.toArray(),
          height: hit.contact.y,
          vertical: impact.y,
          normalSpeed: dot,
          wheel: hit.wheel,
          impactSpeed: impact.length(),
          error: Math.abs(hit.gap),
          pitch: Math.asin(hit.t.y),
          roll: Math.asin(hit.r.y),
          yaw: this.angle,
          after: 0,
          before: dot,
        })
        if (!a.crest) this.safe = { id: this.id, s: this.s, u: this.u, gates: this.gates.slice() }
        if (spare > 0) this.advance(spare)
        return
      }
      this.travel += prev.distanceTo(a.pos)
      a.vertical -= g * h
      a.velocity.y = a.vertical
      if (a.crest) a.projected += h * this.v
      if (
        a.pos.y < flight.missHeight ||
        (!a.crest && a.pos.z < this.road.receiver.min.z) ||
        (a.crest && this.time - a.start > 4)
      ) {
        this.miss(a.pos.y < flight.missHeight ? 'below deck' : 'past receiver')
        return
      }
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
      to: this.road.edges[this.safe.id].at(this.safe.s, this.safe.u).p,
    }
    this.v = this.angle = this.yaw = this.drift = this.stage = this.punch = 0
    this.sliding = this.barrier = false
    this.layers = []
    this.gates = this.safe.gates.slice()
    this.branch = this.gates.find((k) => k.startsWith('fork/'))?.slice(-1) || null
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
      this.id = this.safe.id
      this.s = this.safe.s
      this.u = this.safe.u
      this.freeAfter = this.time + 0.45
      this.log('rescued')
    }
  }
  advance(dt) {
    const edge = this.edge,
      old = this.s
    this.settle.multiplyScalar(Math.exp(-dt * 14))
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
    if (this.s < edge.length) {
      // Lift when available normal load cannot bend the trajectory over a convex crest.
      if (this.id !== 'S09' && this.s > 10 && edge.length - this.s > 15 && this.time >= this.freeAfter) {
        const curvature =
          edge
            .at(this.s + 9, this.u)
            .t.sub(edge.at(this.s - 9, this.u).t)
            .dot(end.normal) /
          (18 * end.metric)
        const load = this.road.cfg.gravity * end.normal.y + this.v * this.v * curvature + flight.crestLoad
        if (load < 0) this.launch(true)
        else if (this.s - this.safe.s > 45 || this.safe.id !== this.id)
          this.safe = { id: this.id, s: this.s, u: this.u, gates: this.gates.slice() }
      }
      return
    }
    const crossing = { before: old - edge.length, after: old + ds - edge.length }
    if (this.id === 'S09') this.launch(false, crossing)
    else if (this.id === 'OUT') {
      this.finished = true
      this.log('finish', crossing)
      return
    } else {
      const isSplit = this.id === 'S10'
      const next = this.road.next[this.id][isSplit && this.u > 0 ? 1 : 0]
      const position = this.pose.p
      this.id = next
      this.s = 0
      const local = this.edge.at(0)
      this.u = position.sub(local.p).dot(local.r)
      this.log(isSplit ? 'fork' : 'merge', crossing)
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
  if (driver.air?.crest) {
    focus = driver.edge.at(driver.air.projected + distance, driver.u).p
  } else if (driver.air) {
    focus = p.clone().addScaledVector(t, distance)
    const toward = driver.road.edges.S10.at(
      Math.max(0, driver.road.edges.S10.frames[0].p.z - p.z) + 65,
      p.x * 0.4,
    ).p
    focus.lerp(toward, 0.25)
  } else if (extra > 0) {
    const next = driver.road.next[driver.id][driver.id === 'S10' && driver.u > 0 ? 1 : 0]
    if (next && driver.id !== 'S09') {
      const point = driver.edge.at(driver.edge.length, driver.u).p
      const f = driver.road.edges[next].at(0)
      focus = driver.road.edges[next].at(extra, point.sub(f.p).dot(f.r)).p
    } else focus.addScaledVector(t, extra)
  }
  const look = focus.sub(p).normalize().lerp(t, 0.45).normalize()
  if (driver.air && !driver.air.crest) {
    // Sight down the gap instead of pitching with the falling chassis.
    const exit = driver.road.edges.S10.at(400).p
    const horizon = exit.sub(p).setY(-14).normalize()
    look.lerp(horizon, fixture.camera.targetLook).normalize()
  }
  if (!driver.air) {
    const peek = clamp(Math.abs(driver.pose.r.y) - 0.3, 0, 0.5) * 2
    const path = driver.edge
      .at(driver.s + fixture.camera.horizonSeconds * driver.v, driver.u)
      .p.sub(p)
      .normalize()
    look.lerp(path, fixture.camera.curvePeek * peek).normalize()
    // Keep the boom on the driveable side of a banked surface.
    const clearance = look.dot(normal)
    if (clearance > 0.09) look.addScaledVector(normal, 0.09 - clearance).normalize()
  }
  const up = Y.clone().lerp(normal, driver.air ? fixture.camera.bankAir : cfg.roll)
  up.addScaledVector(look, -up.dot(look)).normalize()
  return { look, up }
}
