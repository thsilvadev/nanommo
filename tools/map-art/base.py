"""python3 base.py: out of version 4 of the whole map, the picture every region is detailed from (work/whole/base.jpg), its last misplaced things moved."""
import re
src=open('collage.py').read(); head=src[:src.index('# old city, mountain')].replace("im=v3.copy()","v4=Image.open(D+'v4.jpg').convert('RGB').resize((W,H),Image.LANCZOS); dr=Image.open(D+'draft.jpg').convert('RGB'); im=v4.copy()")
exec(head)
# the sea comes in between the wasteland and the snow: shallows first, then the deep
shore=[(2.75,.7),(3.02,1.0),(2.92,1.3),(3.12,1.6),(2.98,1.95),(3.15,2.25),(3.02,2.55),(3.3,2.8),(3.7,2.72),(4.1,2.86),(4.25,2.5),(4.02,2.2),(4.12,1.75),(3.95,1.4),(4.05,.8),(3.5,.5)]
m=Image.new('L',(W,H)); ImageDraw.Draw(m).polygon(S(shore),fill=255); im.paste((52,150,165),(0,0),m.filter(ImageFilter.GaussianBlur(6)))
cx,cy=3.55,1.65; deep=[(cx+(x-cx)*.72,cy+(y-cy)*.84) for x,y in shore]
m=Image.new('L',(W,H)); ImageDraw.Draw(m).polygon(S(deep),fill=255); im.paste((20,78,112),(0,0),m.filter(ImageFilter.GaussianBlur(20)))
a=v4.crop((int(2.98*P),int(2.08*P),int(3.76*P),int(2.88*P))).resize((int(.66*P),int(.68*P)),Image.LANCZOS); m=Image.new('L',a.size); ImageDraw.Draw(m).ellipse((4,4,a.width-4,a.height-4),fill=255); im.paste(a,(int(2.3*P),int(1.12*P)),m.filter(ImageFilter.GaussianBlur(5)))
clone([(4.1,9.15),(4.9,9.1),(5.0,9.6),(4.7,9.95),(4.1,9.9)],0,0,dr)
clone(box(7.08,8.55,7.42,9.02),.0,-.47,v4); clone(box(7.1,3.8,7.95,4.05),0,.6,v4)
d=ImageDraw.Draw(im); line=S([(3.35,7.1),(3.1,7.5),(3.2,8.0),(2.95,8.5),(3.05,9.1),(2.85,9.6),(2.95,10.2),(2.8,10.75),(2.5,11.2),(2.55,11.6),(2.25,12.0),(2.1,12.45),(1.75,12.75)]); d.line(line,fill=(120,150,90),width=12,joint='curve'); d.line(line,fill=(52,160,182),width=8,joint='curve')
import os
if os.path.exists(D+'city-a.jpg'):  # Caelum, painted on its own
    n=int(2.8*P); m=Image.new('L',(n,n)); ImageDraw.Draw(m).polygon([(int(x*P),int(y*P)) for x,y in [(.05,.1),(2.45,.1),(2.6,1.2),(2.55,2.0),(2.35,2.56),(.5,2.56),(.05,2.0)]],fill=255)
    im.paste(Image.open(D+'city-a.jpg').convert('RGB').resize((n,n),Image.LANCZOS),(int(.08*P),int(-.2*P)),m.filter(ImageFilter.GaussianBlur(9)))
im.save(D+'base.jpg',quality=95)
