from playwright.sync_api import sync_playwright
import sys,pathlib,json,time
js="""()=>{
 const gl=R.getContext(),raw=new Uint8Array(4),res=[]
 let cnt={}
 for(const name of ['compileShader','linkProgram','texImage2D','texSubImage2D','createBuffer','createTexture','bufferData','createVertexArray']){
 let fn=gl[name].bind(gl);gl[name]=(...a)=>{cnt[name]=(cnt[name]||0)+1;return fn(...a)}}
 let od=document.createElement.bind(document);document.createElement=(s,...a)=>{if(s==='canvas')cnt.canvas=(cnt.canvas||0)+1;return od(s,...a)}
 let time=1000
 function render(id,pre=()=>{},dt=36){
   cnt={};let t=performance.now();pre();frame(time+=dt);let cpu=performance.now()-t;gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,raw)
   res.push({id,cpu:+cpu.toFixed(2),total:+(performance.now()-t).toFixed(2),draw:R.info.render.calls,tri:R.info.render.triangles,progs:R.info.programs.length,smoke:plumePool.count,sparks:embers.count,stage,boost:+boost.toFixed(2),...cnt})
 }
 render('garage');audio();render('grid',practice)
 start=Date.now()-5000;players.slice(1).forEach(p=>p.done=100);keys.KeyW=true
 function reset(){me.d=165;me.x=center(me.d);viewYaw=me.yaw=Math.atan(slope(me.d));me.v=60;boost=slow=angle=slideYaw=0}
 for(let i=0;i<4;i++)render('steady'+i,reset)
 for(let run=1;run<=3;run++){
   reset();keys.KeyD=true;keys.ShiftLeft=true
   for(let i=0;i<7;i++)render('drift'+run+'-'+i,()=>{},60)
   keys.KeyD=keys.ShiftLeft=false
   render('boost'+run)
   render('end'+run)
 }
 players.slice(1).forEach((p,i)=>{p.done=0;p.x=center(177+i*8);p.d=177+i*8})
 reset();render('rivals')
 for(const item of keysOf){
  render(item,()=>{held=item;ammo=[];auto=false;comet=0;guard=0;rescue=0;use()})
 }
 return res
}"""
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=__import__('os').getenv('CHROME','/tmp/chrome2'),args=['--no-sandbox','--enable-unsafe-swiftshader','--disable-gpu-shader-disk-cache'])
 p=b.new_page(has_touch=True,viewport={'width':480,'height':360})
 p.on('pageerror',lambda e:print(str(e)[:200]))
 p.route('**/three.min.js',lambda r:r.fulfill(path='three.min.js'))
 p.add_init_script('window.requestAnimationFrame=()=>0;Math.random=(()=>{let n=123;return ()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)})()')
 p.goto(pathlib.Path(sys.argv[1]).resolve().as_uri())
 data=p.evaluate(js)
 json.dump(data,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
 for r in data:
  if 'linkProgram' in r or r['id'].endswith('-0') or r['id'].startswith('boost'):print(r)
