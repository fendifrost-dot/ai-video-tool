import subprocess, numpy as np, sys
def frames(path, ss=None, t=None, n=None):
    cmd=['ffmpeg','-v','error']
    if ss is not None: cmd+=['-ss',str(ss)]
    cmd+=['-i',path]
    if t is not None: cmd+=['-t',str(t)]
    cmd+=['-vf','scale=160:90,format=gray','-f','rawvideo','-']
    if n: cmd[-1:-1]=['-frames:v',str(n)]
    b=subprocess.run(cmd,capture_output=True).stdout
    return np.frombuffer(b,np.uint8).reshape(-1,90,160).astype(np.float32)
prox=frames('../inputs/silhouette_proxy_540p.mp4')
print('proxy frames',len(prox))
for name,ss in [('body_a',103.5),('body_b',120.0),('head_a',291.0),('head_b',308.0)]:
    c=frames(f'src/{name}.mov',n=48)
    base=int(round(ss*24))
    best=[]
    for k in range(base-72,base+72):
        d=np.mean((prox[k:k+48]-c)**2); best.append((d,k))
    best.sort(); d,k=best[0]
    print(name,'chunk frame0 = file frame',k,'=',k/24,'s  mse',round(d,2),'next',best[1])
