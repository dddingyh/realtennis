import numpy as np
from mh import *
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
class Mesh:
    """triangles + per-vertex attributes (P position, W sparse weights as dense matrix over used bones, A dict of extra arrays)"""
    def __init__(s,P,T,W,**A): s.P=P;s.T=T;s.W=W;s.A=A
    def copy(s): return Mesh(s.P.copy(),s.T.copy(),s.W.copy(),**{k:v.copy() for k,v in s.A.items()})
    def N(s):
        n=np.cross(s.P[s.T[:,1]]-s.P[s.T[:,0]],s.P[s.T[:,2]]-s.P[s.T[:,0]]);N=np.zeros_like(s.P)
        for k in range(3): np.add.at(N,s.T[:,k],n)
        if 'weld' in s.A: g=s.A['weld'].astype(int); S=np.zeros((g.max()+1,3)); np.add.at(S,g,N); N=S[g]
        return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
    def compact(s):
        u,i=np.unique(s.T,return_inverse=True); s.T=i.reshape(-1,3); s.P=s.P[u];s.W=s.W[u];s.A={k:v[u] for k,v in s.A.items()}; return s
    def _all(s): return [s.P,s.W]+[s.A[k] for k in s.A]
    def _set(s,L): s.P,s.W=L[0],L[1]; s.A={k:v for k,v in zip(s.A,L[2:])}
    def clip(s,f):
        """keep f>=0, cutting triangles exactly along f=0"""
        L=[list(x) for x in s._all()]; f=list(f); T=[]; E={}
        def cut(a,b):
            k=(min(a,b),max(a,b))
            if k not in E:
                a,b=k; t=f[a]/(f[a]-f[b]); 
                for x in L: x.append(x[a]*(1-t)+x[b]*t)
                f.append(0.); E[k]=len(f)-1
            return E[k]
        for t in s.T:
            p=[f[i]>=0 for i in t]; n=sum(p)
            if n==3: T.append(t)
            elif n==1:
                i=p.index(True); a,b,c=t[i],t[(i+1)%3],t[(i+2)%3]; T.append([a,cut(a,b),cut(a,c)])
            elif n==2:
                i=p.index(False); a,b,c=t[i],t[(i+1)%3],t[(i+2)%3]; x,y=cut(b,a),cut(c,a); T.append([b,c,y]);T.append([b,y,x])
        s._set([np.array(x) for x in L]); s.T=np.array(T); return s.compact()
    def subdiv(s):
        e=np.sort(np.concatenate([s.T[:,[0,1]],s.T[:,[1,2]],s.T[:,[2,0]]]),1); u,i=np.unique(e,axis=0,return_inverse=True); n=len(s.P); i=i.reshape(3,-1)+n
        s._set([np.concatenate([x,(x[u[:,0]]+x[u[:,1]])/2]) for x in s._all()]); a,b,c=s.T.T; x,y,z=i; s.T=np.concatenate([np.stack(q,1) for q in ((a,x,z),(x,b,y),(z,y,c),(x,y,z))]); return s
    def nb(s):
        e=np.unique(np.sort(np.concatenate([s.T[:,[0,1]],s.T[:,[1,2]],s.T[:,[2,0]]]),1),axis=0); return e
    def border(s):
        e=np.sort(np.concatenate([s.T[:,[0,1]],s.T[:,[1,2]],s.T[:,[2,0]]]),1); u,c=np.unique(e,axis=0,return_counts=True); b=np.zeros(len(s.P),bool); b[u[c==1].ravel()]=True; return b
    def smooth(s,X,n,lam=.5,keep=None):
        e=s.nb(); d=np.zeros(len(s.P)); np.add.at(d,e[:,0],1); np.add.at(d,e[:,1],1); b=s.border()
        be=np.sort(np.concatenate([s.T[:,[0,1]],s.T[:,[1,2]],s.T[:,[2,0]]]),1); u,c=np.unique(be,axis=0,return_counts=True); be=u[c==1]
        for _ in range(n):
            S=np.zeros_like(X); np.add.at(S,e[:,0],X[e[:,1]]); np.add.at(S,e[:,1],X[e[:,0]]); Y=S/np.maximum(d,1)[:,None]
            B=np.zeros_like(X); np.add.at(B,be[:,0],X[be[:,1]]); np.add.at(B,be[:,1],X[be[:,0]]); Y[b]=B[b]/2
            k=lam if keep is None else (lam*(1-keep))[:,None]; X=X+(Y-X)*k
        return X
def sphnoise(P,seed,f,oct=3):
    r=np.random.RandomState(seed); out=np.zeros(len(P)); a=1.
    for o in range(oct):
        for _ in range(5): d=r.normal(size=3); d/=np.linalg.norm(d); out+=a*np.sin(P@d*f*2**o+r.uniform(0,6.28))/5
        a*=.55
    return out
def drape(P,axis0,axis1,keepr,flare,strength,mask=None):
    """cloth hangs: along the axis the radius at each angle never falls below a slowly decaying maximum of what is above it"""
    d=axis1-axis0; L=np.linalg.norm(d); d=d/L; s=(P-axis0)@d; q=P-axis0-np.outer(s,d); r=np.linalg.norm(q,axis=1); u=np.cross(d,[0,0,1.]);u/=np.linalg.norm(u);v=np.cross(d,u); a=np.arctan2(q@v,q@u)
    nA,nS=36,48; mask=np.ones(len(P),bool) if mask is None else mask; smin,smax=s[mask].min(),s[mask].max(); T=np.zeros((nS,nA)); I=((s-smin)/(smax-smin+1e-9)*(nS-1)).round().astype(int).clip(0,nS-1); J=((a+np.pi)/(2*np.pi)*nA).astype(int)%nA
    np.maximum.at(T,(I[mask],J[mask]),r[mask])
    for j in range(nA):
        for i in range(1,nS): T[i,j]=max(T[i,j],T[i-1,j]*keepr)
    for k in (5,4,3,2,1,3,2,1): T=np.maximum(T,.5*(np.roll(T,k,1)+np.roll(T,-k,1))*np.cos(np.pi*2*k/nA))      # cloth spans hollows
    for _ in range(4): T=(T+np.roll(T,1,1)+np.roll(T,-1,1))/3; T[1:-1]=(T[1:-1]*2+T[:-2]+T[2:])/4
    fi=((s-smin)/(smax-smin+1e-9)*(nS-1)).clip(0,nS-1); i0=np.clip(np.floor(fi).astype(int),0,nS-2); fj=(a+np.pi)/(2*np.pi)*nA-.5; j0=np.floor(fj).astype(int); wi=fi-i0; wj=fj-j0
    t=(T[i0,j0%nA]*(1-wi)*(1-wj)+T[i0+1,j0%nA]*wi*(1-wj)+T[i0,(j0+1)%nA]*(1-wi)*wj+T[i0+1,(j0+1)%nA]*wi*wj); t=np.maximum(t,r); t=t*(1+flare*np.clip((s-smin)/(smax-smin+1e-9),0,1)**1.5)
    k=strength if np.isscalar(strength) else strength; rr=r+(t-r)*k; return P+q/np.maximum(r,1e-9)[:,None]*(rr-r)[:,None]
