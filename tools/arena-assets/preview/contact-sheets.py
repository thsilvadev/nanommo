# Joins the strips of vfx-bench.mjs into one sheet per weapon: contact-sheets.py STRIPS OUT [group…], STRIPS holding a green_grounds/ and a kwaioua_forest/.
# Strips: GPU=1 REGION=green_grounds node tools/arena-assets/preview/vfx-bench.mjs STRIPS/green_grounds skill: (and the same for kwaioua_forest).
import sys,os,json
from PIL import Image,ImageDraw,ImageFont
S,OUT=sys.argv[1],sys.argv[2];only=sys.argv[3:]
os.makedirs(OUT,exist_ok=True)
t=json.load(open('skill_trees.json'));G={}
for k,l in [*t['trees'].items()]: G[k]=['skill-'+s['id'] for s in l]
G['monsters']=['skill-'+s['id'] for s in t['monsterSkills']];G['essences']=['skill-'+s['id'] for s in t['essenceSkills']]
names=sorted({f[:-4] for f in os.listdir(S+'/green_grounds') if f.endswith('.png')})
st=[n for n in names if n.startswith('status-')];G['statuses-1']=st[:18];G['statuses-2']=st[18:36];G['statuses-3']=st[36:]
G['attacks-items']=[n for n in names if n.split('-')[0] in('attack','event','throw')]
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',15)
W,H=330,206
for g,l in G.items():
    if only and g not in only: continue
    rows=[n for n in l if os.path.exists(f'{S}/green_grounds/{n}.png')]
    if not rows: continue
    fr=[1,3,4] if not g.startswith('status') else [2,5,6]
    for part in range(0,len(rows),8):
        r=rows[part:part+8];im=Image.new('RGB',(W*6,(H+20)*len(r)),'#1a1420');d=ImageDraw.Draw(im)
        for y,n in enumerate(r):
            d.text((6,y*(H+20)+1),n,font=F,fill='#f3e6c8')
            for x,reg in enumerate(['green_grounds','kwaioua_forest']):
                p=f'{S}/{reg}/{n}.png'
                if not os.path.exists(p): continue
                s=Image.open(p).convert('RGB')
                for i,k in enumerate(fr):
                    c=s.crop(((k%4)*640+56,(k//4)*360+20,(k%4)*640+584,(k//4)*360+350)).resize((W,H),Image.LANCZOS)
                    im.paste(c,((x*3+i)*W,y*(H+20)+20))
        im.save(f'{OUT}/{g}{"" if len(rows)<=8 else "-"+str(part//8+1)}.jpg',quality=88)
