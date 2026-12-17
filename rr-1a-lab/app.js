import * as T from './vendor/three.module.min.js'
import { OrbitControls } from './vendor/OrbitControls.js'
import { build, C, Y, clamp, fixture } from './road.js'
import { Driver, STEP, chase } from './sim.js'
import { environment, course, kart, dispose } from './world.js'
import { drawSheet } from './sheet.js'
const camera = fixture.camera
const $ = (id) => document.getElementById(id)
const env = environment(),
  { scene } = env
let dirty = true
let road,
  driver,
  track,
  mode = 'drive',
  paused = false,
  snap = true,
  elapsed = 0,
  fps = 0
const cam = new T.PerspectiveCamera(55, 1, 0.24, 6200)
const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 5200)
const renderer = new T.WebGLRenderer({
  canvas: $('screen'),
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
})
const car = kart(scene),
  controls = new OrbitControls(cam, $('screen'))
controls.addEventListener('change', () => {
  dirty = true
})
controls.enabled = false
controls.maxDistance = 2600
controls.minDistance = 5
controls.screenSpacePanning = true
const samples = []
const historyRuns = []
let firstFrameMs = null
function stats() {
  if (!samples.length) return null
  const sorted = samples.slice().sort((a, b) => a - b)
  const ms = (p) => sorted[Math.ceil(p * sorted.length) - 1]
  const ratio = (t) => (100 * sorted.filter((v) => v > t).length) / sorted.length
  return {
    count: sorted.length,
    fps: (1000 * sorted.length) / sorted.reduce((sum, v) => sum + v, 0),
    p50: ms(0.5),
    p95: ms(0.95),
    p99: ms(0.99),
    slowest: ms(1),
    pctOver33_3: ratio(33.3),
    pctOver50: ratio(50),
  }
}
function runRecord() {
  return {
    route: driver.branch,
    complete: driver.validFinish,
    simulationSeconds: driver.time,
    rescues: driver.rescues,
    viewport: [innerWidth, innerHeight],
    pixels: [renderer.domElement.width, renderer.domElement.height],
    config: road.cfg,
    stats: stats(),
    samplesMs: samples.slice(),
    events: driver.events.slice(),
  }
}
// Store at most three completed drives in this tab. A download is always local.
$('exportStats').onclick = () => {
  const payload = {
    version: fixture.version,
    firstFrameMs,
    runs: historyRuns,
    partial: !driver.finished && samples.length ? runRecord() : null,
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.download = 'RR1A-runs.json'
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
function performanceText() {
  const m = stats()
  if (!m) return '未有行駛樣本'
  return [
    m.count + ' 幀　平均 ' + m.fps.toFixed(1) + ' FPS',
    'P50 / 95 / 99　' + [m.p50, m.p95, m.p99].map((v) => v.toFixed(1)).join(' / ') + ' ms',
    '最慢 ' + m.slowest.toFixed(1) + ' ms　>33.3 / 50 ms',
    m.pctOver33_3.toFixed(1) + '% / ' + m.pctOver50.toFixed(1) + '%',
    '本頁已保存 ' + historyRuns.length + ' 次完整紀錄',
  ].join('\n')
}
const keys = new Set(),
  touch = new Map()
const labels = {
  S09: 'S09　斷口飛橋',
  S10: 'S10　彩虹高拱',
  L: 'S11　左線高架',
  R: 'S11　右線下層',
  OUT: 'S11　匯合',
}
const look = new T.Vector3(),
  up = new T.Vector3(),
  base = new T.Vector3(),
  target = new T.Vector3()
function resize() {
  const a = innerWidth / innerHeight
  const d = Math.min(devicePixelRatio, 1.65, 1800 / innerWidth, 1250 / innerHeight)
  renderer.setSize(Math.round(innerWidth * d), Math.round(innerHeight * d), false)
  cam.aspect = a
  cam.updateProjectionMatrix()
  const side = mode === 'side' || mode === 'reverse'
  const w = Math.max(825, (side ? 390 : 490) * a)
  Object.assign(ortho, { left: -w, right: w, top: w / a, bottom: -w / a })
  if (side) {
    ortho.position.set(mode === 'side' ? 2600 : -3000, 120, -150)
    ortho.up.set(0, 1, 0)
    ortho.lookAt(-265, 120, -150)
  } else {
    ortho.position.set(-265, 3200, -150)
    ortho.up.set(-1, 0, 0)
    ortho.lookAt(-265, 0, -150)
  }
  ortho.updateMatrixWorld()
  ortho.updateProjectionMatrix()
  if (['sheet', 'map', 'side', 'reverse'].includes(mode)) drawSheet($('sheet'), road, driver, mode, ortho)
  snap = true
  dirty = true
}
function rebuild(cfg) {
  if (track) dispose(track.group)
  road = build({ ...cfg, alternate: $('alternate').classList.contains('active') })
  driver = new Driver(road)
  track = course(scene, road)
  for (const [i, node] of document.querySelectorAll('#progress i').entries())
    node.style.left =
      (100 *
        [road.edges.S09.length + road.airLength + 150, road.progress('S10', fixture.markers.stage11)][i]) /
        road.total +
      '%'
  for (const key of ['tangents', 'normals', 'cameraGuide'])
    track[key].visible = $(key).classList.contains('active')
  track.guide.visible = $('line').classList.contains('active')
  track.bounds.visible = $('collision').classList.contains('active')
}
function setPaused(p) {
  dirty = true
  paused = p
  elapsed = 0
  $('pause').textContent = p ? '▶' : 'Ⅱ'
  $('toggle').textContent = p ? '繼續駕駛' : '暫停'
}
function reset() {
  samples.length = 0
  driver.reset()
  view('drive')
  setPaused(false)
  snap = true
  dirty = true
}
function toggle() {
  if (driver.finished) {
    reset()
    return
  }
  if (mode !== 'drive') {
    view('drive')
    setPaused(false)
  } else setPaused(!paused)
}
function view(name) {
  mode = name
  controls.enabled = name === 'orbit'
  document.body.classList.toggle('inspect', name !== 'drive')
  const orthoView = name === 'map' || name === 'side' || name === 'reverse'
  $('sheet').hidden = name !== 'sheet' && !orthoView
  $('sheet').style.background = orthoView ? 'transparent' : '#f0f6fb'
  env.sky.visible = env.cloud.visible = !orthoView
  env.scene.fog = orthoView ? null : env.fog
  track.deck.uniforms.haze.value = orthoView ? 0 : 1
  if (name !== 'drive') setPaused(true)
  if (name === 'orbit') {
    cam.clearViewOffset()
    cam.up.copy(Y)
    controls.target.copy(driver.pose.p)
    cam.position.copy(driver.pose.p).add(new T.Vector3(76, 40, 84))
    cam.fov = 55
    cam.updateProjectionMatrix()
    controls.update()
  }
  if (name === 'sheet' || orthoView) resize()
  $('help').textContent = {
    drive: '行駛時可切換顯示項目。',
    orbit: '拖曳旋轉，雙指移動及縮放。',
    map: '全段俯視，關閉面板可看全圖。',
    reverse: '反方向正交側視，核對橋底及交疊。',
    side: '正交側視，從起步向終點看高度變化。',
    sheet: '高度與橫截面，關閉面板可看全圖。',
  }[name]
  document
    .querySelectorAll('[data-view]')
    .forEach((b) => b.classList.toggle('active', name === b.dataset.view))
  snap = true
  dirty = true
}
function seek(n) {
  const [id, s] = [
    ['S09', 14],
    ['S10', 420],
    ['S10', road.edges.S10.length - 180],
    ['L', 310],
    ['R', 310],
  ][n]
  samples.length = 0
  driver.reset(id, s)
  setPaused(true)
  view(mode)
  snap = true
  dirty = true
}
function display(dt, paint = true) {
  if (paused && !snap) dt = 0
  const f = driver.pose
  car.place(driver, dt, snap)
  const basis = chase(driver)
  if (track.cameraGuide.visible) {
    track.cameraArrow.position.copy(f.p).addScaledVector(basis.up, 2)
    track.cameraArrow.setDirection(basis.look)
  }
  track.zone.visible = !!driver.lastContact
  if (track.zone.visible) {
    const hit = driver.lastContact
    track.zone.position.copy(hit.contact).addScaledVector(hit.normal, 0.4)
    track.zone.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), hit.normal)
  }
  if (mode === 'drive') {
    const cfg = road.cfg
    const mix = snap ? 1 : 1 - Math.exp(-dt / cfg.damping)
    look.lerp(basis.look, mix).normalize()
    up.lerp(basis.up, mix).normalize()
    up.addScaledVector(look, -up.dot(look)).normalize()

    const extra = (driver.air && !driver.air.crest) || driver.recovery ? camera.airPull : 0
    const banked = Math.abs(f.r.y)
    const approach = driver.id === 'S10' ? clamp((450 - driver.s) / 180, 0, 1) : 0
    const lift =
      driver.air && !driver.air.crest
        ? camera.airLift
        : (driver.id === 'S09'
            ? camera.lipLift
            : driver.id === 'L'
              ? camera.forkLift + (camera.exitLift - camera.forkLift) * clamp((driver.s - 180) / 310, 0, 1)
              : driver.id === 'OUT'
                ? camera.exitLift
                : camera.lift + (camera.approachLift - camera.lift) * approach) +
          banked * camera.bendLift
    const dist = camera.distance + extra - (driver.air ? 0 : clamp((lift - 4) * 0.36, 0, 3.6))
    base.copy(f.p).addScaledVector(look, -dist).addScaledVector(up, lift)
    // Follow translation directly, filter rotations and the airborne pull-back.
    if (!snap) cam.position.add(f.p.clone().sub(display.last))
    cam.position.lerp(base, snap ? 1 : 1 - Math.exp(-dt * camera.followResponse))
    display.last = f.p
    cam.up.copy(up)
    cam.lookAt(f.p)
    const hFov = camera.hFov + (driver.layers.length ? 8 : 0) + driver.punch * 2
    cam.fov +=
      ((2 * Math.atan(Math.tan((hFov * Math.PI) / 360) / clamp(cam.aspect, 1.23, 2.16)) * 180) / Math.PI -
        cam.fov) *
      mix
    // Frame the rear axle consistently in both aspect ratios by rotating
    // the lens around its optical centre, independently of the vehicle roll.
    const row = driver.air && !driver.air.crest ? 0.742 : camera.contactRow
    cam.rotateX(Math.atan((2 * row - 1) * Math.tan((cam.fov * Math.PI) / 360)))
    cam.updateProjectionMatrix()
  }
  snap = false
  if (!paint) return
  env.sky.position.copy(cam.position)
  if (mode !== 'sheet' && (dirty || (!paused && driver.time > 0 && !driver.finished)))
    renderer.render(scene, mode === 'map' || mode === 'side' || mode === 'reverse' ? ortho : cam)
  dirty = false
  $('section').textContent =
    driver.id === 'S10' && driver.s >= fixture.markers.stage11 ? 'S11　分流前坡' : labels[driver.id]
  $('meter').style.width = (100 * driver.progress) / road.total + '%'
  $('value').textContent = Math.round(driver.v * 3.6)
  document.querySelector('.tach div').style.width = Math.min(100, driver.v / 1.32) + '%'
  $('effect').textContent = driver.air
    ? '飛行'
    : driver.sliding
      ? '漂移 ' + driver.stage
      : driver.layers.length
        ? '加速 × ' + driver.layers.length
        : ''
  const done = driver.finished
  $('prompt').hidden = !((driver.time === 0 && !paused) || done)
  if (done) $('prompt').textContent = (driver.validFinish ? '完成試駕' : '定位練習完成') + '　↻ 再跑一次'
  else if (driver.time === 0) $('prompt').textContent = '按住油門起步　W ↑'
  const fork = driver.id === 'S10' && driver.edge.length - driver.s < 190
  $('notice').hidden = (!paused && !fork && !driver.recovery) || done
  $('notice').textContent = paused
    ? '已暫停　▶ 繼續'
    : driver.recovery
      ? '錯過落點　救援返回安全位置'
      : '← 左線高架　／　右線下層 →'
  if (!$('panel').hidden || !$('telemetry').hidden) {
    const hz = paused || driver.finished || !driver.time ? '—' : fps.toFixed(1)
    const text = [
      driver.id + '  ·  ' + Math.round(driver.v * 3.6) + ' km/h   ' + hz + ' FPS',
      '高度 ' +
        f.p.y.toFixed(1) +
        '   橫移 ' +
        f.u.toFixed(1) +
        '   橫坡 ' +
        ((Math.asin(f.r.y) * 180) / Math.PI).toFixed(1) +
        '°',
      '路程 ' + driver.travel.toFixed(1) + '   時間 ' + driver.time.toFixed(2) + ' s',
      '通過 ' +
        driver.gates.length +
        '/5   救援 ' +
        driver.rescues +
        '   ' +
        (driver.air ? '垂直速度 ' + driver.air.vertical.toFixed(1) : driver.branch || ''),
    ].join('\n')
    $('telemetry').textContent = text
    $('data').textContent = text + (paused || done ? '\n' + performanceText() : '')
  }
}
const active = (id, ...codes) => [...touch.values()].includes(id) || codes.some((c) => keys.has(c))
function input() {
  return {
    dir: +active('right', 'KeyD', 'ArrowRight') - active('left', 'KeyA', 'ArrowLeft'),
    gas: active('gas', 'KeyW', 'ArrowUp'),
    brake: active('brake', 'KeyS', 'ArrowDown'),
    drift: active('shift', 'ShiftLeft', 'ShiftRight'),
  }
}
function tick(dt, paint = true) {
  const action = input()
  if (!paused && !driver.finished && (driver.time || action.gas)) {
    elapsed += Math.min(dt, 0.25)
    while (elapsed + 1e-10 >= STEP) {
      driver.step(action)
      elapsed -= STEP
    }
    dirty = true
  }
  display(dt, paint)
}
const buttons = ['left', 'right', 'gas', 'brake', 'shift']
for (const id of buttons) {
  const b = $(id)
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId)
    touch.set(e.pointerId, id)
    b.classList.add('pressed')
  }
  b.onpointerup =
    b.onpointercancel =
    b.onlostpointercapture =
      (e) => {
        touch.delete(e.pointerId)
        b.classList.toggle('pressed', active(id))
      }
}
function clear() {
  keys.clear()
  touch.clear()
  buttons.forEach((id) => $(id).classList.remove('pressed'))
  if (driver.time) setPaused(true)
}
addEventListener('blur', clear)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clear()
})
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return
  if (e.code.startsWith('Arrow')) e.preventDefault()
  keys.add(e.code)
  if (!e.repeat) {
    if (e.code === 'KeyP') toggle()
    if (e.code === 'KeyR') reset()
    if (e.code === 'KeyH') $('hud').hidden = !$('hud').hidden
    if (e.code === 'Escape') {
      $('panel').hidden = true
      $('hud').hidden = false
      view('drive')
    }
  }
})
addEventListener('keyup', (e) => keys.delete(e.code))
$('settings').onclick = () => ($('panel').hidden = !$('panel').hidden)
$('close').onclick = () => ($('panel').hidden = true)
$('reset').onclick = reset
$('pause').onclick = $('toggle').onclick = toggle
$('prompt').onclick = () => {
  if (driver.finished) reset()
  else $('gas').animate([{ transform: 'scale(1.17)' }, { transform: 'scale(1)' }], 350)
}
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => view(b.dataset.view)))
document.querySelectorAll('[data-jump]').forEach((b) => (b.onclick = () => seek(+b.dataset.jump)))
$('line').onclick = () => {
  track.guide.visible = $('line').classList.toggle('active')
  dirty = true
}
$('collision').onclick = () => {
  track.bounds.visible = $('collision').classList.toggle('active')
  dirty = true
}
$('stats').onclick = () => ($('telemetry').hidden = !$('stats').classList.toggle('active'))
for (const key of ['tangents', 'normals', 'cameraGuide'])
  $(key).onclick = () => {
    track[key].visible = $(key).classList.toggle('active')
    dirty = true
  }
