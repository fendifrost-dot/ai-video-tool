#!/usr/bin/env python3
"""YSL "Ice On" v5 cold open (47.208 s) = hybrid of v3 and v4, chosen per sync spot by WHO is singing in the montage:
  - Fendi's own face  -> v3 REAL TAKE clip (IMG_5633.mov, synced song = cam + 0.852 s, v3 framing/grade, 1 s handles)
  - a different AI character -> v4 Sync lipsync-2-pro mouth/jaw re-sync of the Seedance clip
Everything else (b-roll montage clips, 44 timeline cut points, 47.208 s, album master from 13.792 s) is unchanged.
Run: /workspace/.venv-lips/bin/python tools/build_v5.py"""
import json, os, sys, shutil, csv, subprocess
sys.path.insert(0,'/workspace/ysl_ice_on_cut/v3/tools')
import build_v3 as B          # rate(), file_el(), SONG_FR
from xml.sax.saxutils import escape
import xml.etree.ElementTree as ET
V5=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); ROOT=os.path.dirname(V5)
FPS=24; T0=331; SONG='song_master_24bit.wav'
# who sings in each sync spot (judged from the frames: Fendi = full beard + glasses; work/who_v5.jpg)
WHO={'c009':'fendi','c010':'ai','c011':'fendi','c013':'ai','c016':'fendi','c017':'fendi','c023':'fendi','c025':'fendi',
     'c027':'fendi','c028':'fendi','c030a':'fendi','c030b':'fendi','c033':'fendi','c034':'fendi'}
WHO_NOTE={'c010':'AI character (beanie, chain, clean-shaven), not Fendi',
          'c013':'AI character (the same beanie/camera guy as c010, filming in the SUV), not Fendi'}
v3=json.load(open(ROOT+'/v3/work/edl_v3_resolved.json')); v4=json.load(open(ROOT+'/v4/work/edl_v4_resolved.json'))
v1=json.load(open(ROOT+'/analysis/edl_v1_resolved.json'))['cold']
segs=[]
for a,b in zip(v3['segs'],v4['segs']):
    assert (a['start'],a['end'])==(b['start'],b['end'])
    if a['kind']=='take':
        tag=b['tag']; assert a['key']==tag
        if WHO[tag]=='fendi': s=dict(a,tag=tag,kind='take',src_dir='v3',who='Fendi')
        else: s=dict(b,dur=97,src_dir='v4',who=WHO_NOTE[tag])
    else:
        s=dict(a,tag=a['key'],src_dir='v3',who='')
    segs.append(s)
for x,y in zip(segs,segs[1:]): assert x['end']==y['start']
cuts=[s['start'] for s in segs]+[segs[-1]['end']]; assert cuts==[s['start'] for s in v1]+[v1[-1]['end']] and cuts[-1]==1133
print('timeline cuts identical to v1-v4:',len(segs),'clips, end',cuts[-1],'=',round(cuts[-1]/FPS,3),'s')
M=V5+'/media'
for s in segs:
    if not os.path.exists(f"{M}/{s['file']}"): shutil.copy2(f"{ROOT}/{s['src_dir']}/media/{s['file']}",M)
if not os.path.exists(f'{M}/{SONG}'): shutil.copy2(f'{ROOT}/v3/media/{SONG}',M)
for s in segs:
    n=int(subprocess.run(['ffprobe','-v','error','-count_frames','-select_streams','v','-show_entries','stream=nb_read_frames','-of','csv=p=0',f"{M}/{s['file']}"],capture_output=True,text=True).stdout)
    assert n==s['dur'] and s['src_out']<=n,(s['file'],n,s['dur'])

