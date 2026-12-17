import * as T from './vendor/three.module.min.js'
import { Y, clamp, fixture } from './road.js'
import { pads } from './sim.js'
const V = T.Vector3,
  PI = Math.PI
const mat = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: 0.71, ...options })
const plain = (color) => new T.MeshBasicMaterial({ color })
const put = (parent, geo, material, x = 0, y = 0, z = 0) => {
  const mesh = new T.Mesh(geo, material)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}
const color = (x) => new T.Color(x)
function textPlane(parent, text, w, h, bg = '#203856', fg = '#eaff70') {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 128)
  ctx.fillStyle = fg
  ctx.font = 'italic 900 90px Arial'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 256, 70, 480)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return put(parent, new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }))
}
export function dispose(root) {
  const resources = new Set()
  root.traverse((o) => {
    if (o.geometry) resources.add(o.geometry)
    if (o.material) {
      resources.add(o.material)
      if (o.material.map) resources.add(o.material.map)
    }
  })
  resources.forEach((x) => x.dispose())
  root.removeFromParent()
}
export function environment() {
  const scene = new T.Scene()
  scene.background = color(0xd9ebff)
  const fog = new T.FogExp2(0xc7e6ff, 0.00168)
  scene.fog = fog
  const sky = put(
    scene,
    new T.SphereGeometry(4100, 40, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    varying vec3 v;
    void main(){
      vec3 d=normalize(v);
      float h=max(0.,d.y);
      vec3 blue=mix(vec3(.50,.82,1.),vec3(.075,.32,.74),smoothstep(0.,.42,h));
      vec3 rgb=mix(vec3(.93,.97,1.),blue, smoothstep(-.08,.18,d.y));
      float sun=max(dot(d,normalize(vec3(-.52,.45,-.95))),0.);
      rgb+=vec3(.6,.46,.24)*pow(sun,22.)+.5*pow(sun,900.);
      rgb=mix(rgb,vec3(.53,.74,.94),smoothstep(.01,.48,-d.y));
      gl_FragColor=vec4(rgb,1.);
    }`,
    }),
  )
  sky.renderOrder = 5
  const light = new T.DirectionalLight(0xfff5e4, 2.2)
  light.position.set(-160, 250, 95)
  scene.add(light, new T.HemisphereLight(0xeeffff, 0xaeb9ea, 1.93))
  // Clusters are low-detail cloud massing, never solid surfaces.
  let seed = 178
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const cloud = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshLambertMaterial({ flatShading: true }),
    840,
  )
  const obj = new T.Object3D()
  for (let i = 0; i < 120; i++) {
    const x = (rand() - 0.5) * 2100,
      z = 400 - rand() * 3150
    const y = (x < -260 || x > 570 ? rand() * 185 : 0) - 164 - rand() * 115
    for (let k = 0; k < 7; k++) {
      obj.position.set(x + rand() * 230 - 115, y + rand() * 36, z + rand() * 185 - 90)
      obj.scale.set(65 + rand() * 110, 34 + rand() * 81, 66 + rand() * 88)
      obj.rotation.y = rand() * PI
      obj.updateMatrix()
      cloud.setMatrixAt(i * 7 + k, obj.matrix)
    }
  }
  cloud.renderOrder = 3
  scene.add(cloud)
  return { scene, sky, fog, cloud }
}

function deckMaterial() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 uvRoad;varying float light;varying float dep;varying float width;
      attribute float span;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        uvRoad=uv;dep=-p.z;width=span;
        light=.78+.22*dot(normal,normalize(vec3(-.52,.8,.25)));
        gl_Position=projectionMatrix*p;
      }`,
    uniforms: { haze: { value: 1 } },
    fragmentShader: `
    uniform float haze;
    varying vec2 uvRoad;varying float light;varying float dep;varying float width;
    float line(float u,float halfWidth) {
      float aa=max(.001,fwidth(u));
      return 1.-smoothstep(halfWidth-aa*.45,halfWidth+aa*.45,abs(u));
    }
    void main(){
      float s=uvRoad.y,x=uvRoad.x*width*.5,w=width*.5;
      vec2 tiles=vec2(x,s)/6.;
      vec2 grid=abs(fract(tiles+.5)-.5);
      vec2 aa=max(vec2(.0002),fwidth(tiles));
      vec2 cover=1.-smoothstep(.004-aa*.44,.004+aa*.44,grid);
      float seam=max(cover.x,cover.y)*(1.-smoothstep(.09,.35,max(aa.x,aa.y)));
      float edge=w-abs(x);
      float mask=step(.5,fract((s+3.)/12.));
      vec3 rgb=mix(vec3(.53,.61,.70),vec3(.70,.77,.84),.7-.28*abs(x/w));
      rgb+=.018*mod(floor(tiles.x+.5)+floor(tiles.y+.5),2.);
      rgb*=1.-.37*seam;
      float dots=line(abs(x)-w*.338,.09)*(1.-smoothstep(1.4,1.5,abs(mod(s,9.)-4.5)));
      rgb=mix(rgb,vec3(.96,.99,1.),dots*.86);
      rgb=mix(rgb,vec3(.22,.31,.44),1.-smoothstep(.96,1.,edge));
      rgb=mix(rgb,vec3(.99),line(edge-1.3,.108));
      rgb=mix(rgb,mix(vec3(.24,.3,.4),vec3(.91,.95,1.),mask),line(edge-.55,.30));
      rgb*=light;
      if(!gl_FrontFacing)rgb=vec3(.22,.29,.4);
      rgb=mix(rgb,vec3(.78,.90,1.),haze*(1.-exp(-.00000282*dep*dep)));
      gl_FragColor=vec4(rgb,1.);
    }`,
  })
}
function strip(parent, edge, material, points) {
  const pos = [],
    uv = [],
    idx = [],
    span = []
  edge.frames.forEach((f, i) => {
    const [a, b] = points(f)
    pos.push(...a, ...b)
    uv.push(-1, f.s, 1, f.s)
    span.push(f.w, f.w)
    const k = i * 2
    if (i > 0) idx.push(k - 2, k - 1, k, k, k - 1, k + 1)
  })
  const g = new T.BufferGeometry()
  for (const [name, arr, size] of [
    ['position', pos, 3],
    ['uv', uv, 2],
    ['span', span, 1],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(arr, size))
  g.setIndex(idx)
  g.computeVertexNormals()
  return put(parent, g, material)
}
const offset = (f, u, y = 0) =>
  f.p
    .clone()
    .addScaledVector(f.r, u)
    .addScaledVector(f.up || f.normal, y)
const frame = (f) => new T.Matrix4().makeBasis(f.r, f.up || f.normal, f.t.clone().negate())
export function course(scene, road) {
  const group = new T.Group(),
    guide = new T.Group(),
    bounds = new T.Group()
  scene.add(group)
  group.add(guide, bounds)
  const deck = deckMaterial(),
    steel = mat(0x455471),
    white = mat(0xcddaea)
  const boxes = []
  function bar(a, b, d, h, paint) {
    const delta = b.clone().sub(a)
    const m = new T.Matrix4().lookAt(b, a, Y).scale(new V(d, h, delta.length()))
    boxes.push([m.setPosition(a.clone().lerp(b, 0.5)), paint])
  }
  function signal(f, name, accent) {
    const g = new T.Group()
    group.add(g)
    g.position.copy(f.p)
    g.quaternion.setFromRotationMatrix(frame(f))
    for (const sign of [-1, 1]) {
      put(g, new T.BoxGeometry(0.95, 10, 1.55), steel, sign * (f.w / 2 + 0.54), 4.25)
      put(g, new T.BoxGeometry(1.25, 5, 1.8), plain(accent), sign * (f.w / 2 + 0.54), 7)
      const badge = textPlane(g, name, 10, 2.6, '#132944', accent)
      badge.position.set(sign * (f.w / 2 + 5), 8.6, 0.9)
    }
  }
  const sections = Object.values(road.edges)
  for (const e of sections) {
    const accent = e.id === 'R' ? '#ff9851' : e.id === 'L' ? '#5cfff4' : '#dfff56'
    strip(group, e, deck, (f) => [f.lipL, f.lipR])
    const border = plain(accent)
    for (const side of [-1, 1]) {
      const lip = (f, y, pad = 0) => offset(f, (f.w * 0.5 + pad) * side, y)
      strip(group, e, steel, (f) => [lip(f, -1.85), lip(f, 0.16)])
      strip(group, e, white, (f) => [lip(f, 0.16), lip(f, 0.16, 0.56)])
      strip(group, e, border, (f) => [lip(f, 0.19, -0.22), lip(f, 0.19, 0.04)])
      strip(group, e, steel, (f) => [lip(f, -1.8), offset(f, 0, -2.8)])
      for (let s = 0; s < e.length - 3; s += 10) {
        const f = e.at(s),
          k = e.at(s + 3)
        const y = Math.round(s) % 50 === 0 ? 3.75 : 1.18
        if ((e.id === 'L' || e.id === 'R') && (s < 75 || e.length - s < 75)) continue
        bar(lip(f, -1, 0.45), lip(f, y, 0.45), 0.44, 0.52, 0x374968)
        bar(lip(f, y * 0.66, 0.45), lip(f, y + 0.1, 0.45), 0.58, 0.58, accent)
        bar(lip(f, 0.68, 0.35), lip(k, 0.68, 0.35), 0.5, 0.23, 0xf0f7ff)
      }
    }
    for (let s = 0; s < e.length - 36; s += 36) {
      const f = e.at(s),
        k = e.at(s + 36),
        p = offset(e.at(s + 18), 0, -6.5)
      for (const sign of [-1, 1]) {
        bar(offset(f, sign * f.w * 0.46, -1.4), p, 1.3, 1.3, 0x76839d)
        bar(offset(k, sign * k.w * 0.46, -1.4), p, 1.3, 1.3, 0x76839d)
      }
    }
    const center = e.frames.map((f) => offset(f, 0, 0.24))
    guide.add(
      new T.Line(new T.BufferGeometry().setFromPoints(center), new T.LineBasicMaterial({ color: 0x075bff })),
    )
    const vectors = []
    for (let s = 0; s < e.length; s += 22) {
      const f = e.at(s)
      vectors.push(f.p, offset(f, 0, 5))
    }
    guide.add(
      new T.LineSegments(
        new T.BufferGeometry().setFromPoints(vectors),
        new T.LineBasicMaterial({ color: 0x066755 }),
      ),
    )
    const legal = [],
      wire = []
    for (let i = 1; i < e.frames.length; i++) {
      const f = e.frames[i],
        p = e.frames[i - 1]
      for (let sign of [-1, 1])
        wire.push(offset(p, (sign * p.w) / 2, 0.24), offset(f, (sign * f.w) / 2, 0.24))
      if (e.id === 'S10' && p.s >= fixture.flight.landingStart && f.s <= fixture.flight.landingEnd) {
        for (const sign of [-1, 1])
          legal.push(
            offset(p, sign * (p.w / 2 - fixture.body.halfWidth), 0.27),
            offset(f, sign * (f.w / 2 - fixture.body.halfWidth), 0.27),
          )
      }
      if (i % 5 === 0) wire.push(offset(f, -f.w / 2, 0.24), offset(f, f.w / 2, 0.24))
    }
    if (legal.length)
      bounds.add(
        new T.LineSegments(
          new T.BufferGeometry().setFromPoints(legal),
          new T.LineBasicMaterial({ color: 0x00bb64 }),
        ),
      )
    bounds.add(
      new T.LineSegments(
        new T.BufferGeometry().setFromPoints(wire),
        new T.LineBasicMaterial({ color: 0xff205a }),
      ),
    )
    for (const s of pads(e)) {
      for (let i = 0; i < 4; i++) {
        const f = e.at(s + i * 2.3),
          half = (f.w / 2 - fixture.body.halfWidth) * 0.62
        for (const sign of [-1, 1]) {
          bar(
            offset(f, sign * half, 0.12),
            offset(e.at(s + i * 2.3 + 1.8), 0, 0.12),
            0.97,
            0.12,
            i % 2 ? 0xfdff89 : 0xe1ff37,
          )
        }
      }
    }
    if (e.id === 'S09') signal(e.at(104), '09  /  AIR', accent)
    if (e.id === 'S10') {
      signal(e.at(40), '10  /  RISE', accent)
      signal(e.at(e.length - 76), '11  /  Y', accent)
    }
    if (e.id === 'L' || e.id === 'R') signal(e.at(138), e.id === 'L' ? 'L  /  HIGH' : 'R  /  LOW', accent)
  }
  // Gate silhouettes make distance and take-off direction visible at speed.
  for (const [x, y, z, radius] of fixture.flight.hoops) {
    const ring = new T.Group()
    group.add(ring)
    ring.position.set(x, y, z)
    ring.rotation.z = z * 0.14
    put(ring, new T.TorusGeometry(radius, 0.81, 6, 64), steel)
    for (let i = 0; i < 8; i++) {
      const m = put(
        ring,
        new T.TorusGeometry(radius, 0.54, 5, 9, 0.62),
        plain(i % 2 ? '#dfff56' : '#f4fcff'),
        0,
        0,
        0.66,
      )
      m.rotation.z = i * PI * 0.25
    }
  }
  for (const [e, s, name] of [
    [road.edges.S10, road.edges.S10.length - 49, 'L   HIGH     /     LOW   R'],
    [road.edges.OUT, road.edges.OUT.length - 12, 'FINISH'],
  ]) {
    const f = e.at(s),
      arch = new T.Group()
    group.add(arch)
    arch.position.copy(f.p)
    arch.quaternion.setFromRotationMatrix(frame(f))
    for (let sign of [-1, 1]) put(arch, new T.BoxGeometry(1.4, 12, 1.5), steel, sign * (f.w / 2 + 0.7), 5.6)
    put(arch, new T.BoxGeometry(f.w + 3, 3.6, 1.55), steel, 0, 11.25)
    textPlane(arch, name, name === 'FINISH' ? 15 : 34, 3.4).position.set(0, 11.25, 0.8)
  }
  const beams = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial(), boxes.length)
  boxes.forEach(([matrix, c], i) => {
    beams.setMatrixAt(i, matrix)
    beams.setColorAt(i, color(c))
  })
  group.add(beams)
  return { group, deck, guide, bounds }
}