$('alternate').onclick = () => {
  $('alternate').textContent =
    '右線方案 ' + ($('alternate').classList.toggle('active') ? 'B' : 'A') + '　／　切換並重開'
  rebuild(road.cfg)
  reset()
}
function sliders() {
  $('sliders').replaceChildren()
  for (const [key, label, min, max, step] of [
    ['height', '拱高倍率', 0.74, 1.3, 0.02],
    ['bank', '橫坡倍率', 0, 1.35, 0.05],
    ['width', '路寬倍率', 0.8, 1.3, 0.05],
    ['gravity', '重力', 8, 15, 0.05],
    ['preview', '前視秒數', 0.2, 0.8, 0.05],
    ['roll', '滾轉跟隨', 0, 1, 0.01],
    ['damping', '鏡頭阻尼秒數', 0.06, 0.32, 0.02],
  ]) {
    const tag = document.createElement('label'),
      bar = document.createElement('input')
    Object.assign(bar, { type: 'range', min, max, step, value: C[key], id: key })
    tag.htmlFor = key
    bar.oninput = () => (tag.textContent = label + '　' + bar.value)
    bar.oninput()
    $('sliders').append(tag, bar)
  }
}
$('defaults').onclick = sliders
$('apply').onclick = () => {
  rebuild(Object.fromEntries(Object.keys(C).map((k) => [k, +$(k).value])))
  reset()
}
let prev,
  frames = 0,
  last = 0
function loop(t) {
  if (firstFrameMs === null) firstFrameMs = performance.now()
  const finished = driver.finished
  const dt = prev === undefined ? 0 : (t - prev) / 1000
  if (!paused && driver.time > 0 && !driver.finished && dt > 0 && samples.length < 36000)
    samples.push(dt * 1000)
  prev = t
  frames++
  if (t - last >= 700) {
    fps = (1000 * frames) / (t - last)
    frames = 0
    last = t
  }
  tick(dt)
  if (!finished && driver.validFinish) {
    historyRuns.push(runRecord())
    if (historyRuns.length > 3) historyRuns.shift()
  }
  requestAnimationFrame(loop)
}
addEventListener('resize', resize)
sliders()
rebuild(C)
resize()
reset()
display(0)
$('error').hidden = true
// Test harness controls wall time only. Input and physics use the normal path.
if (new URLSearchParams(location.search).has('capture')) {
  window.rr = {
    tick,
    view,
    seek,
    get driver() {
      return driver
    },
    get road() {
      return road
    },
    renderer,
    cam,
    car,
  }
} else requestAnimationFrame(loop)
