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
    if (o.isInstancedMesh) o.dispose()
    if (o.geometry) resources.add(o.geometry)
    if (o.material) {
      resources.add(o.material)
      if (o.material.map) resources.add(o.material.map)
    }
  })
  resources.forEach((x) => x.dispose())
  root.removeFromParent()
}
// Bin static instances for frustum culling without changing any source transforms.
function instances(geo, material, entries, size) {
  const parent = new T.Group(),
    bins = new Map()
  for (const entry of entries) {
    const { elements: m } = entry[0]
    const key = [m[12], m[14]].map((n) => Math.floor(n / size)).join('/')
    if (!bins.has(key)) bins.set(key, [])
    bins.get(key).push(entry)
  }
  for (const chunk of bins.values()) {
    const mesh = new T.InstancedMesh(geo, material, chunk.length)
    chunk.forEach(([matrix, tint], i) => {
      mesh.setMatrixAt(i, matrix)
      if (tint !== undefined) mesh.setColorAt(i, color(tint))
    })
    parent.add(mesh)
  }
  return parent
}
export function environment() {
  const scene = new T.Scene()
  scene.background = color(0xd9ebff)
  const fog = new T.FogExp2(0x879ece, 0.00092)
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
      vec3 rgb=mix(vec3(.45,.59,.81),vec3(.045,.089,.205),smoothstep(-.19,.20,d.y));
      rgb=mix(rgb,vec3(.15,.29,.52),smoothstep(.28,.92,-d.y));
      float sun=max(dot(d,normalize(vec3(-.92,.24,-.65))),0.);
      rgb+=vec3(.43,.35,.29)*pow(sun,12.)+vec3(.9,.75,.53)*pow(sun,800.);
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
  const clusters = []
  const obj = new T.Object3D()
  for (let i = 0; i < 120; i++) {
    const x = (rand() - 0.5) * 2480 - 240,
      z = 940 - rand() * 2430
    const y = (x < -890 || x > 360 || z < -1210 || z > 870 ? rand() * 410 : 0) - 218 - rand() * 128
    for (let k = 0; k < 7; k++) {
      obj.position.set(x + rand() * 230 - 115, y + rand() * 36, z + rand() * 185 - 90)
      obj.scale.set(65 + rand() * 110, 34 + rand() * 81, 66 + rand() * 88)
      obj.rotation.y = rand() * PI
      obj.updateMatrix()
      clusters.push([obj.matrix.clone()])
    }
  }
  const cloud = instances(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshLambertMaterial({ color: 0x94acda, flatShading: true }),
    clusters,
    550,
  )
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
    uniforms: { haze: { value: 1 }, tileSize: { value: fixture.markers.grid } },
    fragmentShader: `
    uniform float haze,tileSize;
    varying vec2 uvRoad;varying float light;varying float dep;varying float width;
    float line(float u,float halfWidth) {
      float aa=max(.001,fwidth(u));
      return 1.-smoothstep(halfWidth-aa*.45,halfWidth+aa*.45,abs(u));
    }
    void main(){
      float s=uvRoad.y,x=uvRoad.x*width*.5,w=width*.5;
      vec2 tiles=vec2(x,s)/tileSize+vec2(.5,0.);
      vec2 grid=abs(fract(tiles+.5)-.5);
      vec2 aa=max(vec2(.0002),fwidth(tiles));
      vec2 cover=1.-smoothstep(.010-aa*.45,.010+aa*.45,grid);
      float seam=max(cover.x,cover.y)*(1.-smoothstep(.09,.35,max(aa.x,aa.y)));
      float edge=w-abs(x);
      float mask=step(.5,fract((s+3.)/12.));
      vec3 rgb=mix(vec3(.53,.61,.70),vec3(.70,.77,.84),.7-.28*abs(x/w));
      rgb+=.018*mod(floor(tiles.x+.5)+floor(tiles.y+.5),2.);
      rgb+=.047*cos(tiles.x*6.28318)*cos(tiles.y*6.28318);
      rgb*=1.-.68*seam;
      vec2 joint=grid*tileSize;
      rgb=mix(rgb,vec3(.97,.99,1.),1.-smoothstep(.11,.35,joint.x+joint.y));
      float dots=line(abs(x)-w*.338,.09)*(1.-smoothstep(1.4,1.5,abs(mod(s,9.)-4.5)));
      rgb=mix(rgb,vec3(.96,.99,1.),dots*.86);
      rgb=mix(rgb,vec3(.22,.31,.44),1.-smoothstep(.96,1.,edge));
      rgb=mix(rgb,vec3(.99),line(edge-1.3,.108));
      rgb=mix(rgb,mix(vec3(.24,.3,.4),vec3(.91,.95,1.),mask),line(edge-.55,.30));
      rgb*=light;
      if(!gl_FrontFacing)rgb=vec3(.22,.29,.4);
      rgb=mix(rgb,vec3(.48,.64,.86),haze*(1.-exp(-.00000069*dep*dep)));
      gl_FragColor=vec4(rgb,1.);
    }`,
  })
}
function strip(parent, edge, material, points) {
  const pos = [],
    uv = [],
    idx = [],
    span = []
  const bands = material.isShaderMaterial || parent.name === 'contact' ? fixture.sampling.lanes : 1
  edge.frames.forEach((f, i) => {
    const [a, b] = points(f)
    for (let j = 0; j <= bands; j++) {
      pos.push(...a.clone().lerp(b, j / bands))
      uv.push((2 * j) / bands - 1, f.s)
      span.push(f.w)
      const k = i * (bands + 1) + j
      if (i > 0 && j < bands) idx.push(k - bands - 1, k - bands, k, k, k - bands, k + 1)
    }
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
    normals = new T.Group(),
    tangents = new T.Group(),
    cameraGuide = new T.Group(),
    bounds = new T.Group()
  scene.add(group)
  bounds.name = 'contact'
  group.add(guide, bounds, normals, tangents, cameraGuide)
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
  const link = new T.Line(
    new T.BufferGeometry().setFromPoints([road.air.at(0), road.air.at(road.air.length)]),
    new T.LineDashedMaterial({ color: 0xffb224, dashSize: 7, gapSize: 4 }),
  )
  link.computeLineDistances()
  guide.add(link)
  const sections = Object.values(road.edges)
  for (const e of sections) {
    const accent = e.id === 'R' ? '#ff9851' : e.id === 'L' ? '#5cfff4' : '#dfff56'
    strip(group, e, deck, (f) => [f.lipL, f.lipR])
    const collision = new T.MeshBasicMaterial({
      color: e.id === 'R' ? 0xff8438 : e.id === 'L' ? 0x13ffec : 0x4875ff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: T.DoubleSide,
    })
    strip(bounds, e, collision, (f) => [offset(f, -f.w / 2, 0.18), offset(f, f.w / 2, 0.18)])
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
      new T.Line(
        new T.BufferGeometry().setFromPoints(center),
        new T.LineBasicMaterial({ color: e.id === 'R' ? 0xfe6d1f : e.id === 'L' ? 0x008577 : 0x075bff }),
      ),
    )
    const vectors = []
    for (let s = 0; s < e.length; s += 22) {
      const f = e.at(s)
      vectors.push(f.p, offset(f, 0, 5))
    }
    normals.add(
      new T.LineSegments(
        new T.BufferGeometry().setFromPoints(vectors),
        new T.LineBasicMaterial({ color: 0x066755 }),
      ),
    )
    const dirs = []
    for (let s = 0; s < e.length; s += 22) {
      const f = e.at(s),
        p = offset(f, 0, 1)
      dirs.push(
        p,
        p.clone().addScaledVector(f.t, 13),
        p.clone().addScaledVector(f.t, 11).addScaledVector(f.r, 1),
        p.clone().addScaledVector(f.t, 13),
      )
    }
    tangents.add(
      new T.LineSegments(
        new T.BufferGeometry().setFromPoints(dirs),
        new T.LineBasicMaterial({ color: 0xd42176 }),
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
    if (e.id === 'S09') {
      // Take-off strip. The landing grid is independent of these visual markers.
      for (let k = 1; k < 11; k++) {
        const f = e.at(e.length - k * 1.25)
        bar(
          offset(f, -f.w * 0.49, 0.1),
          offset(f, f.w * 0.49, 0.1),
          1.31,
          0.14,
          k === 1 || k === 10 ? 0xe4feff : 0x2295fb,
        )
      }
    }
    if (e.id === 'S10') {
      for (let s = 0; s <= 80; s += 10)
        for (let x = -40; x < 40; x += 10) {
          const f = e.at(s),
            g = e.at(s + 10)
          bar(offset(f, x, 0.15), offset(g, x + 10, 0.15), 0.44, 0.19, 0x263047)
          bar(offset(g, x, 0.15), offset(f, x + 10, 0.15), 0.44, 0.19, 0x263047)
        }
      const f = e.at(fixture.markers.itemRow)
      for (let col = -3; col <= 3; col++) {
        const proxy = put(group, new T.OctahedronGeometry(2.3), plain(0x75f4ff))
        proxy.position.copy(offset(f, col * 10, 3))
      }
    }
    if (e.id === 'L' || e.id === 'R') signal(e.at(95), e.id === 'L' ? 'L  /  HIGH' : 'R  /  LOW', accent)
    if (e.id === 'OUT') {
      const finish = e.at(e.length - fixture.markers.checker)
      for (let i = -10; i < 10; i++)
        for (let row = 0; row < 2; row++)
          bar(
            offset(finish, i * 4, 0.16).addScaledVector(finish.t, row * 4),
            offset(finish, (i + 1) * 4, 0.16).addScaledVector(finish.t, row * 4),
            4,
            0.2,
            (row + i) % 2 ? 0xf3fffa : 0x182849,
          )
    }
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
  const f = road.edges.OUT.at(fixture.markers.exitRing)
  const portal = new T.Group()
  group.add(portal)
  portal.position.copy(f.p)
  portal.quaternion.setFromRotationMatrix(frame(f))
  const radius = f.w * 0.535
  put(portal, new T.TorusGeometry(radius, 2.7, 8, 72, PI), steel)
  put(portal, new T.TorusGeometry(radius - 2.9, 0.61, 6, 72, PI), plain(0x60ffec))
  for (let i = 0; i <= 12; i++) {
    const theta = (i * PI) / 12
    const sign = put(
      portal,
      new T.OctahedronGeometry(i === 6 ? 6 : 2),
      plain(i === 6 ? 0xdfff56 : 0xedffff),
      radius * Math.cos(theta),
      radius * Math.sin(theta),
      2.6,
    )
    sign.rotation.z = theta
  }
  const cameraArrow = new T.ArrowHelper(new V(0, 0, -1), new V(), 30, 0xeb48ee, 4, 2)
  cameraGuide.add(cameraArrow)
  const zone = put(
    bounds,
    new T.RingGeometry(2.4, 3, 32),
    new T.MeshBasicMaterial({ color: 0x00ff79, side: T.DoubleSide }),
  )
  zone.visible = false
  group.add(instances(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial(), boxes, 230))
  return { group, deck, guide, bounds, normals, tangents, cameraGuide, cameraArrow, zone }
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
  pod(dark, 0, 1.43, -0.06, 0.68, 0.84, 0.57)
  pod(pearl, 0, 2.34, -0.18, 0.79, 0.76, 0.73)
  pod(visor, 0, 2.37, -0.26, 0.81, 0.5, 0.77)
  pod(orange, 0, 2.63, -0.18, 0.76, 0.51, 0.73)
  pod(orange, 0, 2.33, 0.155, 0.651, 0.615, 0.44)
  textPlane(car, '  01  ', 0.79, 0.36, '#122541', '#ffffff').position.set(0, 2.39, 0.6)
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
