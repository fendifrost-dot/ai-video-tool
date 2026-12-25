import json, os, sys, subprocess, xml.etree.ElementTree as ET
from xml.sax.saxutils import escape
sys.path.insert(0, os.path.dirname(__file__))
from edl_v1 import SEGMENTS, INTRO
ROOT='/workspace/ysl_ice_on_cut'; MEDIA=ROOT+'/media'
FPS=24; CLIP_FR=97
sel=json.load(open('/workspace/sel.json'))
ana=json.load(open(ROOT+'/analysis/clip_analysis.json'))
SONG='song_master_24bit.wav'; SONG_FR=int(201.874313*FPS)

def fname(k): return f"{k}_{sel[k]['id'][:8]}.mp4"
def ss(k): return sel[k]['song_start']

def build(segs, T0f):
    """T0f: song frame (24fps) at sequence start."""
    out=[]; warn=[]
    for (si,so,k,mode,fin,label,cut,notes) in segs:
        st=round(si*FPS)-T0f; en=round(so*FPS)-T0f
        if mode=='sync':
            src_in=round((si-ss(k))*FPS)
        else:
            src_in=round(fin*FPS)
        src_out=src_in+(en-st)
        if src_in<0 or src_out>CLIP_FR: warn.append(f'{k} {si}: source out of range {src_in}-{src_out}')
        # internal cuts crossed (>1 frame inside)
        cuts=[round(c*FPS) for c in ana[k]['cuts']]
        crossed=[c for c in cuts if src_in+1<c<src_out-1]
        fz=ana[k]['freeze']; fzr=[]
        for i in range(0,len(fz),2):
            a=float(fz[i][1]); b=float(fz[i+1][1]) if i+1<len(fz) else 4.04
            if a*FPS<src_out-1 and b*FPS>src_in+1: fzr.append((a,b))
        face = mode=='sync' and 'LIPSYNC' in notes and 'n/a' not in notes
        out.append(dict(song_in=si,song_out=so,key=k,mode=mode,start=st,end=en,src_in=src_in,src_out=src_out,
            label=label,cut=cut,notes=notes,crossed=[round(c/FPS,3) for c in crossed],freeze=fzr,lipsync=face,
            asset=sel[k]['id'],file=fname(k)))
    for a,b in zip(out,out[1:]):
        if a['end']!=b['start']: warn.append(f"gap/overlap {a['key']}->{b['key']} {a['end']} {b['start']}")
    return out,warn

def rate(): return f'<rate><timebase>{FPS}</timebase><ntsc>FALSE</ntsc></rate>'
def file_el(fid, name, dur, video=True, defined=set()):
    if fid in defined: return f'<file id="{fid}"/>'
    defined.add(fid)
    if video:
        media=f'<media><video><samplecharacteristics>{rate()}<width>720</width><height>1280</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></video></media>'
    else:
        media='<media><audio><samplecharacteristics><depth>24</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount></audio></media>'
    return (f'<file id="{fid}"><name>{escape(name)}</name><pathurl>file://localhost/__MEDIA_ROOT__/{escape(name)}</pathurl>'
            f'{rate()}<duration>{dur}</duration><timecode>{rate()}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>{media}</file>')

