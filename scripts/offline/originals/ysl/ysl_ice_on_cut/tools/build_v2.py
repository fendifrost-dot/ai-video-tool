import json, os, sys, subprocess, xml.etree.ElementTree as ET
from xml.sax.saxutils import escape
sys.path.insert(0, os.path.dirname(__file__))
from edl_v1 import SEGMENTS, INTRO
ROOT='/workspace/ysl_ice_on_cut'; MEDIA=ROOT+'/media'
FPS=24; CLIP_FR=97
# v2: global lip-sync slip. SHIFT_FR<0 = picture EARLIER vs song (source in-point moves later by |SHIFT_FR|).
SHIFT_FR=int(os.environ.get('SHIFT_FR','-6'))
TAG=os.environ.get('V2_TAG','v2')
FIX_FLASH=os.environ.get('FIX_FLASH','1')=='1'
OUTXML=os.environ.get('V2_XML',ROOT+'/ysl_ice_on_v2.xml')
HOLD_DIR=MEDIA  # hold files live next to the clips so the XML media root stays one folder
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
        is_ls = mode=='sync' and 'LIPSYNC' in notes and 'n/a' not in notes
        if mode=='sync':
            src_in=round((si-ss(k))*FPS) + (-SHIFT_FR if is_ls else 0)
        else:
            src_in=round(fin*FPS)
        src_out=src_in+(en-st)
        hold=0; hold_src=None
        # FIX_FLASH: the slip can drag a montage's internal AI cut inside the shot, flashing the next sub-shot for
        # |shift| frames before the timeline cut. End the main clip at that internal cut and hold the last frame
        # before it for the remainder (timeline cut unchanged), same idea as the clip-end overflow hold.
        flash_cut=None
        if is_ls and FIX_FLASH and SHIFT_FR:
            u_in=src_in+SHIFT_FR; u_out=u_in+(en-st)
            new=[round(c*FPS) for c in ana[k]['cuts'] if src_in+1<round(c*FPS)<src_out and not (u_in+1<round(c*FPS)<u_out-1)]
            if new: flash_cut=min(new)
        if flash_cut is not None:
            hold=src_out-flash_cut; src_out=flash_cut; en_main=en-hold; hold_src=flash_cut-1
        elif is_ls and src_out>CLIP_FR:   # shifted past the clip end -> hold the last frame for the overflow (timeline cut unchanged)
            hold=src_out-CLIP_FR; src_out=CLIP_FR; en_main=en-hold
        else: en_main=en
        if src_in<0 or src_out>CLIP_FR: warn.append(f'{k} {si}: source out of range {src_in}-{src_out}')
        # internal cuts crossed (>1 frame inside)
        cuts=[round(c*FPS) for c in ana[k]['cuts']]
        crossed=[c for c in cuts if src_in+1<c<src_out-1]
        fz=ana[k]['freeze']; fzr=[]
        for i in range(0,len(fz),2):
            a=float(fz[i][1]); b=float(fz[i+1][1]) if i+1<len(fz) else 4.04
            if a*FPS<src_out-1 and b*FPS>src_in+1: fzr.append((a,b))
        face = mode=='sync' and 'LIPSYNC' in notes and 'n/a' not in notes
        out.append(dict(song_in=si,song_out=so,key=k,mode=mode,start=st,end=en_main,src_in=src_in,src_out=src_out,
            label=label,cut=cut,notes=notes,crossed=[round(c/FPS,3) for c in crossed],freeze=fzr,lipsync=face,
            asset=sel[k]['id'],file=fname(k),shift=(SHIFT_FR if is_ls else 0),hold=hold))
        if hold and hold_src is not None:
            hf=f"{k}_{sel[k]['id'][:8]}_hold_f{hold_src:03d}.mp4"
            if not os.path.exists(f'{HOLD_DIR}/{hf}'):
                subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',f'{MEDIA}/{fname(k)}','-vf',f'trim=start_frame={hold_src}:end_frame={hold_src+1},setpts=PTS-STARTPTS,loop=47:1:0,setpts=N/24/TB,fps=24','-frames:v','48','-r','24','-an','-c:v','libx264','-crf','16','-pix_fmt','yuv420p',f'{HOLD_DIR}/{hf}'],check=True)
            out.append(dict(song_in=round((en_main+T0f)/FPS,3),song_out=so,key=k,mode='hold',start=en_main,end=en,src_in=0,src_out=hold,
                label=f'{label} [frame {hold_src} hold {hold} fr, hides internal AI cut]',cut='flash-fix hold',notes=notes,crossed=[],freeze=[],lipsync=face,
                asset=sel[k]['id'],file=hf,shift=SHIFT_FR,hold=hold))
        elif hold:
            hf=f"{k}_{sel[k]['id'][:8]}_lastframe_hold.mp4"
            if not os.path.exists(f'{HOLD_DIR}/{hf}'):
                subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-sseof','-0.2','-i',f'{MEDIA}/{fname(k)}','-vf','select=eq(n\\,0),loop=47:1:0,setpts=N/24/TB,fps=24','-frames:v','48','-r','24','-an','-c:v','libx264','-crf','16','-pix_fmt','yuv420p',f'{HOLD_DIR}/{hf}'],check=True)
            out.append(dict(song_in=round((en_main+T0f)/FPS,3),song_out=so,key=k,mode='hold',start=en_main,end=en,src_in=0,src_out=hold,
                label=f'{label} [last-frame hold {hold} fr]',cut='slip overflow hold',notes=notes,crossed=[],freeze=[],lipsync=face,
                asset=sel[k]['id'],file=hf,shift=SHIFT_FR,hold=hold))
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
        if s['lipsync']: nm=f"LIPSYNC SLIP {s['shift']:+d}fr {s['key']}"+(" HOLD" if s['mode']=='hold' else '')
        elif s['label'].startswith('INTRO-SCRAPPED'): nm=f"INTRO-SCRAPPED {s['key']}"
        else: nm=f"{s['key']} {'b-roll' if s['mode']=='free' else 'sync'}"
        lab='Rose' if s['lipsync'] else ('Lavender' if nm.startswith('INTRO') else ('Mango' if s['mode']=='sync' else 'Iris'))
        comment=escape(f"{s['label']} | asset {s['asset']} | src {s['src_in']/FPS:.3f}-{s['src_out']/FPS:.3f}s | song {s['song_in']:.2f}-{s['song_out']:.2f}s | {s['cut']} | v2 slip {s.get('shift',0):+d} fr (neg = picture earlier){' | hold '+str(s['hold'])+' fr' if s.get('hold') else ''}")
        mk=''
        if s['lipsync']:
            mk=f'<marker><name>LIPSYNC PENDING {s["key"]}</name><comment>{escape("Swap in the fixed lip-sync take for "+s["key"]+"; keep source in synced to song "+format(s["song_in"],".2f")+" s")}</comment><in>{s["src_in"]}</in><out>-1</out></marker>'
        v.append(f'<clipitem id="{sid}-v{i+1}"><name>{escape(nm)}</name><enabled>TRUE</enabled><duration>{48 if s["mode"]=="hold" else CLIP_FR}</duration>{rate()}'
                 f'<start>{s["start"]}</start><end>{s["end"]}</end><in>{s["src_in"]}</in><out>{s["src_out"]}</out>'
                 f'{file_el(("file-hold-"+s["file"][:-4] if s["mode"]=="hold" else "file-"+s["key"]), s["file"], 48 if s["mode"]=="hold" else CLIP_FR, True, defined)}'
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
xml=('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><project><name>YSL Ice On '+TAG+'</name><children>'
     + seq_xml('seq-cold','YSL_IceOn_'+TAG+f'_COLDOPEN_slip{SHIFT_FR:+d}',cold,T0_cold,defined)
     + seq_xml('seq-full','YSL_IceOn_'+TAG+'_FULL61_ref (intro kept for reference)',full,0,set(['file-'+k for k in []])|defined)
     + '</children></project></xmeml>\n')
open(OUTXML,'w').write(xml)
ET.parse(OUTXML)
json.dump({'cold':cold,'full':full,'T0_cold':T0_cold,'shift_fr':SHIFT_FR},open(os.environ.get('V2_JSON',ROOT+'/analysis/edl_v2_resolved.json'),'w'),indent=1)
for nm,segs,w in (('COLD',cold,w1),('FULL',full,w2)):
    print(nm,'segments',len(segs),'duration',segs[-1]['end'],'fr =',round(segs[-1]['end']/FPS,3),'s; warnings:',w)
for s in cold:
    flag=('X-CUT '+str(s['crossed']) if s['crossed'] else '')+(' FREEZE '+str(s['freeze']) if s['freeze'] else '')
    if s['mode']=='hold': flag+=f" HOLD {s['hold']}fr"
    print(f"{s['start']/FPS:6.2f}-{s['end']/FPS:6.2f} {(s['end']-s['start'])/FPS:4.2f}s {s['key']} {s['mode']:4} src {s['src_in']/FPS:.2f}-{s['src_out']/FPS:.2f} {'LS' if s['lipsync'] else '  '} {flag}")
# EDL CSV for the cold open
import csv
with open(os.environ.get('V2_CSV',ROOT+'/edl_v2_coldopen.csv'),'w',newline='') as fh:
    w=csv.writer(fh); w.writerow('idx,tl_in_s,tl_out_s,dur_s,song_in,song_out,shot,mode,asset_id,file,src_in_s,src_out_s,lipsync_pending,slip_fr,hold_fr,label'.split(','))
    for i,s in enumerate(cold,1):
        w.writerow([i,f"{s['start']/FPS:.3f}",f"{s['end']/FPS:.3f}",f"{(s['end']-s['start'])/FPS:.3f}",s['song_in'],s['song_out'],s['key'],s['mode'],s['asset'],s['file'],
                    f"{s['src_in']/FPS:.3f}",f"{s['src_out']/FPS:.3f}",s['lipsync'],s.get('shift',0),s.get('hold',0),s['label']])
