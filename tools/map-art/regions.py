"""python3 regions.py crop <col> <row>  |  python3 regions.py put <col> <row> <picture>
The map in twelve regions of 4x4 squares (cols 0-2, rows 0-3) over one canvas of 918 px a square, work/whole/canvas.npy.
crop: work/whole/<col>-<row>.jpg, what to send. put: joins a painted region to the canvas along the line where both look most alike."""
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
Image.MAX_IMAGE_PIXELS=None
D='work/whole/'; Q=918; X=[0,3.5,7]; Y=[0,3,6,9]; N=4*Q; W,H=15*Q,13*Q; TOUCH=json.load(open('regions/touch.json'))
def canvas():
    f=D+'canvas.npy'
    if not os.path.exists(f):
        b=Image.open(D+'base.jpg'); k=b.height/13; a=np.lib.format.open_memmap(f,'w+','uint8',(H,W,4))
        a[...,:3]=np.asarray(b.crop((0,0,int(15*k),b.height)).resize((W,H),Image.LANCZOS)); a[...,3]=0
        n=int(2.8*Q); m=Image.new('L',(n,n)); ImageDraw.Draw(m).polygon([(int(x*Q),int(y*Q)) for x,y in [(.05,.25),(2.45,.25),(2.6,1.2),(2.55,2.0),(2.35,2.52),(.5,2.52),(.05,2.0)]],fill=255); m=np.asarray(m.filter(ImageFilter.GaussianBlur(50)),'float32')[int(.2*Q):,:,None]/255  # Caelum, painted on its own
        c=np.asarray(Image.open(D+'city-a.jpg').convert('RGB').resize((n,n),Image.LANCZOS))[int(.2*Q):]; x=int(.08*Q); a[:len(c),x:x+n,:3]=(a[:len(c),x:x+n,:3]*(1-m)+c*m).astype('uint8'); a.flush()
    return np.load(f,mmap_mode='r+')
blur=lambda a,s:np.asarray(Image.fromarray(np.clip(a,0,255).astype('uint8')).filter(ImageFilter.GaussianBlur(s)),'float32')
def cut(cost):
    """The cheapest top-to-bottom line through `cost`: its column in each row."""
    c=cost.copy()
    for y in range(1,len(c)):
        p=c[y-1]; c[y]+=np.minimum(p,np.minimum(np.r_[np.inf,p[:-1]],np.r_[p[1:],np.inf]))
    x=int(c[-1].argmin()); out=[x]
    for y in range(len(c)-2,-1,-1):
        a=max(0,x-1); x=a+int(c[y][a:x+2].argmin()); out.append(x)
    return np.array(out[::-1])
def put(c,r,file):
    a=canvas(); x,y=int(X[c]*Q),int(Y[r]*Q); old=np.array(a[y:y+N,x:x+N]); new=np.asarray(Image.open(file).convert('RGB').resize((N,N),Image.LANCZOS),'float32')
    s=N//4; was,now=[np.asarray(Image.fromarray(np.clip(i[...,:3],0,255).astype('uint8')).resize((s,s),Image.BOX),'float32') for i in (old,new)]
    d=was-now; near=np.abs(d-np.median(d,(0,1))).max(2)<40; w=blur(near*255.,60)+8  # light and colour as in the whole picture, not the things repainted
    shift=np.dstack([blur((d[...,i]*near)+128,60)-128 for i in range(3)])*255/w[...,None]
    new=np.clip(new+np.asarray([np.asarray(Image.fromarray(shift[...,i].astype('float32')).resize((N,N),Image.BILINEAR)) for i in range(3)]).transpose(1,2,0)*.8,0,255)
    diff=np.asarray(Image.fromarray(blur(np.abs(old[...,:3]-new),4).mean(2)).resize((s,s),Image.BOX),'float32')+2
    keep=np.ones((s,s),'float32'); ox=[int((X[i]+4-X[i+1])*s/4) for i in range(2)]; oy=int(s/4); done=old[...,3]>0
    yy,xx=np.mgrid[0:s,0:s]
    def edge(t,cost,o):  # t: distance from the edge
        line=cut(cost[:,4:o-4])+4; return np.clip((t-line[:,None])/6+.5,0,1)
    if c>0 and done[:,40].any(): keep*=np.where(done[::4,::4][:s,:1],edge(xx,diff,ox[c-1]),1)
    if c<2 and done[:,-40].any(): keep*=np.where(done[::4,::4][:s,-1:],edge(xx,diff[:,::-1],ox[c])[:,::-1],1)
    if r>0 and done[40].any(): keep*=np.where(done[::4,::4][:1,:s],edge(xx,diff.T,oy).T,1)
    if r<3 and done[-40].any(): keep*=np.where(done[::4,::4][-1:,:s],edge(xx,diff.T[:,::-1],oy)[:,::-1].T,1)
    k=np.asarray(Image.fromarray(keep).resize((N,N),Image.BILINEAR))[...,None]; a[y:y+N,x:x+N,:3]=(old[...,:3]*(1-k)+new*k+.5).astype('uint8'); a[y:y+N,x:x+N,3]=255; a.flush()