def write_xml(path):
    defined=set(); v=[]; dur=segs[-1]['end']
    for i,s in enumerate(segs):
        if s['kind']=='take':
            nm=f"REAL TAKE {s['tag']} - {s['framing']}"; lab='Forest'; fid='file-take-'+s['tag']; aud=True
            com=(f"FENDI spot -> real take. {s['label']} | media {s['file']} = IMG_5633.mov cam {s['cam_in']-1:.3f}-{s['cam_out']+1:.3f}s (1 s handles) | used cam {s['cam_in']:.3f}-{s['cam_out']:.3f}s "
                 f"| song {s['song_in']:.3f}-{s['song_out']:.3f}s | sync: song = cam + 0.852 s | clip audio = take room bleed (not in sequence)")
        elif s['kind']=='pro':
            nm=f"PRO LIP-SYNC {s['tag']} (AI character)"; lab='Cerulean'; fid='file-pro-'+s['tag']; aud=False
            com=(f"{s['who']} -> v4 Sync lipsync-2-pro mouth/jaw re-sync. {s['label']} | src {s['src_in']/FPS:.3f}-{s['src_out']/FPS:.3f}s | song {s['song_in']:.3f}-{s['song_out']:.3f}s")
        else:
            nm=f"{s['key']} b-roll" if s.get('mode')=='free' else f"{s['key']} montage"; lab='Iris'; fid='file-'+s['key']; aud=False
            com=f"{s['label']} | src {s['src_in']/FPS:.3f}-{s['src_out']/FPS:.3f}s | song {s['song_in']:.2f}-{s['song_out']:.2f}s"
        v.append(f'<clipitem id="v5-v{i+1}"><name>{escape(nm)}</name><enabled>TRUE</enabled><duration>{s["dur"]}</duration>{B.rate()}'
                 f'<start>{s["start"]}</start><end>{s["end"]}</end><in>{s["src_in"]}</in><out>{s["src_out"]}</out>'
                 f'{B.file_el(fid,s["file"],s["dur"],True,defined,audio_too=aud)}'
                 f'<labels><label2>{lab}</label2></labels><comments><mastercomment1>{escape(com)}</mastercomment1></comments></clipitem>')
    a=[]
    for ch in (1,2):
        a.append(f'<track><clipitem id="v5-a{ch}"><name>YSL (Ice On) - album master</name><enabled>TRUE</enabled><duration>{B.SONG_FR}</duration>{B.rate()}'
                 f'<start>0</start><end>{dur}</end><in>{T0}</in><out>{T0+dur}</out>{B.file_el("file-song",SONG,B.SONG_FR,False,defined)}'
                 f'<sourcetrack><mediatype>audio</mediatype><trackindex>{ch}</trackindex></sourcetrack></clipitem>'
                 f'<enabled>TRUE</enabled><locked>FALSE</locked><outputchannelindex>{ch}</outputchannelindex></track>')
    mk=''.join(f'<marker><name>{escape(("REAL TAKE " if s["kind"]=="take" else "PRO LIP-SYNC (AI) ")+s["tag"])}</name><comment>{escape(s["who"] or "")}</comment><in>{s["start"]}</in><out>{s["end"]}</out></marker>'
               for s in segs if s['kind'] in ('take','pro'))
    xml=('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><project><name>YSL Ice On v5</name><children>'
         f'<sequence id="seq-v5-cold"><name>YSL_IceOn_v5_COLDOPEN_hybrid</name><duration>{dur}</duration>{B.rate()}'
         f'<timecode>{B.rate()}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>'
         f'<media><video><format><samplecharacteristics>{B.rate()}<width>720</width><height>1280</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance><colordepth>24</colordepth></samplecharacteristics></format>'
         f'<track>{"".join(v)}<enabled>TRUE</enabled><locked>FALSE</locked></track></video>'
         f'<audio><numOutputChannels>2</numOutputChannels><format><samplecharacteristics><depth>24</depth><samplerate>48000</samplerate></samplecharacteristics></format>'
         f'{"".join(a)}</audio></media>{mk}</sequence></children></project></xmeml>\n')
    open(path,'w').write(xml); ET.parse(path)
write_xml(V5+'/ysl_ice_on_v5.xml')
with open(V5+'/edl_v5_coldopen.csv','w',newline='') as fh:
    w=csv.writer(fh); w.writerow('idx,tl_in_s,tl_out_s,dur_s,tl_in_fr,tl_out_fr,song_in_s,song_out_s,shot,kind,who,file,src_in_fr,src_out_fr,cam_in_s_IMG5633,cam_out_s_IMG5633,label'.split(','))
    for i,s in enumerate(segs,1):
        w.writerow([i,f"{s['start']/FPS:.3f}",f"{s['end']/FPS:.3f}",f"{(s['end']-s['start'])/FPS:.3f}",s['start'],s['end'],f"{s['song_in']:.3f}",f"{s['song_out']:.3f}",
                    s['tag'],{'take':'real_take','pro':'pro_lipsync','montage':'montage'}[s['kind']],s['who'],s['file'],s['src_in'],s['src_out'],
                    f"{s['cam_in']:.3f}" if s.get('cam_in') is not None else '',f"{s['cam_out']:.3f}" if s.get('cam_out') is not None else '',s['label']])
json.dump(dict(segs=segs,T0=T0,WHO=WHO),open(V5+'/work/edl_v5_resolved.json','w'),indent=1,default=list)
print('real takes:',[s['tag'] for s in segs if s['kind']=='take']); print('pro (AI):',[s['tag'] for s in segs if s['kind']=='pro'])