def seq_xml(sid, name, segs, T0f, defined):
    dur=segs[-1]['end']
    v=[]
    for i,s in enumerate(segs):
        if s['lipsync']: nm=f"LIPSYNC PENDING {s['key']}"
        elif s['label'].startswith('INTRO-SCRAPPED'): nm=f"INTRO-SCRAPPED {s['key']}"
        else: nm=f"{s['key']} {'b-roll' if s['mode']=='free' else 'sync'}"
        lab='Rose' if s['lipsync'] else ('Lavender' if nm.startswith('INTRO') else ('Mango' if s['mode']=='sync' else 'Iris'))
        comment=escape(f"{s['label']} | asset {s['asset']} | src {s['src_in']/FPS:.3f}-{s['src_out']/FPS:.3f}s | song {s['song_in']:.2f}-{s['song_out']:.2f}s | {s['cut']}")
        mk=''
        if s['lipsync']:
            mk=f'<marker><name>LIPSYNC PENDING {s["key"]}</name><comment>{escape("Swap in the fixed lip-sync take for "+s["key"]+"; keep source in synced to song "+format(s["song_in"],".2f")+" s")}</comment><in>{s["src_in"]}</in><out>-1</out></marker>'
        v.append(f'<clipitem id="{sid}-v{i+1}"><name>{escape(nm)}</name><enabled>TRUE</enabled><duration>{CLIP_FR}</duration>{rate()}'
                 f'<start>{s["start"]}</start><end>{s["end"]}</end><in>{s["src_in"]}</in><out>{s["src_out"]}</out>'
                 f'{file_el("file-"+s["key"], s["file"], CLIP_FR, True, defined)}'
                 f'<labels><label2>{lab}</label2></labels><comments><mastercomment1>{comment}</mastercomment1></comments>{mk}</clipitem>')
    a=[]
    for ch in (1,2):
        a.append(f'<track><clipitem id="{sid}-a{ch}"><name>YSL (Ice On) - album master</name><enabled>TRUE</enabled><duration>{SONG_FR}</duration>{rate()}'
                 f'<start>0</start><end>{dur}</end><in>{T0f}</in><out>{T0f+dur}</out>'
                 f'{file_el("file-song", SONG, SONG_FR, False, defined)}'
                 f'<sourcetrack><mediatype>audio</mediatype><trackindex>{ch}</trackindex></sourcetrack></clipitem>'
                 f'<enabled>TRUE</enabled><locked>FALSE</locked><outputchannelindex>{ch}</outputchannelindex></track>')
    smk=''.join(f'<marker><name>{escape("LIPSYNC PENDING "+s["key"])}</name><comment>{escape(s["notes"])}</comment><in>{s["start"]}</in><out>{s["end"]}</out></marker>' for s in segs if s['lipsync'])
    return (f'<sequence id="{sid}"><name>{escape(name)}</name><duration>{dur}</duration>{rate()}'
            f'<timecode>{rate()}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>'
            f'<media><video><format><samplecharacteristics>{rate()}<width>720</width><height>1280</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance><colordepth>24</colordepth></samplecharacteristics></format>'
            f'<track>{"".join(v)}<enabled>TRUE</enabled><locked>FALSE</locked></track></video>'
            f'<audio><numOutputChannels>2</numOutputChannels><format><samplecharacteristics><depth>24</depth><samplerate>48000</samplerate></samplecharacteristics></format>'
            f'{"".join(a)}</audio></media>{smk}</sequence>')

T0_cold=round(13.80*FPS)  # 331 -> 13.7917 s
cold,w1=build(SEGMENTS,T0_cold)
full,w2=build(INTRO+SEGMENTS,0)
defined=set()
xml=('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><project><name>YSL Ice On v1</name><children>'
     + seq_xml('seq-cold','YSL_IceOn_v1_COLDOPEN',cold,T0_cold,defined)
     + seq_xml('seq-full','YSL_IceOn_v1_FULL61_ref (intro kept for reference)',full,0,set(['file-'+k for k in []])|defined)
     + '</children></project></xmeml>\n')
open(ROOT+'/ysl_ice_on_v1.xml','w').write(xml)
ET.parse(ROOT+'/ysl_ice_on_v1.xml')
json.dump({'cold':cold,'full':full,'T0_cold':T0_cold},open(ROOT+'/analysis/edl_v1_resolved.json','w'),indent=1)
for nm,segs,w in (('COLD',cold,w1),('FULL',full,w2)):
    print(nm,'segments',len(segs),'duration',segs[-1]['end'],'fr =',round(segs[-1]['end']/FPS,3),'s; warnings:',w)
for s in cold:
    flag=('X-CUT '+str(s['crossed']) if s['crossed'] else '')+(' FREEZE '+str(s['freeze']) if s['freeze'] else '')
    print(f"{s['start']/FPS:6.2f}-{s['end']/FPS:6.2f} {(s['end']-s['start'])/FPS:4.2f}s {s['key']} {s['mode']:4} src {s['src_in']/FPS:.2f}-{s['src_out']/FPS:.2f} {'LS' if s['lipsync'] else '  '} {flag}")