def touch(name):
    """A square of the canvas to retouch (patches.json): its clones done, saved as work/whole/<name>.jpg."""
    p=TOUCH[name]; x,y,n=[int(v*Q) for v in p['at']]; a=canvas(); y=min(y,H-n); im=Image.fromarray(np.array(a[y:y+n,x:x+n,:3])); src=im.copy()
    for (x0,y0,x1,y1),dx,dy in p.get('clone',[]):  # from (dx, dy) squares away, anywhere on the map
        m=Image.new('L',(n,n)); b=[(v-o)*Q for v,o in ((x0,p['at'][0]),(y0,p['at'][1]),(x1,p['at'][0]),(y1,p['at'][1]))]; w,h=b[2]-b[0],b[3]-b[1]
        ImageDraw.Draw(m).polygon([(b[0]+w*u,b[1]+h*v) for u,v in [(0,.3),(.25,.02),(.55,.12),(.85,0),(1,.4),(.9,.8),(.6,.95),(.3,.85),(.08,1)]],fill=255)
        sx,sy=int(x+dx*Q),int(y+dy*Q); moved=np.zeros((n,n,3),'uint8'); X0,Y0,X1,Y1=max(0,sx),max(0,sy),min(W,sx+n),min(H,sy+n); moved[Y0-sy:Y1-sy,X0-sx:X1-sx]=a[Y0:Y1,X0:X1,:3]; im.paste(Image.fromarray(moved),(0,0),m.filter(ImageFilter.GaussianBlur(14)))
    im.save(f'{D}{name}.jpg',quality=94)
def join(name,file):
    p=TOUCH[name]; x,y,n=[int(v*Q) for v in p['at']]; a=canvas(); old=np.array(a[y:y+n,x:x+n,:3]).astype('float32'); new=np.asarray(Image.open(file).convert('RGB').resize((n,n),Image.LANCZOS),'float32')
    ring=np.ones((n,n),bool); e=int(.12*Q); ring[e:-e,e:-e]=False; new=np.clip(new+np.median((old-new)[ring],0),0,255)
    diff=blur(np.abs(old-new),6).mean(2); m=np.zeros((n,n),'float32'); t=np.minimum(np.minimum(*np.mgrid[0:n,0:n]),np.minimum(*np.mgrid[0:n,0:n][:,::-1,::-1]))/Q
    m=np.clip((t-.04-.0025*diff)/.1,0,1); m=blur(m*255,8)/255; m[t<.015]=0  # joins later where the two differ
    a[y:y+n,x:x+n,:3]=(old*(1-m[...,None])+new*m[...,None]+.5).astype('uint8'); a.flush()
if __name__=='__main__':
    if sys.argv[1] in('touch','join'): globals()[sys.argv[1]](*sys.argv[2:]); sys.exit()
    c,r=int(sys.argv[2]),int(sys.argv[3])
    if sys.argv[1]=='crop': x,y=int(X[c]*Q),int(Y[r]*Q); Image.fromarray(np.array(canvas()[y:y+N,x:x+N,:3])).resize((2048,2048),Image.LANCZOS).save(f'{D}{c}-{r}.jpg',quality=93)
    else: put(c,r,sys.argv[4])
