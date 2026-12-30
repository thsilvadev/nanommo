"""python3 layout.py <out.png>: the whole map as a shaded relief sketch, positions only, none of the old art. 5:4 (the extra 1.25 columns are cloud)."""
import json, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
P=118; W,H=int(16.25*P),13*P; rng=np.random.default_rng(7)
def noise(scales,seed):
    r=np.random.default_rng(seed); o=np.zeros((H,W))
    for s,a in scales:
        g=r.random((int(H/s)+3,int(W/s)+3)); o+=a*(np.asarray(Image.fromarray((g*255).astype('uint8')).resize((int((W/s+3)*s),int((H/s+3)*s)),Image.BICUBIC),float)[:H,:W]/255-.5)
    return o
cells={(k['x']+7,6-k['y']):k['terrain'] for k in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'cells.json')))}
C={'sea':(12,58,104),'deep-water':(16,92,138),'river':(48,182,205),'coast':(70,150,80),'strip':(150,175,85),'town':(205,180,130),'wasteland':(122,106,92),'red-hills':(176,82,48),'snow':(236,242,250),'barrier':(120,116,112),'field':(150,185,70),'meadow':(150,190,62),'pass':(120,116,112),'wall-gate':(110,150,70),'night-ruins':(34,92,84),'jungle':(44,120,44),'beach':(236,212,150),'bridge':(110,150,70),'night-forest':(22,84,74),'island':(110,160,70),'cloud':(228,232,240)}
T=dict(cells)
for c in (0,): 
    for r in range(2,7): T[(c,r)]='sea'
T[(6,9)]='river'; T[(9,6)]='cloud'
for r in range(13): T[(15,r)]=T[(16,r)]='cloud'
yy,xx=np.mgrid[0:H,0:W]
wx=xx/P+noise([(170,.95),(70,.42),(26,.16)],1); wy=yy/P+noise([(170,.95),(70,.42),(26,.16)],2)
ci=np.clip(np.floor(wx),0,16).astype(int); ri=np.clip(np.floor(wy),0,12).astype(int)
names=sorted(C); idx=np.zeros((13,17),int)
for (c,r),t in T.items(): idx[r,c]=names.index(t)
lab=idx[ri,ci]; pal=np.array([C[n] for n in names],float)
WATER=[names.index(n) for n in ('sea','deep-water','river')]
# shapes the squares do not say
def poly(fn):
    m=Image.new('L',(W,H)); fn(ImageDraw.Draw(m)); a=np.asarray(m.filter(ImageFilter.GaussianBlur(5)),float)/255
    return a+noise([(40,.35),(14,.2)],9)>.5
