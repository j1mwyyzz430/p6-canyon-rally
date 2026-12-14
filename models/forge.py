import bpy as b,json
if not b.app.background: raise RuntimeError("Use blender --background --factory-startup --python forge.py")
b.ops.wm.read_factory_settings(use_empty=True)
data={}
def part(name,m,x,y,z,w,h,l,r=.06,tilt=0,bank=0):
 b.ops.mesh.primitive_cube_add(size=1,location=(x,-z,y))
 o=b.context.object;o.name=name;o.dimensions=(w,l,h)
 b.ops.object.transform_apply(location=False,rotation=False,scale=True)
 mod=o.modifiers.new('Edge radius','BEVEL');mod.width=min(r,w*.45,h*.45,l*.45);mod.segments=3
 b.ops.object.modifier_apply(modifier=mod.name)
 o.rotation_euler=(-tilt,bank,0)
 b.context.view_layer.update()
 a,idx=data.setdefault(m,[[],[]]);n=len(a)//3
 for v in o.data.vertices:
  p=o.matrix_world@v.co;a.extend(round(f,3) for f in [p.x,p.z,-p.y])
 for f in o.data.loop_triangles:idx.extend(n+i for i in f.vertices)
part('Diffuser','carbon',0,.36,0,1.9,.34,3.12,.16)
part('Monocoque','paint',0,.68,0,1.76,.65,2.94,.27)
part('Seat','carbon',0,.99,.26,1.24,.44,1.35,.2)
part('Front wing','paint',0,.56,-1.47,2.35,.28,.56,.12)
part('Tail light','light',0,.84,1.443,1.46,.105,.08)
part('Spoiler','paint',0,1.43,1.33,2.69,.16,.61,.07,.12)
part('Blade','carbon',0,1.4,1.62,2.5,.09,.09)
for k in (-1,1):
 part('Endplate','paint',1.3*k,1.5,1.3,.12,.47,.82,.06,.18,-k*.14)
 part('Intake','paint',k*.87,.72,-.04,.49,.62,1.25,.18)
 part('Upright','carbon',k*.67,1.2,1.2,.13,.48,.27,.06,-.23)
 part('Rear lamp','light',k*.62,.75,1.45,.27,.2,.085)
 part('Livery','ivory',k*.29,1.516,1.32,.17,.024,.6,.01,.12)
 part('Skid','carbon',k*1.02,.42,0,.27,.19,1.39)
 part('Fin','ivory',k*.77,.68,1.41,.1,.33,.15,.04,0,-k*.24)
 part('Rail','board',k*1.34,-.04,0,.24,.24,4,.1)
 part('Kicktail','board',k*.69,.03,1.99,1.36,.16,.72,.07,.35)
 part('Tip','board',k*.69,.03,-1.99,1.36,.16,.72,.07,-.35)
part('Deck','board',0,-.09,0,2.82,.2,3.78,.1)
json.dump(data,open('chassis.json','w'),separators=(',',':'))
