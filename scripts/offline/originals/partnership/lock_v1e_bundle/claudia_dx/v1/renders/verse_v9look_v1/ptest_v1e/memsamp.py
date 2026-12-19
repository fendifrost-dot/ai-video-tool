# per-worker RAM sampler: groups each render python process with its descendants (ffmpeg readers/encoder)
import os, sys, time, json
out = sys.argv[1]; stopf = sys.argv[2]; pat = 'render_verse_v9look_v1e'
def rd(p):
    try:
        st = open(f'/proc/{p}/status').read(); cmd = open(f'/proc/{p}/cmdline','rb').read().replace(b'\0',b' ').decode(errors='replace')
        kv = {l.split(':')[0]: l.split(':')[1].strip() for l in st.splitlines() if ':' in l}
        kb = lambda k: int(kv.get(k,'0 kB').split()[0])//1024
        return dict(pid=p, ppid=int(kv['PPid']), cmd=cmd, anon=kb('RssAnon'), file=kb('RssFile'), shm=kb('RssShmem'), hwm=kb('VmHWM'))
    except Exception: return None
peak = {}; f = open(out, 'a')
while not os.path.exists(stopf):
    ps = [x for x in (rd(int(p)) for p in os.listdir('/proc') if p.isdigit()) if x]
    kids = {}
    for x in ps: kids.setdefault(x['ppid'], []).append(x)
    ma = int([l for l in open('/proc/meminfo') if l.startswith('MemAvailable')][0].split()[1])//1024
    rows = []
    for x in ps:
        if pat in x['cmd'] and 'python' in x['cmd'].split(' ')[0]:
            ch = kids.get(x['pid'], []); rdr = [c for c in ch if ' -i ' in c['cmd'] and 'rawvideo' in c['cmd'] and '-' == c['cmd'].strip().split(' ')[-1]]
            enc = [c for c in ch if c not in rdr]
            tag = x['cmd'].split('--out ')[1].split(' ')[0].split('/')[-1] if '--out ' in x['cmd'] else str(x['pid'])
            r = dict(tag=tag, py_anon=x['anon'], py_file=x['file'], readers=sum(c['anon']+c['file'] for c in rdr), enc=sum(c['anon']+c['file'] for c in enc), nrd=len(rdr))
            r['total'] = r['py_anon'] + r['py_file'] + r['readers'] + r['enc']; rows.append(r)
            pk = peak.setdefault(tag, {}); [pk.__setitem__(k, max(pk.get(k, 0), v)) for k, v in r.items() if isinstance(v, int)]
    f.write(json.dumps(dict(t=time.strftime('%H:%M:%S'), avail=ma, w=rows)) + '\n'); f.flush()
    peak['_min_avail'] = min(peak.get('_min_avail', 10**9), ma)
    json.dump(peak, open(out.replace('.jsonl', '_peak.json'), 'w'), indent=1)
    time.sleep(2)