export function kart(scene) {
  const car = new T.Group()
  scene.add(car)
  const dark = mat(0x182139),
    rubber = mat(0x0c1321),
    orange = mat(0xff4d15),
    pearl = mat(0xf5f8ff),
    visor = mat(0x122644, { metalness: 0.38, roughness: 0.25 })
  const piece = (m, x, y, z, w, h, d) => {
    const p = put(car, new T.BoxGeometry(w, h, d), m, x, y, z)
    return p
  }
  const pod = (m, x, y, z, w, h, d) => {
    const p = put(car, new T.SphereGeometry(1, 24, 16), m, x, y, z)
    p.scale.set(w, h, d)
    return p
  }
  piece(dark, 0, 0.39, 0, 2.15, 0.44, 3.4)
  pod(orange, 0, 0.66, -0.4, 1.17, 0.56, 1.74)
  piece(orange, 0, 0.64, 1.38, 2.08, 0.45, 0.61)
  piece(dark, 0, 0.54, 1.72, 1.71, 0.38, 0.16)
  piece(dark, 0, 0.25, 1.62, 2.38, 0.14, 0.64)
  piece(pearl, 0, 0.39, -1.88, 2.8, 0.24, 0.57)
  const jets = []
  for (const side of [-1, 1]) {
    for (const z of [-1.22, 1.18]) {
      const wheel = put(car, new T.CylinderGeometry(0.54, 0.54, 0.69, 24), rubber, side * 1.19, 0.55, z)
      wheel.rotation.z = PI / 2
      for (const [radius, x, m] of [
        [0.37, 1.54, orange],
        [0.25, 1.56, dark],
        [0.115, 1.58, pearl],
      ]) {
        put(car, new T.CylinderGeometry(radius, radius, 0.052, 16), m, side * x, 0.55, z).rotation.z = PI / 2
      }
    }
    piece(pearl, side * 1.13, 0.57, 0, 0.61, 0.36, 1.29)
    piece(orange, side * 1.17, 0.79, 0, 0.56, 0.14, 1.29)
    piece(dark, side * 0.83, 1.08, 1.31, 0.11, 0.71, 0.34)
    piece(dark, side * 1.46, 1.44, 1.46, 0.13, 0.48, 0.76)
    piece(plain(0xff3031), side * 0.69, 0.78, 1.73, 0.53, 0.123, 0.09)
    put(car, new T.CylinderGeometry(0.19, 0.21, 0.44, 16), dark, side * 0.49, 0.48, 1.81).rotation.x = PI / 2
    const j = pod(plain(0x5cffff), side * 0.49, 0.49, 1.99, 0.148, 0.14, 0.04)
    jets.push(j)
    pod(orange, side * 0.46, 1.21, -0.36, 0.23, 0.23, 0.5)
  }
  piece(orange, 0, 1.44, 1.49, 2.88, 0.16, 0.62).rotation.x = 0.12
  piece(pearl, 0, 1.46, 1.818, 2.8, 0.091, 0.04)
  pod(dark, 0, 1.19, -0.06, 0.6, 0.62, 0.49)
  pod(pearl, 0, 1.87, -0.18, 0.68, 0.639, 0.657)
  pod(visor, 0, 1.88, -0.26, 0.71, 0.389, 0.68)
  pod(orange, 0, 2.12, -0.18, 0.649, 0.435, 0.64)
  pod(orange, 0, 1.91, 0.155, 0.577, 0.512, 0.337)
  textPlane(car, '  01  ', 0.79, 0.36, '#122541', '#ffffff').position.set(0, 1.93, 0.496)
  const shadow = put(
    scene,
    new T.CircleGeometry(1, 32),
    new T.MeshBasicMaterial({ color: 0x102243, transparent: true, opacity: 0.44, depthWrite: false }),
  )
  shadow.geometry.rotateX(-PI / 2)
  shadow.scale.set(1.82, 1, 2.26)
  return {
    car,
    shadow,
    jets,
    place(driver, dt, snap) {
      const f = driver.pose,
        q = new T.Quaternion().setFromRotationMatrix(frame(f)).normalize()
      shadow.visible = !driver.air && !driver.recovery
      shadow.quaternion.copy(q)
      shadow.position.copy(f.p).addScaledVector(f.normal, 0.056)
      q.multiply(new T.Quaternion().setFromAxisAngle(Y, -driver.angle - driver.yaw))
      car.position.copy(f.p)
      car.quaternion.slerp(q, snap ? 1 : 1 - Math.exp(-dt * 24))
      jets.forEach(
        (j) => (j.scale.z = driver.layers.length ? 0.85 + Math.sin(driver.time * 60) * 0.22 : 0.04),
      )
    },
  }
}