S=lambda pts:[(int(x*P),int(y*P)) for x,y in pts]
strip=poly(lambda d:d.line(S([(.8,1.7),(.72,2.4),(.85,3.2),(.75,4.2),(.86,5.2),(.75,6.2),(.95,7.1)]),fill=255,width=int(.36*P),joint='curve'))
lab[strip]=names.index('strip')
# closed all along: no water between the strip and the river's bank, nor at either end
fill=(xx>.75*P)&(xx<1.7*P)&(yy>1.85*P)&(yy<7.2*P); lab[fill&np.isin(lab,WATER)]=names.index('strip')
river=poly(lambda d:d.line(S([(1.5,2.1),(1.45,3),(1.5,4),(1.4,5),(1.5,5.9),(2.1,6.35),(3.0,6.4),(3.5,6.8),(3.45,7.5),(3.9,8.15),(4.7,8.6),(5.4,9.3),(6.2,9.7),(6.9,9.8)]),fill=255,width=int(.42*P),joint='curve'))
# the river keeps to its bed: other 'river' squares west of the bridge become land
land=np.isin(lab,WATER)&(xx>1.1*P)&(xx<5.3*P)&(yy>1.9*P)&~((xx>2.7*P)&(yy<3.12*P))&(yy<9.6*P); lab[land]=names.index('strip')
wide=poly(lambda d:d.line(S([(1.5,2.3),(1.45,3),(1.5,4),(1.42,5),(1.55,5.9)]),fill=255,width=int(.62*P),joint='curve'))
lab[river|wide]=names.index('river')
mount=poly(lambda d:d.polygon(S([(.38,1.9),(.42,1.2),(.7,.85),(1.0,.9),(1.12,1.4),(1.05,1.95)]),fill=255)); lab[mount]=names.index('snow')
rgb=pal[lab]; water=np.isin(lab,WATER)|(lab==names.index('cloud'))
def blur(a,s): return np.asarray(Image.fromarray(np.clip(a,0,255).astype('uint8')).filter(ImageFilter.GaussianBlur(s)),float)
# land fades into land over a third of a square; the coast stays clear
w=(~water).astype(float); den=blur(w*255,34)/255+1e-3; soft=np.dstack([blur(rgb[...,i]*w,34)/den for i in range(3)]); rgb=np.where(water[...,None],np.dstack([blur(rgb[...,i],7) for i in range(3)]),soft)
high={'snow':1.25,'barrier':1.0,'pass':1.0,'red-hills':.28,'wasteland':.18,'night-forest':.1,'jungle':.1,'night-ruins':.1}
hm=blur(np.vectorize(lambda i:high.get(names[i],.04))(np.arange(len(names)))[lab]*200*(~water),14)/200
ridge=1-2*np.abs(noise([(70,.9),(30,.5),(13,.25)],5)); h=hm*(.35+ridge)*60+noise([(9,3),(5,2)],6)*(~water)*(1.1)
gy,gx=np.gradient(h); light=np.clip(1-.16*(gx+gy)*1.0,.45,1.5); rgb=rgb*np.where(water,1,light)[...,None]
cl=(lab==names.index('cloud')); rgb=np.where(cl[...,None],np.clip(rgb*(1+.35*noise([(130,.8),(50,.5)],8))[...,None],0,255),rgb)
im=Image.fromarray(np.clip(rgb,0,255).astype('uint8')); d=ImageDraw.Draw(im)
def houses(cx,cy,n,rx,ry,roof,s=9):
    r=np.random.default_rng(int(cx*10+cy)); pts=sorted([(cx+r.uniform(-rx,rx),cy+r.uniform(-ry,ry)) for _ in range(n)],key=lambda p:p[1])
    for x,y in pts:
        x,y=x*P,y*P; d.rectangle((x-s,y-s*.3,x+s,y+s),fill=(196,176,146)); d.polygon([(x-s*1.3,y-s*.3),(x,y-s*1.4),(x+s*1.3,y-s*.3)],fill=roof)
def wall(pts,wd=9): d.line(S(pts),fill=(150,146,140),width=wd,joint='curve')
wall([(1.12,1.75),(1.5,1.92),(1.95,1.75),(2.02,1.3),(1.85,1.0)]); houses(1.5,1.38,26,.36,.3,(176,84,50),8)
houses(2.45,1.4,7,.3,.22,(140,100,70),7); houses(7.5,6.5,14,.3,.24,(190,66,44)); houses(5.5,8.5,4,.2,.16,(120,120,130),10); houses(2.5,10.5,6,.25,.2,(190,150,90),11); houses(7.55,11.5,6,.25,.18,(190,66,44),8); houses(2.55,5.45,7,.2,.2,(190,66,44),8)
wall([(8.5,-.1),(8.5,1),(8.45,2),(8.5,3),(8.9,4),(9.2,5),(8.8,6),(9.3,7),(9.2,8),(9.7,9),(9.9,10.1)],12)
x,y=1.5*P,12.5*P; [d.rectangle((x-34+i*9,y+22-i*13,x+34-i*9,y+34-i*13),fill=(186-i*6,174-i*6,150-i*6)) for i in range(4)]
d.line(S([(5.12,9.62),(5.85,9.12)]),fill=(196,184,164),width=17)
d.line(S([(7.2,6.4),(6.4,6.3),(5.6,5.6),(5.5,4.9),(4.6,4.4),(3.8,4.2),(3.35,3.5),(2.6,3.2),(2.4,2.1),(2.1,1.6)]),fill=(214,190,140),width=6,joint='curve')
d.line(S([(7.5,6.8),(7.4,7.6),(7.0,8.4),(6.2,8.6),(5.85,9.12)]),fill=(214,190,140),width=6,joint='curve'); d.line(S([(5.12,9.62),(4.7,9.9),(4.2,10.2),(3.2,10.4),(2.7,10.5)]),fill=(214,190,140),width=6,joint='curve')
im.save(sys.argv[1]); print(im.size)
