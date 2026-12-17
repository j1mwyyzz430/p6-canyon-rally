"""Additional orbital inspection angles and a keyboard-only miss / recovery check."""
import argparse
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--url', default='http://127.0.0.1:3172/')
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/chromium'),
                           args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--enable-webgl'])
    p = b.new_page(viewport={'width': 1280, 'height': 720})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(args.url + '?capture')
    p.wait_for_function('!!window.rr')

    def shot(name):
        p.screenshot(path=args.out / (name + '.jpg'), quality=94)

    p.keyboard.press('h')
    for name, eye, target in [
        ('junction', [-289, 136, 0], [-462, 21, 134]),
        ('overpass', [-531, -1, 56], [-449, 24, 144]),
        ('flyover', [313, 406, -300], [-124, 165, -643]),
        ('arch-front', [-171, 151, -77], [-180, 62, -602]),
        ('lower-turn', [-601, 48, -183], [-529, -18, 55]),
        ('exit-profile', [-557, 23, 370], [-465, 5, 390]),
        ('gap', [204, 89, 42], [0, 10, -96]),
        ('overview', [-254, 531, 708], [-230, 91, -310]),
        ('side-ribs', [-714, 37, 82], [-460, 4, 160]),
        ('deck', [-619, 24, 393], [-487, 11, 197]),
    ]:
        p.evaluate("""([eye,target])=>{
            rr.view("orbit");
            rr.cam.position.set(...eye);
            rr.cam.lookAt(...target);
            rr.tick(.01)
        }""", [eye, target])
        shot(name)
    p.keyboard.press('h')
    for mode in ['map','side','reverse','sheet']:
        p.evaluate("mode=>{rr.view(mode);rr.tick(.01)}",mode)
        p.screenshot(path=args.out / (mode+'.png'))
    p.keyboard.press('r')
    p.keyboard.down('w')

    def advance(n):
        p.evaluate("n=>{for(let i=1;i<=n;i++)rr.tick(1/30,i===n)}", n)

    advance(120)
    p.keyboard.down('d')
    advance(150)
    p.keyboard.up('d')
    advance(23)
    assert p.evaluate('!!rr.driver.recovery')
    assert '救援' in p.locator('#notice').inner_text()
    shot('rescue')
    p.keyboard.press('p')
    frozen = p.evaluate('rr.driver.pose.p')
    advance(30)
    assert p.evaluate('rr.driver.pose.p') == frozen
    p.keyboard.press('p')
    advance(76)
    shot('returned')
    advance(245)
    p.keyboard.up('w')
    events = p.evaluate('rr.driver.events')
    assert [e['type'] for e in events] == ['launch', 'miss', 'rescued', 'launch', 'land'], events
    p.evaluate('''()=>{
      for(const id of ['line','normals','tangents','cameraGuide','collision'])document.getElementById(id).click()
      rr.view('orbit');rr.cam.position.set(43,57,-171);rr.cam.lookAt(0,-10,-233);rr.tick(.01)
    }''')
    shot('debug')
    for expected in [True,False]:
        p.evaluate("document.querySelector('#alternate').click();rr.tick(0)")
        assert p.evaluate("rr.road.cfg.alternate") == expected
    assert not errors, errors
    (args.out / 'rescue.json').write_text(json.dumps(events, indent=2))
