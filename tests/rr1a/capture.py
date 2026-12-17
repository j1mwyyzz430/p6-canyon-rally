"""Playwright uses keyboard events, with the simulation clock advanced one output frame at a time."""
import argparse, json, os, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

ap=argparse.ArgumentParser()
ap.add_argument('--url',default='http://127.0.0.1:3171/')
ap.add_argument('--out',type=Path,required=True)
ap.add_argument('--film',action='store_true')
ap.add_argument('--right',action='store_true')
ap.add_argument('--four',action='store_true')
ap.add_argument('--fps',type=int,default=24)
args=ap.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
tag=('R' if args.right else 'L')+('-43' if args.four else '-169')
width,height=(960,540) if args.film else (1024,768) if args.four else (1280,720)
if args.film:
    vid=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-framerate',str(args.fps),'-f','image2pipe','-vcodec','mjpeg','-i','-','-an','-c:v','libx264','-threads','2','-preset','veryfast','-pix_fmt','yuv420p','-crf','18','-movflags','+faststart',str(args.out/(tag+'.mp4'))],stdin=subprocess.PIPE)
def shot(name):
    page.screenshot(path=args.out/(tag+'-'+name+'.jpg'),quality=93)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport=dict(width=width,height=height))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(args.url+'?capture')
    page.wait_for_function("!!window.rr",timeout=12000)
    shot('start')
    page.keyboard.down('w')
    fps=args.fps
    # Choose a branch by steering during the approach. No position or speed overrides.
    route='d' if args.right else 'a'
    marks={3.375:'launch',5.375:'air',8.125:'touch',11:'climb',14.75:'summit',16.75:'bank',21.375:'choice',25.5:'split',29.75:'cross',31.25:'bridge',36.25:'merge'}
    steer=False
    for n in range(1,fps*60+1):
        # Only control keys. The driver selects its road from its lateral position.
        done,turn=page.evaluate('''([dt,paint])=>{
            rr.tick(dt,paint)
            const d=rr.driver, distance=d.edge.length-d.s
            return [d.finished||d.failed,d.id==='S10'&&distance<118&&distance>81]
        }''',[1/fps,args.film or n/fps in marks])
        if steer!=turn:
            (page.keyboard.down if turn else page.keyboard.up)(route)
            steer=turn
        if args.film:
            jpg=page.screenshot(type='jpeg',quality=90)
            vid.stdin.write(jpg)
        if n/fps in marks:
            shot(marks[n/fps])
            if not args.film:
                page.keyboard.press('h');shot(marks[n/fps]+'-clean');page.keyboard.press('h')
            print(tag,n/fps,marks[n/fps],flush=True)
        if done:break
    page.keyboard.up('w')
    page.evaluate('rr.tick(0)')
    shot('result')
    state=page.evaluate('''()=>{const d=rr.driver;return {duration:d.time,travel:d.travel,finished:d.finished,valid:d.validFinish,rescues:d.rescues,gates:d.gates,events:d.events}}''')
    times=[e['time'] for e in state['events'] if e['type'] in ('launch','land','fork','finish')]
    state['sectors']=[round(b-a,5) for a,b in zip(times,times[1:])]
    state['elapsedFromLaunch']=round(times[-1]-times[0],5)
    print(json.dumps(state),flush=True)
    (args.out/(tag+'.json')).write_text(json.dumps(state,indent=2))
    if args.film:
        vid.stdin.close()
        assert vid.wait()==0
    assert not errors,errors
    assert state['finished'] and state['valid'] and not state['rescues'] and [e['id'] for e in state['events'] if e['type']=='fork']==[tag[0]]
    assert [e['type'] for e in state['events'] if e['type']!='boost']==['launch','land','fork','merge','finish']
