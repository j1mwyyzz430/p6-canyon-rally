"""Render one uninterrupted run per rate on a small WebGL target. Not a benchmark."""
import argparse
import csv
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--url', default='http://127.0.0.1:3172/')
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw, (args.out / 'draws.csv').open('w') as f:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/chromium'), args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--enable-webgl'])
    page = b.new_page(viewport={'width': 160, 'height': 90})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(args.url+'?capture')
    page.wait_for_function('!!window.rr')
    out = csv.writer(f)
    out.writerow(['route','hz','renders','time','distance','gates','width','height'])
    for direction in ['a','d']:
        original = None
        for hz in [30,60,120]:
            page.keyboard.press('r')
            page.keyboard.down('w')
            before = page.evaluate('rr.renderer.info.render.frame')
            t = 0
            for end, event in [(14.4,'a'),(14.9,None),(27.3,direction),(28.3 if direction=='a' else 28.1,None),(44,None)]:
                remaining = round((end-t)*hz)
                while remaining:
                    batch = min(remaining,120)
                    done = page.evaluate("""([count,rate])=>{
                      for(let i=0;i<count&&!rr.driver.finished;i++)rr.tick(1/rate)
                      return rr.driver.finished
                    }""",[batch,hz])
                    remaining -= batch
                    if done:
                        break
                if event:
                    page.keyboard.down(event)
                else:
                    page.keyboard.up('a')
                    page.keyboard.up('d')
                t = end
            page.keyboard.up('w')
            result = page.evaluate("""()=>{let d=rr.driver;return [rr.renderer.info.render.frame,d.time,d.travel,d.gates,d.events,d.validFinish]}""")
            frame, duration, distance, gates, events, valid = result
            assert valid and not errors and abs(frame-before-duration*hz)<=2, (frame,before,duration,hz,errors)
            if original:
                assert original == events
            original = events
            out.writerow([gates[2],hz,frame-before,duration,distance,'|'.join(gates),160,90])
            f.flush()
            print(direction, hz, frame-before, duration,flush=True)
