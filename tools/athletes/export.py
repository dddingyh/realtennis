import sys, json, struct; from athlete import *; from PIL import Image, ImageFilter
TEX=1024
def raster(uv,T,attrs):
    H=TEX; out=[np.zeros((H,H,a.shape[1]),np.float32) for a in attrs]; M=np.zeros((H,H),bool); X=uv[:,0]*H; Y=(1-uv[:,1])*H
    for t in T:
        x=X[t];y=Y[t]; a=(x[1]-x[0])*(y[2]-y[0])-(x[2]-x[0])*(y[1]-y[0])
        if abs(a)<1e-9: continue
        x0,x1=int(max(0,x.min()-1)),int(min(H-1,x.max()+1));y0,y1=int(max(0,y.min()-1)),int(min(H-1,y.max()+1)); gx,gy=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        w1=((gx-x[0])*(y[2]-y[0])-(x[2]-x[0])*(gy-y[0]))/a; w2=((x[1]-x[0])*(gy-y[0])-(gx-x[0])*(y[1]-y[0]))/a; w0=1-w1-w2; m=(w0>=-.06)&(w1>=-.06)&(w2>=-.06)
        for o,A in zip(out,attrs): v=w0[...,None]*A[t[0]]+w1[...,None]*A[t[1]]+w2[...,None]*A[t[2]]; o[y0:y1+1,x0:x1+1][m]=v[m]
        M[y0:y1+1,x0:x1+1]|=m
    return out,M
def ao(parts,n=72):
    P=np.concatenate([m.P for m in parts]); N=np.concatenate([m.N() for m in parts]); D=[]; r=np.random.RandomState(3); occ=np.zeros(len(P)); tot=np.zeros(len(P)); Q=np.concatenate([P]+[ (m.P[m.T[:,0]]+m.P[m.T[:,1]]+m.P[m.T[:,2]])/3 for m in parts])
    for i in range(n):
        y=1-(i+.5)/n*1.55; a=i*2.39996; q=np.sqrt(max(0,1-y*y)); d=np.array([q*np.cos(a),y,q*np.sin(a)]); u=np.cross(d,[.3,.2,.9]);u/=np.linalg.norm(u);v=np.cross(d,u); s=.11; I=((Q@u)/s).round().astype(int);J=((Q@v)/s).round().astype(int); i0,j0=I.min()-1,J.min()-1; Z=np.full((I.max()-i0+3,J.max()-j0+3),-1e9); z=Q@d; np.maximum.at(Z,(I-i0,J-j0),z); c=N@d; w=np.maximum(c,0)*(1 if y>-.1 else .5); n0=len(P); hid=Z[I[:n0]-i0,J[:n0]-j0]>z[:n0]+.32; occ+=w*hid; tot+=w
    return np.split(np.clip(1-occ/np.maximum(tot,1e-6),0,1),np.cumsum([len(m.P) for m in parts])[:-1])
