import numpy as np, json, os, functools
# checkout of github.com/makehumancommunity/makehuman (assets: CC0)
D=os.path.join(os.environ.get('MAKEHUMAN','makehuman'),'makehuman/data/')
@functools.lru_cache(None)
def base():
    V=[];T=[];F=[];FT=[];G=[];g=''
    for l in open(D+'3dobjs/base.obj'):
        p=l.split()
        if not p: continue
        if p[0]=='v': V.append([float(x) for x in p[1:4]])
        elif p[0]=='vt': T.append([float(x) for x in p[1:3]])
        elif p[0]=='g': g=p[1]
        elif p[0]=='f':
            a=[q.split('/') for q in p[1:]]; F.append([int(q[0])-1 for q in a]+([-1] if len(a)==3 else [])); FT.append([int(q[1])-1 for q in a]+([-1] if len(a)==3 else [])); G.append(g)
    return np.array(V),np.array(T),np.array(F),np.array(FT),np.array(G)
@functools.lru_cache(None)
def target(name):
    I=[];X=[]
    for l in open(D+'targets/'+name+'.target'):
        p=l.split()
        if len(p)==4 and p[0][0]!='#': I.append(int(p[0]));X.append([float(q) for q in p[1:]])
    return np.array(I,int),np.array(X)
def shape(mods):
    V=base()[0].copy()
    for n,w in mods.items():
        if w:
            i,x=target(n)
            if len(i): V[i]+=w*x
    return V
RIG=json.load(open(D+'rigs/default.mhskel')); W=json.load(open(D+'rigs/default_weights.mhw'))['weights']
def joint(V,n): return V[RIG['joints'][n]].mean(0)
def bones(V): return {b:(joint(V,q['head']),joint(V,q['tail']),q['parent']) for b,q in RIG['bones'].items()}
def tri(F): 
    a=F[:,[0,1,2]]; m=F[:,3]>=0; return np.concatenate([a,F[m][:,[0,2,3]]])
def normals(V,F):
    t=tri(F); n=np.cross(V[t[:,1]]-V[t[:,0]],V[t[:,2]]-V[t[:,0]]); N=np.zeros_like(V)
    for k in range(3): np.add.at(N,t[:,k],n)
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
