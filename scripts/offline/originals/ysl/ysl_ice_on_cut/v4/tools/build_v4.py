#!/usr/bin/env python3
"""YSL "Ice On" v4 cold open (47.208 s): v1 edit (44 cut points, 47.208 s, song in-point 13.792 s), with the 14 LIPSYNC spots
replaced by Sync lipsync-2-pro mouth/jaw-only re-syncs of the same Seedance montage clips, driven by the Demucs vocal stem at
each spot's exact song position.

Why v1 source ranges (no v2 -6 slip): the mouth is re-driven to the song, so the slip is moot. On v1 ranges each montage's
internal AI cut already lands on the timeline cut, so v2's flash-fix freeze holds are not needed: 44 clip items, no holds,
no frozen mouths.

Media for each sync spot = full 97-frame clip (media/v4_pro_<tag>_<asset8>.mp4) where only the sent face range was
composited (tools/composite_v4.py), so XML in/out points are on the original source clock. Every other frame, and every
pixel outside the feathered mouth/jaw mask, is the original Seedance frame.
Run: /workspace/.venv-lips/bin/python tools/build_v4.py"""
import json, os, sys, shutil, csv, subprocess
sys.path.insert(0,'/workspace/ysl_ice_on_cut/v3/tools')
import build_v3 as B   # reuse rate()/file_el()  (module import only reads v3 json; harmless)
from xml.sax.saxutils import escape
import xml.etree.ElementTree as ET
V4=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); ROOT=os.path.dirname(V4)
FPS=24; T0=331; CLIP_FR=97; SONG='song_master_24bit.wav'; SONG_FR=B.SONG_FR
v1=json.load(open(ROOT+'/analysis/edl_v1_resolved.json')); cold=v1['cold']; assert v1['T0_cold']==T0
plan={p['ci']:p for p in json.load(open(V4+'/work/plan.json'))}
rep=json.load(open(V4+'/work/composite_report.json'))
FLAG=json.load(open(V4+'/work/flags.json')) if os.path.exists(V4+'/work/flags.json') else {}

segs=[]
for i,s in enumerate(cold):
    d=dict(start=s['start'],end=s['end'],src_in=s['src_in'],src_out=s['src_out'],key=s['key'],label=s['label'],notes=s['notes'],
           song_in=(s['start']+T0)/FPS,song_out=(s['end']+T0)/FPS,mode=s['mode'],orig=s['file'])
    if s['lipsync']:
        p=plan[i]; t=p['tag']; assert (p['src_in'],p['src_out'])==(s['src_in'],s['src_out'])
        d.update(kind='pro',tag=t,file=rep[t]['media'],him=(p['him_a'],p['him_b']),send=(p['send_a'],p['send_b']),flag=FLAG.get(t,''))
    else:
        d.update(kind='montage',tag=s['key'],file=s['file'])
    segs.append(d)
for a,b in zip(segs,segs[1:]): assert a['end']==b['start']
v1cuts=[s['start'] for s in cold]+[cold[-1]['end']]; v4cuts=[s['start'] for s in segs]+[segs[-1]['end']]
assert v1cuts==v4cuts and v4cuts[-1]==1133
print('timeline cuts identical to v1/v2:',len(segs),'clips, end frame',v4cuts[-1],'=',round(v4cuts[-1]/FPS,3),'s; holds: 0')

# self-contained media folder
M=V4+'/media'; os.makedirs(M,exist_ok=True)
for s in segs:
    if s['kind']=='montage' and not os.path.exists(f"{M}/{s['file']}"): shutil.copy2(f"{ROOT}/media/{s['file']}",M)
if not os.path.exists(f'{M}/{SONG}'): shutil.copy2(f'{ROOT}/media/{SONG}',M)
for s in segs:
    n=int(subprocess.run(['ffprobe','-v','error','-count_frames','-select_streams','v','-show_entries','stream=nb_read_frames','-of','csv=p=0',f"{M}/{s['file']}"],capture_output=True,text=True).stdout)
    assert n==CLIP_FR and s['src_out']<=n,(s['file'],n)

