"""Browser smoke and instrumentation on the real-time build (no capture clock)."""
from pathlib import Path
import argparse, json, math, os, statistics
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument('--out',type=Path,required=True)
parser.add_argument('--url',default='http://127.0.0.1:3172/')
args=parser.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader'])
    p=browser.new_page(viewport={'width':1024,'height':768},has_touch=True)
    p.set_default_timeout(20000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('response',lambda r:errors.append([r.url,r.status]) if r.status>=400 else None)
    p.goto(args.url)
    p.wait_for_selector('#error',state='hidden')
    def shot(name):
        p.screenshot(path=args.out/(name+'.png'))
    def tap(element):
        p.locator(element).tap()
    def mode(name):
        tap('[data-view="'+name+'"]')
        tap('#close')
        p.wait_for_timeout(600)
    tap('#settings')
    tap('#line');tap('#collision')
    tap('[data-jump="1"]')
    shot('inspector')
    tap('#collision')
    mode('map');shot('plan')
    tap('#settings');mode('side');shot('side')
    tap('#settings');mode('sheet');shot('section')
    tap('#settings');mode('orbit')
    p.mouse.move(426,305);p.mouse.down();p.mouse.move(650,373,steps=10);p.mouse.up()
    shot('orbit')
    tap('#settings');tap('#line')
    tap('summary')
    p.locator('#bank').fill('0.8')
    tap('#apply')
    assert p.locator('#bank').input_value()=='0.8'
    tap('#defaults');tap('#apply');tap('#close')
    p.wait_for_function("document.querySelector('#value').innerText==='0'")
    # Real touch events, including steering and gas held together.
    session=p.context.new_cdp_session(p)
    def pos(id,num):
        b=p.locator('#'+id).bounding_box()
        return {'x':b['x']+b['width']/2,'y':b['y']+b['height']/2,'id':num}
    gas,right=pos('gas',1),pos('right',2)
    def touch(name,points):
        session.send('Input.dispatchTouchEvent',{'type':name,'touchPoints':points})
    touch('touchStart',[gas,right])
    p.wait_for_function("Number(document.querySelector('#value').innerText)>5")
    assert p.locator('.pressed').count()==2
    touch('touchEnd',[])
    tap('#pause');p.wait_for_selector('#notice')
    v=p.locator('#value').inner_text();p.wait_for_timeout(500)
    assert p.locator('#value').inner_text()==v
    tap('#reset')
    p.keyboard.down('w')
    p.wait_for_function("Number(document.querySelector('#value').innerText)>150")
    frames=p.evaluate('''async()=>{const a=[];for(let i=0;i<61;i++)a.push(await new Promise(requestAnimationFrame));return a}''')
    p.keyboard.up('w')
    gaps=[round(b-a,2) for a,b in zip(frames,frames[1:])]
    gl=p.evaluate("""()=>{const c=document.querySelector('#screen'),g=c.getContext('webgl2')||c.getContext('webgl');return [g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),c.width,c.height]}""")
    result={'Chromium':browser.version,'GPU':gl,'FPS':round(1000/statistics.mean(gaps),2),'ms':gaps,'errors':errors}
    for n in [50,95,99,100]:result['p'+str(n)]=sorted(gaps)[math.ceil(len(gaps)*n/100)-1]
    for n in [33.3,50,100]:result['over'+str(n)]=sum(x>n for x in gaps)
    print(result)
    (args.out/'performance.json').write_text(json.dumps(result,indent=2))
    assert not errors
