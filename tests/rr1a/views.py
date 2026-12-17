"""Additional orbital inspection angles and a keyboard-only miss / recovery check."""
import argparse
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--url', default='http://127.0.0.1:3171/')
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/chromium'),
                           args=['--enable-unsafe-swiftshader'])
    p = b.new_page(viewport={'width': 1280, 'height': 720})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(args.url + '?capture')
    p.wait_for_function('!!window.rr')

    def shot(name):
        p.screenshot(path=args.out / (name + '.jpg'), quality=94)

    p.keyboard.press('h')
    for name, eye, target in [
        ('junction', [240, 167, -1220], [40, 28, -1470]),
        ('overpass', [-50, 28, -1380], [44, 33, -1470]),
        ('flyover', [500, 325, -290], [108, 81, -657]),
        ('gap', [195, 106, 136], [0, 15, -143]),
    ]:
        p.evaluate("""([eye,target])=>{
            rr.view("orbit");
            rr.cam.position.set(...eye);
            rr.cam.lookAt(...target);
            rr.tick(.01)
        }""", [eye, target])
        shot(name)
    p.keyboard.press('h')
    p.keyboard.press('r')
    p.keyboard.down('w')

    def advance(n):
        p.evaluate("n=>{for(let i=1;i<=n;i++)rr.tick(1/30,i===n)}", n)

    advance(120)
    p.keyboard.down('d')
    advance(150)
    p.keyboard.up('d')
    advance(50)
    assert p.evaluate('!!rr.driver.recovery')
    assert '救援' in p.locator('#notice').inner_text()
    shot('rescue')
    p.keyboard.press('p')
    frozen = p.evaluate('rr.driver.pose.p')
    advance(30)
    assert p.evaluate('rr.driver.pose.p') == frozen
    p.keyboard.press('p')
    advance(86)
    shot('returned')
    advance(236)
    p.keyboard.up('w')
    events = p.evaluate('rr.driver.events')
    assert [e['type'] for e in events] == ['launch', 'miss', 'rescued', 'launch', 'land'], events
    assert not errors, errors
    (args.out / 'rescue.json').write_text(json.dumps(events, indent=2))
