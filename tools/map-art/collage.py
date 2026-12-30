"""python3 collage.py <out.jpg>: version 3 of the whole map with every misplaced thing moved to its square, by cloning pieces of the painted versions. The generator then repaints it whole."""
import sys
from PIL import Image, ImageDraw, ImageFilter
D='work/whole/'; W,H=2275,1820; P=140
v3=Image.open(D+'v3.jpg').convert('RGB').resize((W,H),Image.LANCZOS); v1=Image.open(D+'v1.jpg').convert('RGB').resize((W,H),Image.LANCZOS)
im=v3.copy(); S=lambda pts:[(int(x*P),int(y*P)) for x,y in pts]
def clone(pts,dx,dy,src=v3,soft=7):
    """Paint the outline `pts` (squares) with what lies (dx, dy) squares away."""
    m=Image.new('L',(W,H)); ImageDraw.Draw(m).polygon(S(pts),fill=255); m=m.filter(ImageFilter.GaussianBlur(soft))
    moved=Image.new('RGB',(W,H),(20,70,105)); moved.paste(src,(int(-dx*P),int(-dy*P))); im.paste(moved,(0,0),m)
def box(a,b,c,d): return [(a,b),((a+c)/2,b-.08),(c,b+.05),(c+.08,(b+d)/2),(c-.04,d),((a+c)/2,d+.07),(a+.04,d-.03),(a-.07,(b+d)/2)]
# old city, mountain and shacks out: sea, then dry ground, then red earth
clone(box(0,.0,2.2,1.0),7.0-2.4,-.0); clone(box(0,1,.75,3.1),0,3.0) ; clone(box(2.0,.3,3.6,1.1),2.4,-.3); clone(box(3.0,1,3.6,2.1),.55,.1)
for y,dy in ((1.0,2.1),(1.9,1.25)): clone([(1.9,y),(3.0,y+.05),(3.12,y+.5),(3.05,y+1.0),(1.9,y+1.0)],.0,dy)
clone([(3.05,2.1),(3.9,2.1),(3.95,2.95),(3.0,2.95)],-.0+.35,-.75)
clone([(4.0,2.85),(5.3,2.95),(5.4,3.3),(5.95,3.6),(5.9,3.95),(4.1,3.95),(3.95,3.4)],.6,-2.1-.75+.35)
clone([(3.05,2.95),(3.95,3.0),(4.1,4.05),(3.0,4.1)],2.0,1.0-.05); clone([(2.9,3.95),(4.2,3.95),(4.1,4.95),(2.9,4.95)],1.0,.05); clone([(4.0,3.95),(4.9,3.95),(4.8,4.3),(4.0,4.3)],.2,.45)
clone([(1.6,2.9),(2.0,2.95),(1.95,3.4),(1.65,3.4)],0,.6)
# grey mountains where nobody passes
clone([(3.0,5.1),(3.9,5.0),(4.9,5.15),(4.95,5.95),(4.0,6.05),(3.1,5.9)],-.3,-.1,v1); clone([(2.05,4.1),(2.9,4.05),(2.95,4.95),(2.05,4.95)],.65,.85,v1)
clone([(4.05,6.95),(5.0,6.95),(6.9,7.0),(6.95,7.9),(5.0,7.95),(4.4,7.8)],0,-.32,v1)
clone([(3.95,3.0),(5.95,3.0),(5.95,3.75),(5.0,3.95),(4.1,3.85)],0,-2.95); clone(box(2.1,4.6,2.85,4.98),1.1,.8); clone(box(3.05,5.55,3.95,5.95),.0,0); clone(box(2.05,2.8,2.95,3.1),0,.75)
# the river keeps going to the canal, the strip keeps it from the sea
clone([(1.05,2.25),(1.95,2.25),(1.9,3.3),(1.05,3.3)],0,1.0); clone([(.55,2.2),(1.1,2.2),(1.1,3.2),(.6,3.2)],0,1.0)
# city and mountain, smaller, in their squares
c=v3.crop((0,int(.28*P),int(3.2*P),int(3.27*P))); k=.655; c=c.resize((int(c.width*k),int(c.height*k)),Image.LANCZOS)
m=Image.new('L',c.size); q=[(0,1.45),(.05,1.2),(.7,.5),(1.3,.02),(1.75,.35),(2.1,.65),(2.95,.68),(3.16,1.15),(3.2,2.55),(2.0,2.98),(.65,2.8),(.6,2.25),(.2,1.9)]
ImageDraw.Draw(m).polygon([(int(x*P*k),int(y*P*k)) for x,y in q],fill=255); im.paste(c,(int(.25*P),int(.42*P)),m.filter(ImageFilter.GaussianBlur(3)))
# standing stones one square north
clone(box(7.05,3.75,8.1,4.75),0,-.95); a=v3.crop((int(6.95*P),int(4.0*P),int(8.05*P),int(4.75*P))); m=Image.new('L',a.size); ImageDraw.Draw(m).ellipse((6,6,a.width-6,a.height-6),fill=255); im.paste(a,(int(6.98*P),int(3.12*P)),m.filter(ImageFilter.GaussianBlur(9)))
# sand on Ipora 0 and 3
clone([(4.1,9.15),(4.9,9.1),(5.0,9.6),(4.7,9.95),(4.1,9.9)],1.3,1.6); clone([(4.1,12.05),(5.1,12.0),(5.2,13),(4.15,13)],1.05,-.9)
# boulders in place of the bay's beach
clone([(6.1,8.95),(7.0,9.0),(8.0,9.0),(7.9,9.35),(7.0,9.55),(6.2,9.35)],-.0,-.55); 
for i in range(9): x=6.2+i*.2; clone(box(x,9.3+.12*(1-abs(i-4)/4),x+.2,9.5+.12*(1-abs(i-4)/4)),7.95-x,12.38-(9.3+.12*(1-abs(i-4)/4)),soft=3)
# farms: cane, palms and hives on 4 and 5
clone(box(6.15,8.55,6.75,8.95),1.35,-1.2,v1); clone(box(7.35,8.55,7.9,8.95),.0,-1.45); clone(box(6.75,8.5,7.0,9.05),-1.75,2.0)
# a pyramid twice as tall, a second island, and the thin stream
a=v3.crop((int(1.05*P),int(12.25*P),int(2.0*P),int(12.98*P))); a=a.resize((int(a.width*1.25),int(a.height*1.6)),Image.LANCZOS); m=Image.new('L',a.size); w,h=a.size; ImageDraw.Draw(m).polygon([(w*.05,h),(w*.42,h*.03),(w*.62,h*.03),(w,h)],fill=255); im.paste(a,(int(.9*P),int(11.84*P)),m.filter(ImageFilter.GaussianBlur(3)))
clone(box(7.75,12.05,9.0,12.98),-.0,-2.5); clone(box(8.2,12.15,8.85,12.75),-.75,-1.0,soft=4); 
d=ImageDraw.Draw(im)
x,y=8.5*P,12.42*P; d.polygon([(x-34,y-16),(x,y-34),(x+34,y-16)],fill=(214,226,226)); d.rectangle((x-36,y+16,x+36,y+26),fill=(190,206,208)); [d.rectangle((x-30+i*13,y-15,x-23+i*13,y+16),fill=(224,234,234)) for i in range(5)]
line=S([(3.35,7.1),(3.1,7.5),(3.2,8.0),(2.95,8.5),(3.05,9.1),(2.85,9.6),(2.95,10.2),(2.8,10.75),(2.5,11.2),(2.55,11.6),(2.25,12.0),(2.1,12.45),(1.8,12.95)]); d.line(line,fill=(120,150,90),width=13,joint='curve'); d.line(line,fill=(52,160,182),width=8,joint='curve')
x,y=3.78*P,6.28*P; d.ellipse((x-24,y-26,x+24,y+22),fill=(104,112,96)); d.ellipse((x-16,y-10,x+16,y+20),fill=(14,14,18)); [d.polygon([(x+s*9-4,y-9),(x+s*9+4,y-9),(x+s*9,y+4)],fill=(235,230,210)) for s in(-1,1)]
x,y=7.5*P,3.5*P; d.ellipse((x-15,y-9,x+15,y+9),fill=(24,22,24)); [d.line((x-11+i,y-4+i*3,x+11-i,y-4+i*3),fill=(150,146,136),width=2) for i in range(4)]
im.save(sys.argv[1],quality=93)
