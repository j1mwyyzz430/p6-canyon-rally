"""Drive by actual key/touch events, export raw input and contact logs. No pose writes."""
import argparse
import csv
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://127.0.0.1:3172/')
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--film', action='store_true')
parser.add_argument('--touch', action='store_true')
parser.add_argument('--right', action='store_true')
parser.add_argument('--four', action='store_true')
parser.add_argument('--trial', type=int, default=0)
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
tag = ('R' if args.right else 'L') + ('-43' if args.four else '-169')
if args.trial:
    tag += '-trial' + str(args.trial)
width, height = ((800, 600) if args.four else (960, 540)) if args.film else ((1024, 768) if args.four else (1280, 720))
fps = 30
# One anchor at source F6924 for all comparisons (hypothesis). Do not retime later frames.
marks = {s * fps - 3361: str(s) for s in [115, 117, 119, 120, 123, 126, 129, 133, 135, 138, 142, 146, 150, 152]}
marks[101] = 'launch'
marks[206] = 'touch'
marks[1222] = 'exit'
commands = {0: 0, 432: -1, 447: 0, 819 + args.trial * 3: 1 if args.right else -1,
            (843 if args.right else 849) + args.trial * 3: 0}
if args.film:
    vid = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(fps),
                            '-f', 'image2pipe', '-vcodec', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264',
                            '-threads', '2', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-crf', '19',
                            '-movflags', '+faststart', str(args.out / (tag+'.mp4'))], stdin=subprocess.PIPE)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/chromium'),
                                 args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--enable-webgl'])
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=args.touch)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(args.url+'?capture')
    page.wait_for_function('!!window.rr', timeout=20000)
    session = page.context.new_cdp_session(page)

    def point(name, identifier):
        box = page.locator('#'+name).bounding_box()
        return dict(x=box['x']+box['width']/2, y=box['y']+box['height']/2, id=identifier)

    def touch(kind, points):
        session.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points})

    def shot(name):
        page.screenshot(path=args.out / (tag+'-'+name+'.jpg'), quality=94)

    def direction(new):
        if args.touch:
            if new:
                touch('touchStart', [gas, point('right' if new > 0 else 'left', 2)])
            elif old:
                # CDP touchEnd releases all fingers. Re-press gas before the next physics step.
                touch('touchEnd', [])
                touch('touchStart', [gas])
            assert page.locator('.pressed').count() == 1 + abs(new)
        else:
            if old:
                page.keyboard.up('d' if old > 0 else 'a')
            if new:
                page.keyboard.down('d' if new > 0 else 'a')

    if args.touch:
        gas = point('gas', 1)
        touch('touchStart', [gas])
    else:
        page.keyboard.down('w')
    old = 0
    trace = []
    for frame in range(fps*60):
        if frame in commands:
            direction(commands[frame])
            old = commands[frame]
        n = frame + 1
        info = page.evaluate("""paint=>{
            rr.tick(1/30,paint)
            const d=rr.driver, f=d.pose
            return [d.finished||d.failed, d.time,d.id,d.s,d.u,d.v,...f.p.toArray(),
                Math.asin(f.t.y),Math.asin(f.r.y),d.angle+d.yaw,d.gates.length,d.layers.length]
        }""", args.film or n in marks)
        trace.append([frame, 'touch' if args.touch else 'keyboard', 1, old, 0, 0, *info[1:]])
        if args.film:
            vid.stdin.write(page.screenshot(type='jpeg', quality=91))
        if n in marks and not args.trial:
            if not args.film:
                shot(marks[n])
                page.keyboard.press('h')
                shot(marks[n]+'-clean')
                page.keyboard.press('h')
            print(tag, n, marks[n], flush=True)
        if info[0]:
            break
    if args.touch:
        touch('touchEnd', [])
    else:
        page.keyboard.up('w')
    if args.film:
        vid.stdin.close()
        assert vid.wait() == 0
    state = page.evaluate("""()=>{const d=rr.driver;return {duration:d.time,travel:d.travel,
        valid:d.validFinish,rescues:d.rescues,gates:d.gates,events:d.events}}""")
    state['frames'] = len(trace)
    state['cadence'] = fps
    print(tag, state['duration'], state['gates'], flush=True)
    (args.out / (tag+'.json')).write_text(json.dumps(state, indent=2))
    with (args.out / (tag+'.csv')).open('w') as f:
        out = csv.writer(f)
        out.writerow('inputFrame,device,gas,dir,brake,drift,endTime,edge,s,u,speed,x,y,z,pitchRad,rollRad,yawRad,gates,layers'.split(','))
        out.writerows(trace)
    assert not errors, errors
    assert state['valid'] and not state['rescues'] and state['gates'][2] == 'fork/'+tag[0], state
    assert not any(e['type']=='rail' for e in state['events'])