def write_xml(path):
    defined=set(); v=[]; dur=segs[-1]['end']
    for i,s in enumerate(segs):
        if s['kind']=='pro':
            nm=f"PRO LIP-SYNC {s['tag']}"+(' (weak)' if s['flag'] else ''); lab='Forest' if not s['flag'] else 'Mango'
            com=(f"{s['label']} | Sync lipsync-2-pro mouth/jaw-only on Seedance {s['orig']}, src fr {s['send'][0]}-{s['send'][1]} re-synced to the vocal stem "
                 f"| src {s['src_in']/FPS:.3f}-{s['src_out']/FPS:.3f}s | song {s['song_in']:.3f}-{s['song_out']:.3f}s"+(f" | NOTE {s['flag']}" if s['flag'] else ''))
            fid='file-pro-'+s['tag']
        else:
            nm=f"{s['key']} b-roll" if s['mode']=='free' else f"{s['key']} montage"; lab='Iris'
            com=f"{s['label']} | src {s['src_in']/FPS:.3f}-{s['src_out']/FPS:.3f}s | song {s['song_in']:.2f}-{s['song_out']:.2f}s"
            fid='file-'+s['key']
        v.append(f'<clipitem id="v4-v{i+1}"><name>{escape(nm)}</name><enabled>TRUE</enabled><duration>{CLIP_FR}</duration>{B.rate()}'
                 f'<start>{s["start"]}</start><end>{s["end"]}</end><in>{s["src_in"]}</in><out>{s["src_out"]}</out>'
                 f'{B.file_el(fid,s["file"],CLIP_FR,True,defined)}'
                 f'<labels><label2>{lab}</label2></labels><comments><mastercomment1>{escape(com)}</mastercomment1></comments></clipitem>')
    a=[]
    for ch in (1,2):
        a.append(f'<track><clipitem id="v4-a{ch}"><name>YSL (Ice On) - album master</name><enabled>TRUE</enabled><duration>{SONG_FR}</duration>{B.rate()}'
                 f'<start>0</start><end>{dur}</end><in>{T0}</in><out>{T0+dur}</out>{B.file_el("file-song",SONG,SONG_FR,False,defined)}'
                 f'<sourcetrack><mediatype>audio</mediatype><trackindex>{ch}</trackindex></sourcetrack></clipitem>'
                 f'<enabled>TRUE</enabled><locked>FALSE</locked><outputchannelindex>{ch}</outputchannelindex></track>')
    mk=''.join(f'<marker><name>{escape("PRO LIP-SYNC "+s["tag"])}</name><comment>{escape(s["flag"] or s["notes"])}</comment><in>{s["start"]}</in><out>{s["end"]}</out></marker>' for s in segs if s['kind']=='pro')
    xml=('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><project><name>YSL Ice On v4</name><children>'
         f'<sequence id="seq-v4-cold"><name>YSL_IceOn_v4_COLDOPEN_prosync</name><duration>{dur}</duration>{B.rate()}'
         f'<timecode>{B.rate()}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>'
         f'<media><video><format><samplecharacteristics>{B.rate()}<width>720</width><height>1280</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance><colordepth>24</colordepth></samplecharacteristics></format>'
         f'<track>{"".join(v)}<enabled>TRUE</enabled><locked>FALSE</locked></track></video>'
         f'<audio><numOutputChannels>2</numOutputChannels><format><samplecharacteristics><depth>24</depth><samplerate>48000</samplerate></samplecharacteristics></format>'
         f'{"".join(a)}</audio></media>{mk}</sequence></children></project></xmeml>\n')
    open(path,'w').write(xml); ET.parse(path)
write_xml(V4+'/ysl_ice_on_v4.xml')
with open(V4+'/edl_v4_coldopen.csv','w',newline='') as fh:
    w=csv.writer(fh); w.writerow('idx,tl_in_s,tl_out_s,dur_s,tl_in_fr,tl_out_fr,song_in_s,song_out_s,shot,kind,file,src_in_fr,src_out_fr,src_in_s,src_out_s,pro_sent_fr,flag,label'.split(','))
    for i,s in enumerate(segs,1):
        w.writerow([i,f"{s['start']/FPS:.3f}",f"{s['end']/FPS:.3f}",f"{(s['end']-s['start'])/FPS:.3f}",s['start'],s['end'],f"{s['song_in']:.3f}",f"{s['song_out']:.3f}",
                    s['tag'],s['kind'],s['file'],s['src_in'],s['src_out'],f"{s['src_in']/FPS:.3f}",f"{s['src_out']/FPS:.3f}",
                    f"{s['send'][0]}-{s['send'][1]}" if s['kind']=='pro' else '',s.get('flag',''),s['label']])
json.dump(dict(segs=segs,T0=T0),open(V4+'/work/edl_v4_resolved.json','w'),indent=1,default=list)
print('wrote ysl_ice_on_v4.xml, edl_v4_coldopen.csv, work/edl_v4_resolved.json;',sum(s['kind']=='pro' for s in segs),'pro spots')
