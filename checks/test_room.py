"""Repeatable browser integration checks. Use PIN env var. Requires Three.js, jsQR, Playwright.
The transport below is LOCAL, including the actual game handshake, encryption and receive loop.
Students 1 and 2 are browser pages. Remaining seats are encrypted position publishers.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os,time,sys,json,re
file=Path(sys.argv[1] if len(sys.argv)>1 else 'lab.html')
url='http://127.0.0.1:8046/'+file.name
N=int(os.getenv('N',30))
pin=os.environ.get('PIN')

assert pin and 2<=N<=30
errors=[]
def check(name,v):
 print(('PASS ' if v else 'FAIL ')+name,flush=True)
 if not v:errors.append(name)
def wait(p,js,timeout=22000):p.wait_for_function(js,polling=100,timeout=timeout)
def step(p):
 p.evaluate('frame(prev+40)')
def shot(p,name):
 p.screenshot(path='/tmp/qa_'+name+'.png',timeout=12000)
def touch(p):
 session=ctx.new_cdp_session(p)
 def pt(id,selector,x,y):
  r=p.locator(selector).bounding_box()
  return dict(x=r['x']+r['width']*x,y=r['y']+r['height']*y,id=id)
 gas=pt(1,'#gas',.5,.5)
 stick=pt(2,'#stick',.78,.8)
 def event(kind,pts):
  session.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=pts))
 event('Start',[gas]);event('Start',[gas,stick])
 return event,gas,pt(2,'#stick',.78,.35)
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROME','/tmp/chrome2'),args=['--no-sandbox','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--autoplay-policy=no-user-gesture-required'])
 ctx=b.new_context(has_touch=True,viewport={'width':1024,'height':768})
 ctx.route('**/three.min.js',lambda r:r.fulfill(path=os.getenv('THREE_JS','three.min.js')))
 ctx.route('**/'+file.name+'*',lambda r:r.fulfill(path=file,content_type='text/html'))
 ctx.add_init_script("""const rafQA=window.requestAnimationFrame.bind(window);
 window.requestAnimationFrame=fn=>fn.name==='frame'?0:rafQA(fn);
 window.WebSocket=class{
 constructor(){this.readyState=1;this.bus=new BroadcastChannel('qa');this.bus.onmessage=e=>this.onmessage({data:e.data});setTimeout(()=>this.onopen(),25)}
 send(a){let x=a[0]===16?[32,2,0,0]:a[0]===130?[144,3,0,1,0]:null;if(x)setTimeout(()=>this.onmessage({data:new Uint8Array(x).buffer}),10);if(a[0]===48)this.bus.postMessage(a.buffer)}
 close(){this.bus.close();this.onclose()}
 }""")
 def make(u=url):
  p=ctx.new_page()
  p.on('pageerror',lambda e:(print('JS error',str(e)[:200],flush=True),errors.append(str(e)[:200])))
  p.goto(u,timeout=45000)
  step(p)
  return p
 if 'multi' not in sys.argv:
  for grade in (4,6):
   p=make()
   p.evaluate("(g)=>{mode(0);chooseGrade(g);chooseLap(3);practice();start=Date.now()-5500}",int(grade==6))
   step(p)
   check('P%d solo 3 laps, 30 three-way questions, correct letter counts'%grade,p.evaluate("""solo&&players.length===6&&rounds.flat().length===30&&rounds.flat().every(q=>q.opts.includes(q.a)&&q.opts.every(v=>v.length===q.a.length)&&new Set(q.opts).size===3)"""))
   p.evaluate("turn=deck.findIndex(q=>q.listen);me.d=gate(turn)-700;me.x=center(me.d);until=0;signs();audio()")
   step(p)
   check('P%d word replay'%grade,p.evaluate("async()=>{let q=deck[turn];await readWord(q);let old=speaking;await readWord(q);return !!old&&!!speaking&&old!==speaking&&currentListen===q}"))
   if grade==6:
    p.evaluate('me.d=10;turn=0;me.x=center(10);me.v=72;keys={};boost=slow=0')
    event,gas,release=touch(p)
    check('Touch drift fully charged',p.evaluate("()=>{for(let i=0;i<82;i++)control(.016);return stage===3&&sliding}"))
    event('Move',[gas,release])
    p.evaluate('control(.016)')
    check('Touch release bonus',p.evaluate('boost>2&&!sliding'))
    event('End',[])
    check('Pad stacks, forward UV',p.evaluate("""()=>{let p=pads[0];me.d=p.d;me.x=surface(me.d,p.lane);routePlay(2000,.01);let uv=p.m.geometry.attributes.uv;return uv.getY(0)<uv.getY(uv.count-1)&&layers.length>=2}"""))
    check('Magnet cross-lane collection',p.evaluate("""()=>{let n=coinTotal;me.d=0;me.x=center(0)-16;held='磁石';use();for(let i=0;i<80;i++)moneyRun(i*16,.016);return coinTotal>=n+4}"""))
    check('Rank rewards',p.evaluate("Array.from({length:500},()=>prize(1,0)).every(x=>['磁石','香蕉皮','錢袋'].includes(x))&&Array.from({length:500},()=>prize(6,0)).includes('彗星')"))
    bad=p.evaluate("""()=>{let fail=[];for(let item of keysOf){
      let r=players[1];r.d=me.d+30;r.reserve='護盾';r.stun=r.blind=0;auto=shield=false;comet=boost=star=magnet=gold=phantom=shark=feather=hop=reel=0;ammo=[];let a=traps.length,b=shots.length,c=discs.length,d=coinTotal
      queued=item;reel=.01;roll(.02);use()
      let res={'彗星':comet&&auto,'炸彈':shots.length>b,'香蕉皮':traps.length>a,'氮氣':boost,'護盾':shield,'火箭':auto,'旋風':players.some(r=>r.stun>performance.now()),'磁石':magnet,'冰晶':r.stun,'星核':star,'雷電':players.some(r=>r.stun>performance.now()),'墨雨':r.blind,'三蕉':traps.length>a&&held==='香蕉皮','三連焰':boost&&held==='氮氣','金焰':gold,'吞吞':shark,'汽笛':shield&&r.stun,'八寶':coinTotal>d&&held,'錢袋':coinTotal===d+5,'飛羽':hop&&magnet&&guard&&feather&&boost,'幻影':phantom&&held==='護盾'};if(!(res[item]??(discs.length>c)))fail.push(item)
    }return fail}""")
    check('All item activations '+str(bad),not bad)
   p.close()
 if 'solo' in sys.argv:sys.exit(bool(errors))
 h=make()
 h.evaluate("pin=>{gateLogin();$('pass').value=pin;$('auth').requestSubmit()}",pin)
 wait(h,"online&&!!$('scan')")
 h.add_script_tag(path=os.getenv('JSQR','node_modules/jsqr/dist/jsQR.js'))
 qr="()=>{let c=$('scan');return jsQR(c.getContext('2d').getImageData(0,0,c.width,c.height).data,c.width,c.height).data}"
 invite=h.evaluate(qr);room=h.evaluate('room')
 check('Teacher login, autogenerated QR to same room',invite.startswith(url) and room in invite and len(room)==6)
 warm=h.evaluate("typeof window.isWarm==='function'")
 p=make(invite)
 wait(p,'roster.some(o=>o.id===uid)')
 check('QR admission, no start with 1',h.evaluate("roster.length===1&&$('go').disabled"))
 if warm:
  wait(p,'isWarm()&&players.length===6')
  p.wait_for_timeout(1300)
  p.evaluate("keys.KeyW=1")
  for _ in range(3):step(p)
  check("AI warm-up moving",p.evaluate("me.v>0&&players.some(o=>o!==me&&o.d>0)"))
  shot(p,'warm')
 q=make()
 q.evaluate("n=>{mode(1);$('pin').value=n;$('joinForm').requestSubmit()}",room)
 wait(q,'roster.some(o=>o.id===uid)')
 wait(h,"!$('go').disabled")
 check('Manual code, 2 racers enough',h.evaluate('roster.length===2'))
 h.evaluate('chooseGrade(1);chooseLap(2);selectMap(1)')
 wait(p,'pendingRace?.grade===6&&pendingRace?.course===1&&pendingRace?.laps===2' if warm else 'grade===6&&course===1&&laps===2')
 check('Teacher changes P6, city, 2 laps; same QR',invite==h.evaluate(qr))
 ns='odyssey-practice-v1-' if warm else 'odyssey-2026-room-'
 h.evaluate("""async([n,ns])=>{window.sim=[];for(let i=0;i<n;i++){
 let id=randomId(),bot={id};sim.push(bot);bot.tx=await channel(ns+room,v=>{if(v.j==='host'){bot.size=v.r.length;bot.start=v.start}},msg=>{if(!msg)setTimeout(()=>bot.tx({j:'join',id,c:1,ts:Date.now()}),50)})}}""",[N-2,ns])
 wait(h,'roster.length==='+str(N))
 wait(p,'roster.length==='+str(N))
 check('%d encrypted room seats'%N,h.evaluate('new Set(roster.map(o=>o.num)).size===roster.length'))
 step(h);shot(h,'lobby')
 if warm:
  event,gas,release=touch(p)
  p.evaluate("""()=>{me.v=50;boost=slow=0;for(let i=0;i<50;i++)control(.016);collect(5);held='磁石';use();held='飛羽';turn=2;me.correct=2;layerQA=layers.length;shots.length=0}""")
  check('Practice drift + magnet + coins + held feather',p.evaluate("sliding&&magnet&&coinTotal>=5&&held==='飛羽'&&touchGas"))
  check('Practice did not publish positions',h.evaluate('snapshots.size===0'))
 h.evaluate('goRace()')
 for t in [q,p]:
  wait(t,'live&&!solo&&players.length==='+str(N))
  step(t)
 check('Identical teacher clock and quiz',h.evaluate('[start,roomSeed,grade,course,laps,rounds]')==p.evaluate('[start,roomSeed,grade,course,laps,rounds]')==q.evaluate('[start,roomSeed,grade,course,laps,rounds]'))
 check('Official reset',p.evaluate("""me.d===0&&me.v===0&&me.lap===0&&me.correct===0&&turn===0&&!boost&&!held&&!shield&&!star&&!comet&&!magnet&&!sliding&&!touchGas&&!steering&&!keys.KeyW&&!coinTotal&&!layers.length&&!ammo.length&&!shots.length&&!discs.length&&!traps.length&&!ended&&!solo&&players.every(o=>o.id&&Number.isFinite(o.x))"""))
 if warm:event('End',[])
 shot(p,'countdown')
 wait(h,'sim.every(b=>b.start&&b.size===roster.length)')
 h.evaluate("sim.forEach((b,i)=>b.tx({j:'p',h:uid,k:roomSeed,id:b.id,t:Date.now(),d:40+i*10,x:0,v:70,a:0,f:0,q:0,b:0,m:0}))")
 wait(p,'snapshots.size>='+str(N-1))
 check('All peer packets',p.evaluate('snapshots.size===players.length-1'))
 wait(p,'Date.now()+offset>start')
 step(p)
 check('No premature drive',p.evaluate('me.d===0&&me.v===0'))
 p.keyboard.down('w')
 for _ in range(4):step(p)
 p.keyboard.up('w')
 check('Official race can accelerate',p.evaluate('me.v>0&&me.d>0&&cars.filter(a=>a.visible).length<=7'))
 shot(p,'race')
 p.evaluate("meter.click()")
 for j,tab in enumerate((p,q)):
  tab.evaluate("""i=>{me.d=500+i*14;me.x=center(me.d);me.v=51;touchGas=true;keys.slide=true;steering=.31;held='磁石';use();}""",j)
 for _ in range(12):
  for tab in (p,q):step(tab)
 check("Both players drift with magnet in official heat",all(tab.evaluate('sliding&&stage>=1&&magnet>0&&sparkList.length>0') for tab in (p,q)))
 for tab in (p,q):tab.evaluate("keys.slide=false;steering=0;held='炸彈';use();frame(prev+60)")
 check("Both boost and cast",all(tab.evaluate('boost>0&&shots.length>0') for tab in (p,q)))
 step(p)
 print(p.evaluate("readout.textContent"))
 check("Stats visible",p.evaluate("!readout.hidden&&readout.textContent.includes('P95')"))
 p.evaluate("meter.click()")
 check("Stats off",p.evaluate('readout.hidden'))
 h.evaluate('broadcast();broadcast()')
 p.wait_for_timeout(350)
 check("Duplicate start did not reset",p.evaluate('me.d>500&&boost>0'))
 if warm:
  h.evaluate('reopenLobby()')
  wait(p,'isWarm()&&players.length===6')
  check('Rematch same QR',h.evaluate(qr)==invite)
  h.evaluate('goRace()')
  wait(p,'live&&!solo&&players.length==='+str(N))
  check('Next heat',p.evaluate('me.d===0&&turn===0&&me.v===0&&!coinTotal'))
 print('errors',errors,flush=True)
 b.close()
 sys.exit(bool(errors))
