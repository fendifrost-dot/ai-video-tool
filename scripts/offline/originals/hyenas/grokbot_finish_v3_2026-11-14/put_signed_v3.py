import json,glob,re,subprocess,os,sys
d='/cursor/stores/user/grok-bot/agents/461e9e09-7bb1-43fe-b0e2-cdadd9a1e7dc/assets/'
done=set(open('deliver_v3/uploaded.txt').read().split()) if os.path.exists('deliver_v3/uploaded.txt') else set()
loc={}
for D in ['deliver_v3']+glob.glob('deliver_v3/v*'):
    for f in os.listdir(D):
        if os.path.isfile(os.path.join(D,f)): loc.setdefault(f,os.path.join(D,f))
for f in glob.glob(d+'*.txt'):
    t=open(f).read(); m=re.search(r'\{.*\}',t,re.S)
    try: j=json.loads(m.group(0))
    except Exception: continue
    if 'token' not in j or 'grokbot_finish_v3_2026-11-14' not in j.get('path',''): continue
    name=os.path.basename(j['path'])
    if name not in loc or name in done: continue
    url=j['signed_url']
    ct={'mov':'video/quicktime','mp4':'video/mp4','png':'image/png','json':'application/json','py':'text/x-python','txt':'text/plain'}[name.rsplit('.',1)[1]]
    r=subprocess.run(['curl','-sS','-o','/dev/null','-w','%{http_code}','-X','PUT','-H',f'Content-Type: {ct}','-H','x-upsert: false','--data-binary','@'+loc[name],url],capture_output=True,text=True)
    print(name,r.stdout,r.stderr[:200])
    if r.stdout=='200': open('deliver_v3/uploaded.txt','a').write(name+'\n')
