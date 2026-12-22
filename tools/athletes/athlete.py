import numpy as np, json
from ops import *
MERGE={}
def keepbone(b):
    p=RIG['bones']
    while b:
        if b in KEEP: return b
        b=p[b]['parent']
    return 'root'
S2=['.L','.R']; KEEP=['root','spine05','spine04','spine03','spine02','spine01','neck01','neck02','head']+[b+s for s in S2 for b in ['clavicle','shoulder01','upperarm01','upperarm02','lowerarm01','lowerarm02','wrist','upperleg01','upperleg02','lowerleg01','lowerleg02','foot','toe1-1']+[f'finger{f}-{k}' for f in range(1,6) for k in (1,2,3)]]
def allweights(n):
    M=np.zeros((n,len(KEEP)),np.float32)
    for b,l in W.items():
        k=keepbone(b)
        if b.startswith('toe'): k='toe1-1'+b[-2:]
        k=KEEP.index(k)
        for i,w in l: M[int(i),k]+=w
    s=M.sum(1,keepdims=True); M[s[:,0]==0,0]=1; return M/np.maximum(M.sum(1,keepdims=True),1e-9)
def build(mods,sex,hair='short',skirt=False,seed=1,sleeve=.6,band=False):
    V0,UV,F,FT,G=base(); V=shape(mods); WT=allweights(len(V)); B=bones(V); J=lambda b:B[b][0]
    def part(g):
        m=np.isin(G,g); f,t=F[m],FT[m]; a=np.concatenate([f[:,[0,1,2]],f[f[:,3]>=0][:,[0,2,3]]]); b=np.concatenate([t[:,[0,1,2]],t[f[:,3]>=0][:,[0,2,3]]]); k=np.stack([a.ravel(),b.ravel()],1); u,i=np.unique(k,axis=0,return_inverse=True)
        return Mesh(V[u[:,0]],i.reshape(-1,3),WT[u[:,0]],uv=UV[u[:,1]],weld=u[:,0].astype(float),id=u[:,0].astype(float))
    def cloth():
        m=G=='helper-tights'; f=F[m]; u,i=np.unique(tri(f),return_inverse=True); return Mesh(V[u],i.reshape(-1,3),WT[u])
    wsum=lambda M,bs:M.W[:,[KEEP.index(b) for b in bs]].sum(1)
    arm=lambda M,s:wsum(M,[b+s for b in ['upperarm01','upperarm02','lowerarm01','lowerarm02','wrist']+[f'finger{q}-{z}' for q in range(1,6) for z in (1,2,3)]]); leg=lambda M,s:wsum(M,[b+s for b in ['upperleg01','upperleg02','lowerleg01','lowerleg02','foot','toe1-1']])
    along=lambda P,a,b:((P-a)@(b-a))/((b-a)@(b-a))
    out={}
    hip=(J('upperleg01.L')+J('upperleg01.R'))/2; neck=J('neck01'); hemY=hip[1]-.75; waistY=hemY+.42
    el={s:J('lowerarm01'+s) for s in S2}; sh={s:J('upperarm01'+s) for s in S2}; kn={s:J('lowerleg01'+s) for s in S2}; an={s:J('foot'+s) for s in S2}; hp={s:J('upperleg01'+s) for s in S2}
    # ---------------- shirt
    C=cloth(); P=C.P; f=np.minimum(P[:,1]-hemY,99.)
    ncut=neck+np.array([0,-.02,.1]); nn=np.array([0,1,.42]); nn/=np.linalg.norm(nn); f=np.minimum(f,-(P-ncut)@nn+(.06 if sex=='m' else .02))
    for s in S2:
        a=arm(C,s); t=along(P,sh[s],el[s]); f=np.where(a>.35,(sleeve-t)*2.6,f)
    S=C.clip(f); S.subdiv(); armw=np.clip(arm(S,'.L')+arm(S,'.R'),0,1); n=S.N(); P0=S.P.copy()
    X=S.smooth(S.P,14,.5); torso=1-sm(.15,.75,armw)
    ax0=np.array([0,J('spine01')[1]+.6,neck[2]-.0]); ax1=np.array([0,hemY,hip[2]]); X=drape(X,ax0,ax1,.995 if sex=='m' else .982,.05 if sex=='m' else .03,(torso*(.85 if sex=='m' else .72)),torso>.5)
    for s in S2:
        w=sm(.3,.9,arm(S,s)); d=drape(X,sh[s]+(sh[s]-el[s])*.05,sh[s]+(el[s]-sh[s])*sleeve,1.0,.16 if sex=='m' else .06,1.,arm(S,s)>.55); X=X+(d-X)*w[:,None]
    X=S.smooth(X,5,.5); S.P=X; n=S.N(); hemk=np.clip((X[:,1]-hemY)/3.2,0,1)
    fold=sphnoise(X*np.array([1.5,.42,1.5]),seed,2.1,3)*.075*(1.15-hemk*.75)+sphnoise(X*np.array([1.,1.6,1.]),seed+5,1.9,2)*.035; X=X+n*(.075+fold*(1. if sex=='m' else .55))[:,None]
    # never inside the body
    d=((X-P0)*n).sum(1); X=X+n*np.maximum(0,.05-d)[:,None]; S.P=X; S.W=S.smooth(S.W,6,.5); S.A['tone']=np.clip(arm(S,'.L')+arm(S,'.R'),0,1); out['shirt']=S
    # ---------------- shorts / skirt
    C=cloth(); P=C.P; end=.6 if not skirt else .34; f=waistY-P[:,1]
    for s in S2:
        t=along(P,hp[s],kn[s]); side=np.sign(hp[s][0]); f=np.where(P[:,0]*side>=0,np.minimum(f,(end-t)*4),f)
    f=np.where(np.abs(P[:,0])>4.2,-1,f); f=np.where((arm(C,'.L')+arm(C,'.R'))>.02,-1,f); S=C.clip(f); S.subdiv(); P0=S.P.copy(); X=S.smooth(S.P,8,.5)
    if not skirt:
        for s in S2:
            side=np.sign(hp[s][0]); w=sm(-.02,.25,P0[:,0]*side)*sm(hip[1]+.5,hip[1]-.6,P0[:,1]); a=hp[s]+np.array([0,.6,.05]); d=drape(X,a,a+(kn[s]-a)*(end+.08),1.003,.12,1.,(P0[:,0]*side>.05)&(P0[:,1]<hip[1]+.3)); X=X+(d-X)*w[:,None]
        X=S.smooth(X,5,.5); S.P=X; n=S.N(); fold=sphnoise(X*np.array([1.7,.4,1.7]),seed+2,2.2,3)*.07; X=X+n*(.02+.055*sm(hemY+.1,hemY-.5,X[:,1])+fold*sm(hemY,hip[1]-1.2,X[:,1]))[:,None]; d=((X-P0)*n).sum(1); X=X+n*np.maximum(0,.045-d)[:,None]; S.W=S.smooth(S.W,5,.5)
    else: n=S.N(); X=X+n*.035
    S.P=X; out['shorts']=S
    if skirt:
        m=G=='helper-skirt'; u,i=np.unique(tri(F[m]),return_inverse=True); K=Mesh(V[u],i.reshape(-1,3),WT[u]); K.clip(np.minimum(K.P[:,1]-(hip[1]-2.15),waistY+.1-K.P[:,1])); K.subdiv(); K.subdiv(); X=K.smooth(K.P,12,.5); c=np.array([0,0,hip[2]]); X=drape(X,np.array([0,waistY+.2,hip[2]]),np.array([0,hip[1]-2.2,hip[2]]),1.0,0.,1.); X=K.smooth(X,4,.5); t=np.clip((waistY-X[:,1])/3.,0,1); a=np.arctan2(X[:,0],X[:,2]-c[2]); q=X-c; q[:,1]=0; r=np.linalg.norm(q,axis=1); rr=r*(1+.02+.16*t**1.4)+.05+np.abs(np.sin(a*13))**1.2*.055*t; X=X+q/np.maximum(r,1e-6)[:,None]*(rr-r)[:,None]; X[:,1]+=.1*np.sin(a*2)*t*.4; K.P=X
        kw=np.zeros_like(K.W); lw=sm(.02,.62,t)*(.62+.33*sm(-.6,.9,X[:,2]-c[2])); side=sm(-1.15,1.15,X[:,0]); kw[:,0]=1-lw; kw[:,KEEP.index('upperleg01.L')]=lw*side; kw[:,KEEP.index('upperleg01.R')]=lw*(1-side); KW0=kw; kw=kw if hp['.L'][0]>0 else kw[:,[KEEP.index(b[:-2]+('.R' if b.endswith('.L') else '.L')) if b[-2:] in S2 else i for i,b in enumerate(KEEP)]]
        # follow the thighs the way the tights underneath do, then loosen toward the hem
        Tt=cloth(); q=Tt.P; leg_=(arm(Tt,'.L')+arm(Tt,'.R')<.05)&(q[:,1]>hip[1]-4)&(q[:,1]<waistY+.6); q=q[leg_]; tw=Tt.W[leg_]; D2=((X[:,None]-q[None])**2).sum(2); ii=np.argpartition(D2,8,1)[:,:8]; dd=1/(np.take_along_axis(D2,ii,1)+.05); nw=(tw[ii]*dd[...,None]).sum(1)/dd.sum(1)[:,None]; K.W=nw; nw=K.smooth(nw,70,.5); K.W=nw/nw.sum(1,keepdims=True); K.P=K.P+K.N()*(.05+.03*sm(.1,.5,t))[:,None]; out['skirt']=K
    # ---------------- socks and shoes
    gy=V[F[G=='body']][...,1].min()
    for nm,lo,hi in (('sock',0,2.0),('shoe',-9,.86)):
        C=cloth(); P=C.P; f=np.minimum(gy+hi-P[:,1]-(0 if nm=='sock' else .35*(P[:,2]-an['.L'][2]).clip(-1,1)*0),P[:,1]-gy-(.55 if nm=='sock' else -1)); f=np.where((leg(C,'.L')+leg(C,'.R'))<.5,-1,f); S=C.clip(f); S.subdiv()
        if nm=='sock': X=S.smooth(S.P,4,.5); S.P=X; S.P=X+S.N()*(.045+.012*np.sin(X[:,1]*14))[:,None]
        else:
            X=S.smooth(S.P,16,.5); S.P=X; n=S.N(); h=X[:,1]-gy; P0=S.P.copy(); X=X+n*(.13+.05*sm(.5,.9,h))[:,None]; h=X[:,1]-gy; X[:,1]=np.where(h<.16,gy-.17,X[:,1]); low=sm(.42,.12,h)
            for s in S2:
                w=np.sign(X[:,0])==np.sign(an[s][0]); c=np.array([an[s][0]*1.02,0,0]); mid=X[w].mean(0); q=X[w]-mid; q[:,1]=0; l=np.linalg.norm(q,axis=1,keepdims=True); X[w]+=q/np.maximum(l,1e-6)*(.075*low[w])[:,None]
            toe=sm(an['.L'][2]+1.0,an['.L'][2]+2.1,X[:,2]); X[:,1]+=toe*.05*sm(.5,.0,h); S.P=X; S.A['h']=(X[:,1]-gy)
        out[nm]=S
    # ---------------- skin: only what is seen
    K=part(['body']); P=K.P; f=np.full(len(P),1.); hide=np.zeros(len(P),bool)
    ty=np.minimum(P[:,1]-(hemY-.0),0); tors=(P[:,1]>hip[1]-1.2)&(-(P-ncut)@nn+(.06 if sex=='m' else .02)>.35)&((arm(K,'.L')+arm(K,'.R'))<.5); hide|=tors
    for s in S2:
        a=arm(K,s)>.5; t=along(P,sh[s],el[s]); hide|=a&(t<sleeve-.14); l=leg(K,s)>.3; t=along(P,hp[s],kn[s]); hide|=l&(t<end-.12)&(P[:,1]<hip[1]+1); hide|=(P[:,1]<gy+.8)
    K.T=K.T[~hide[K.T].all(1)]; K.compact(); out['skin']=K
    # ---------------- eyes, lashes
    for g,nm in ((['helper-l-eye','helper-r-eye'],'eyes'),(['helper-l-eyelashes-1','helper-l-eyelashes-2','helper-r-eyelashes-1','helper-r-eyelashes-2'],'lash')): out[nm]=part(g)
    # ---------------- hair: a shell grown from the scalp
    H=part(['body']); hc=(J('head')+B['head'][1])/2; eyeL=joint(V,RIG['bones']['eye.L']['head']); top=H.P[H.W[:,KEEP.index('head')]>.5][:,1].max(); hs=top-eyeL[1]
    H=Mesh(*[ (lambda m:(m[0],m[1],m[2]))(( (lambda u,i:(V[u],i.reshape(-1,3),WT[u]))(*np.unique(tri(F[G=='body']),return_inverse=True)) )) ][0]); q=H.P-np.array([0,eyeL[1],hc[2]]); az=np.abs(np.arctan2(q[:,0],q[:,2])); y=q[:,1]/hs
    ears=1.5; line=np.interp(az,[0,.55,.95,1.25,1.45,1.75,2.1,2.6,3.15],[.60,.62,.5,.16,.02,.12,-.34,-.62,-.7]); f=np.where(H.W[:,KEEP.index('head')]+H.W[:,KEEP.index('neck02')]+H.W[:,KEEP.index('neck01')]>.8,(y-line)*3,-3); f=np.where((np.abs(q[:,0])>.80*1.0)&(y<.18)&(az>1.35)&(az<2.0),-3,f); H.clip(f); H.subdiv(); H.subdiv(); H.P=H.smooth(H.P,6,.5); n=H.N(); q=H.P-np.array([0,eyeL[1],hc[2]]); az=np.arctan2(q[:,0],q[:,2]); y=q[:,1]/hs; e=H.border().astype(float)
    dist=H.smooth(np.repeat((1-e)[:,None],1,1),1,0)[:,0]
    f2=(y-np.interp(np.abs(az),[0,.55,.95,1.25,1.45,1.75,2.1,2.6,3.15],[.60,.62,.5,.16,.02,.12,-.34,-.62,-.7])); edge=sm(0,.22,f2); vol={'short':.30,'crop':.13,'pony':.12,'buzz':.05}[hair]; th=(.035+vol*sm(.1,1.0,y)*(1+.25*np.cos(az)))*edge+.012
    flow=az*1.0 if hair!='pony' else np.arctan2(q[:,0],y*hs-0.9); strand=(np.sin(flow*46+sphnoise(H.P,seed,3.,2)*3)+.6*np.sin(flow*91+2))*.5; clump=sphnoise(H.P*np.array([1.6,.7,1.]),seed+9,5.,3); H.P=H.P+n*(th+edge*(strand*.018+clump*(.10 if hair=='short' else .03)))[:,None]
    if hair=='short': fr=sm(.55,1.0,y)*sm(1.0,.2,np.abs(az)); H.P+=np.outer(fr*.16,[.25,.6,.75])
    if band:                                                       # head band: presses the hair flat, sits on top of it
        bl=lambda P:(P[:,1]-eyeL[1])/hs-.50-.10*np.clip((P[:,2]-hc[2])/1.0,-1,1)
        base_=H.P-n*(th+edge*(strand*.018+clump*(.10 if hair=='short' else .03)))[:,None]; k=np.exp(-(bl(base_)/.17)**4)[:,None]; H.P=H.P*(1-k)+(base_+n*.03)*k
    H.A['tone']=.82+.18*strand*edge+.12*clump; H.A['edge']=edge; out['hair']=H
    if band:
        Q=Mesh(*(lambda u,i:(V[u],i.reshape(-1,3),WT[u]))(*np.unique(tri(F[G=='body']),return_inverse=True))); f=np.where(Q.W[:,KEEP.index('head')]>.6,.115-np.abs(bl(Q.P)),-1); Q.clip(f); Q.subdiv(); Q.P=Q.smooth(Q.P,6,.5); n=Q.N(); e=Q.border(); Q.P=Q.P+n*np.where(e,.035,.095)[:,None]; out['band']=Q
    if hair=='pony':
        c0=np.array([0,eyeL[1]+hs*.42,hc[2]-1.02]); pts=[c0,c0+[0,.12,-.32],c0+[0,-.35,-.62],c0+[0,-1.25,-.62],c0+[0,-2.2,-.45]]; rad=[.13,.24,.30,.22,.03]; PP=[];TT=[];ton=[]; nS=20;nA=18
        cv=lambda t:(lambda i,u:(lambda a,b,c,d:.5*((2*b)+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u**3))(*[pts[int(np.clip(i+k,0,4))] for k in (-1,0,1,2)]))(min(3,int(t*4)),t*4-min(3,int(t*4)))
        for i in range(nS+1):
            t=i/nS; c=cv(t); d=cv(min(1,t+.02))-cv(max(0,t-.02)); d/=np.linalg.norm(d); u=np.array([1,0,0.]); v=np.cross(d,u); r=np.interp(t*4,range(5),rad)
            for j in range(nA): a=j/nA*2*np.pi; st=.5+.5*np.sin(a*7+t*3); PP.append(c+(u*np.cos(a)*.85+v*np.sin(a))*r*(1+.10*st)); ton.append(.72+.3*st)
        for i in range(nS):
            for j in range(nA): a=i*nA+j;b=i*nA+(j+1)%nA; TT+= [[a,b,a+nA],[b,b+nA,a+nA]]
        w=np.zeros((len(PP),len(KEEP)),np.float32); w[:,KEEP.index('head')]=1; T_=Mesh(np.array(PP),np.array(TT),w); T_.A['tone']=np.array(ton); T_.A['t']=np.repeat(np.arange(nS+1)/nS,nA).astype(float); out['tail']=T_
    return out,V,B,dict(gy=gy,hemY=hemY,hip=hip,neck=neck,eye=eyeL,top=top,hs=hs,head=hc)
