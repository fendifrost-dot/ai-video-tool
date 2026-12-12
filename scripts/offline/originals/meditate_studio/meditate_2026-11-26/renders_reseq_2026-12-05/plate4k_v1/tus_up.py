import sys, os, base64, urllib.request
f, objname, sig = sys.argv[1], sys.argv[2], sys.argv[3]
EP='https://qoyxgnkvjukovkrvdaiq.supabase.co/storage/v1/upload/resumable'; CH=6291456; L=os.path.getsize(f)
b=lambda s: base64.b64encode(s.encode()).decode()
meta=','.join([f'bucketName {b("project-exports")}',f'objectName {b(objname)}',f'contentType {b("video/mp4")}',f'cacheControl {b("3600")}'])
H={'authorization':'Bearer '+sig,'x-signature':sig,'tus-resumable':'1.0.0','x-upsert':'false'}
r=urllib.request.urlopen(urllib.request.Request(EP,method='POST',headers={**H,'upload-length':str(L),'upload-metadata':meta}))
loc=r.headers['Location']; print('loc',loc,flush=True)
off=0
with open(f,'rb') as fh:
    while off<L:
        fh.seek(off); d=fh.read(CH)
        r=urllib.request.urlopen(urllib.request.Request(loc,data=d,method='PATCH',headers={**H,'upload-offset':str(off),'content-type':'application/offset+octet-stream'}))
        off=int(r.headers['Upload-Offset'])
print('DONE',off,L)