def paint(K,V,I,sex,bz):
    head=K.W[:,KEEP.index('head')]; w=lambda names:np.array([0.]); oris=np.zeros(len(V))
    for b in ['oris01','oris02','oris05','oris06','oris03.L','oris03.R','oris04.L','oris04.R','oris06.L','oris06.R','oris07.L','oris07.R']:
        for i,q in W.get(b,[]): oris[int(i)]+=q
    idx=K.A['id'].astype(int); (pos,nor,at),M=raster(K.A['uv'],K.T,[K.P,K.N(),np.stack([head,oris[idx]],1)]); e=I['eye']; r=np.random.RandomState(5); x,y,z=pos[...,0],pos[...,1],pos[...,2]; hs=I['hs']; ax=np.abs(x); C=np.ones((TEX,TEX,3),np.float32); hd=sm(.3,.7,at[...,0])
    def blend(m,c): 
        nonlocal C; C=C*(1-m[...,None])+C*np.array(c)*m[...,None]
    g=lambda cx,cy,rx,ry:np.exp(-(((ax-cx)/rx)**2+((y-cy)/ry)**2)); front=sm(e[2]-1.2,e[2]-.3,z)*hd
    blend(g(e[0]*1.45,e[1]-.42,.22,.2)*front*.55,(1.0,.80,.76)); blend(g(0,e[1]-.42,.13,.16)*front*.5,(1.,.80,.76)); ears=sm(e[0]*2.42,e[0]*2.6,ax)*hd*sm(I['eye'][1]+.4,I['eye'][1]+.1,y); blend(ears*.45,(1.,.78,.73))
    blend(g(e[0],e[1]+.02,.17,.09)*front*.28,(.86,.74,.70))                                                         # around the eyes
    mouthy=I['mouth'][1]; lip=np.exp(-((ax/.235)**4+((y-mouthy)/.082)**2*1.0))*front; blend(np.clip(lip*1.5,0,1)*(.62 if sex=='m' else .8),(.80,.55,.55) if sex=='m' else (.84,.45,.47)); blend(np.exp(-((ax/.23)**4+((y-mouthy)/.012)**2))*front*.65,(.45,.3,.3))
    u=(ax-(e[0]-.17))/.40; by=e[1]+.195+.075*np.sin(np.clip(u,0,1)*2.35)-.03*(u>.7)*(u-.7)*3; thick=(.052 if sex=='m' else .036)*np.clip(1.15-u*.75,.2,1); brow=np.exp(-((y-by)/thick)**2)*sm(-.05,.08,u)*sm(1.08,.8,u)*front; hairn=.75+.25*np.sin(x*150+y*95); blend(np.clip(brow*1.25*hairn,0,1)*.70,(.34,.26,.22))
    if sex=='m': st=np.clip(g(0,e[1]-1.02,.52,.42)*1.5-.25,0,1)*sm(e[2]-1.5,e[2]-.9,z)*hd*(1-np.clip(lip*1.6,0,1)); n1=np.asarray(Image.fromarray((r.rand(TEX,TEX)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(.6)),np.float32)/255; blend(st*(.20+.5*(n1>.58)*.5),(.62,.60,.62))
    f=np.zeros((TEX,TEX))
    for s in (6,24,90): f+=np.asarray(Image.fromarray((r.rand(max(4,TEX//s),max(4,TEX//s))*255).astype('uint8')).resize((TEX,TEX),3),np.float32)/255-.5
    C*=(1+f[...,None]*np.array([.05,.075,.085])); kn=[B0 for B0 in I['joints']]
    for j,rad in kn: d=np.linalg.norm(pos-j,axis=2); blend(np.exp(-(d/rad)**2)*.32,(1.,.80,.74))
    im=Image.fromarray(np.clip(C*236,0,255).astype('uint8')); m=Image.fromarray((M*255).astype('uint8')); a=np.asarray(im).copy(); 
    for _ in range(6):                                                                                                 # bleed over the seams
        b=np.asarray(Image.fromarray(a).filter(ImageFilter.MaxFilter(3))); mm=np.asarray(m.filter(ImageFilter.MaxFilter(3)))>0; q=mm&~(np.asarray(m)>0); a[q]=b[q]; m=Image.fromarray((mm*255).astype('uint8'))
    a[~(np.asarray(m)>0)]=(225,215,210); return Image.fromarray(a)
def export(name,mods,sex,hair,skirt,seed,out,sleeve=.6,band=True):
    o,V,B,I=build(mods,sex,hair,skirt,seed,sleeve,band); I['mouth']=(joint(V,RIG['bones']['oris01']['tail'])+joint(V,RIG['bones']['oris05']['tail']))/2 if 'oris01' in RIG['bones'] else I['eye']-[0,.7,0]
    I['joints']=[(B['lowerarm01'+s][0]-np.array([0,0,.35]),.35) for s in S2]+[(B['lowerleg01'+s][0]+np.array([0,.05,.45]),.5) for s in S2]+[(B[f'finger{f}-1'+s][0],.16) for s in S2 for f in (2,3,4,5)]
    K=o['skin']; names=list(o); A=ao([o[k] for k in names]); paint(K,V,I,sex,B).save(f'{out}/{name}.jpg',quality=88); gy=I['gy']-.17
    eC={s:joint(V,RIG['bones']['eye'+s]['head']) for s in S2}; E=o['eyes']; c=np.where(E.P[:,:1]>0,eC['.L'] if eC['.L'][0]>0 else eC['.R'],eC['.R'] if eC['.L'][0]>0 else eC['.L']); rr=np.linalg.norm(E.P-c,axis=1).max(); q=(E.P-c)/rr; E.A['uv']=np.where((q[:,2]>-.2)[:,None],.5+q[:,:2]*.5,.02)
    bl=list(KEEP); par=[KEEP.index(keepbone(RIG['bones'][b]['parent'])) if RIG['bones'][b]['parent'] else -1 for b in KEEP]; hp=[B[b][0] for b in KEEP]
    if 'tail' in o:
        t=o['tail'].A['t']; P=o['tail'].P; h=KEEP.index('head'); cen=lambda a:P[np.abs(t-a).argsort()[:18]].mean(0); base0=len(bl)
        for i,a in enumerate((.1,.4,.7)): bl.append(f'tail{i+1}'); par.append(h if i==0 else base0+i-1); hp.append(cen(a))
        for k in o: o[k].W=np.concatenate([o[k].W,np.zeros((len(o[k].W),3),np.float32)],1)
        w=np.zeros_like(o['tail'].W); a=np.clip((t-.05)/.32,0,2.999); i=a.astype(int); w[np.arange(len(t)),base0+np.clip(i,0,2)]=1-np.where(i<2,a-i,0); w[np.arange(len(t)),base0+np.clip(i+1,0,2)]+=np.where(i<2,a-i,0); o['tail'].W=w
    buf=b''; parts=[]
    def add(a):
        nonlocal buf; off=len(buf); b=a.tobytes(); buf+=b+b'\0'*(-len(b)%4); return off
    for k,occl in zip(names,A):
        m=o[k]; P=(m.P-[0,gy,0])*.1; n=m.N(); lo,hi=P.min(0),P.max(0); w=m.W; top=np.argsort(-w,1)[:,:4]; tw=np.take_along_axis(w,top,1); tw/=tw.sum(1,keepdims=True); tq=np.round(tw*255).astype(int); tq[:,0]+=255-tq.sum(1)
        uv=m.A.get('uv'); 
        if uv is None: 
            a=np.arctan2(P[:,0],P[:,2]-(P[:,2].mean())); uv=np.stack([a/6.2832+.5,P[:,1]*.55],1)
        extra=m.A.get('tone',m.A.get('h',np.ones(len(P)))); extra=(np.clip(extra if 'h' not in m.A else m.A['h']/1.2,0,1.27)*200).astype(np.uint8)
        # planar, delta-coded 16-bit streams: they gzip to about a third
        pq=np.round((P-lo)/np.maximum(hi-lo,1e-9)*65535).astype(np.int64); ul,uh=uv.min(0),uv.max(0); uq=np.round((uv-ul)/np.maximum(uh-ul,1e-9)*65535).astype(np.int64); nq=np.round(n*127).astype(np.int64); idx=m.T
        order=np.full(len(P),-1); seen=0; seq=idx.ravel(); u,first=np.unique(seq,return_index=True); order[u[np.argsort(first)]]=np.arange(len(u)); inv=np.argsort(order); idx=order[idx]
        dl=lambda c,t:np.diff(c,prepend=0).astype(t); cols=lambda q,t:np.concatenate([dl(q[inv,j],t) for j in range(q.shape[1])])
        d=dict(name=k,n=len(P),t=len(m.T),lo=lo.tolist(),hi=hi.tolist(),ul=ul.tolist(),uh=uh.tolist(),pos=add(cols(pq,'<i4').astype('<i2') if False else (cols(pq,'<i4')&0xffff).astype('<u2')),nor=add((cols(nq,'<i4')&0xff).astype(np.uint8)),uv=add((cols(uq,'<i4')&0xffff).astype('<u2')),si=add((cols(top.astype(np.int64),'<i4')&0xff).astype(np.uint8)),sw=add((cols(tq.clip(0,255).astype(np.int64),'<i4')&0xff).astype(np.uint8)),col=add((cols(np.stack([(occl*255).astype(np.int64),extra.astype(np.int64)],1),'<i4')&0xff).astype(np.uint8)),idx=add((dl(idx.ravel(),'<i4')&0xffff).astype('<u2'))); parts.append(d)
    js=json.dumps(dict(name=name,sex=sex,bones=[dict(n=b,p=int(p),h=[round(float(x),5) for x in (h-np.array([0,gy,0]))*.1]) for b,p,h in zip(bl,par,hp)],eye=[round(float(x),4) for x in (I['eye']-[0,gy,0])*.1],top=float((I['top']-gy)*.1),parts=parts),separators=(',',':')).encode(); js+=b' '*(-len(js)%4)
    import gzip; raw=struct.pack('<I',len(js))+js+buf; open(f'{out}/{name}.bin.gz','wb').write(gzip.compress(raw,9,mtime=0)); print(name,len(js)+len(buf),{k:len(o[k].P) for k in names},'height',float((I['top']-gy)*.1))
r='macrodetails/'
def body(race,sex,mus,wt=0.,ideal=0.,tall=0.,**x):
    d={}
    for k,v in race.items(): d[f'{r}{k}-{sex}-young']=v
    a=max(0,mus); u=lambda m,w:f'{r}universal-{sex}-young-{m}muscle-{w}weight'
    for m,wm in (('max',a),('average',1-a)):
        for w,ww in (('average',1-abs(wt)),('min' if wt<0 else 'max',abs(wt))):
            if wm*ww: d[u(m,w)]=d.get(u(m,w),0)+wm*ww; 
            if wm*ww and ideal: d[f'{r}proportions/{sex}-young-{m}muscle-{w}weight-idealproportions']=wm*ww*ideal
            if wm*ww and tall: d[f'{r}height/{sex}-young-{m}muscle-{w}weight-{"max" if tall>0 else "min"}height']=wm*ww*abs(tall)
    d.update(x.get('face',{})); return d
if __name__=='__main__':
    out=sys.argv[1]; import os; os.makedirs(out,exist_ok=True)
    C=[('m1',body({'caucasian':1},'male',.5,-.25,.6,.12,face={'head/head-oval':.5,'chin/chin-jaw-drop-decr':.0}),'m','short',False,1),('f1',body({'caucasian':.75,'asian':.25},'female',.4,-.3,.75,.15,face={'head/head-oval':.7}),'f','pony',True,2),
       ('m2',body({'african':1},'male',.65,-.2,.6,.18),'m','buzz',False,3),('f2',body({'african':.7,'caucasian':.3},'female',.55,-.2,.7,.2),'f','pony',True,4),('m3',body({'asian':1},'male',.4,-.25,.6,.05),'m','crop',False,5),('f3',body({'asian':1},'female',.3,-.35,.7,.05,face={'head/head-oval':.5}),'f','pony',True,6)]
    
    from concurrent.futures import ProcessPoolExecutor as PX
    with PX(4) as px: [f.result() for f in [px.submit(export,*c,out,.6,c[0]!='m3') for c in C if len(sys.argv)<3 or c[0] in sys.argv[2].split(',')]]
