#!/usr/bin/env python3
"""YSL "Ice On" v3 cold open (47.208 s): every LIPSYNC spot of v1/v2 is replaced with Fendi's REAL continuous
performance take (IMG_5633.mov), synced to the album master via the take's own room-bleed audio.
Timeline cut points are identical to v1 (44 cuts). AI montage clips stay as b-roll only.

Clocks (all 24 fps):
  timeline frame f  -> song time (f + T0)/24, T0 = 331 (song in-point 13.7917 s, same as v1/v2/editor import)
  song time         =  cam time + OFF, OFF = 0.852 s (band-passed cross-correlation of the take's bleed vs master)
  take excerpt      =  IMG_5633.mov 12.000-62.000 s, conformed 59.94->24p (frame n = cam 12 + n/24 s)
  => excerpt frame  =  f + T0 - (12 + OFF)*24 = f + 22.552 -> f + 23 (picture 0.45 fr = 19 ms early, i.e. audio
     very slightly late, the forgiving direction). Measured offsets sit at 0.836-0.852 s, which makes it 0-0.45 fr.
Run with the venv that has cv2/scipy:  /workspace/.venv-lips/bin/python tools/build_v3.py [--no-render]
"""
import json, os, sys, subprocess, csv, numpy as np, cv2
from xml.sax.saxutils import escape
import xml.etree.ElementTree as ET
from scipy.ndimage import gaussian_filter1d
V3=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); ROOT=os.path.dirname(V3)
MEDIA=ROOT+'/media'; V3M=V3+'/media'; WORK=V3+'/work'
FPS=24; T0=331; OFF=0.852; EXC0=12.0; CLIP_FR=97; HANDLE=24
SRC_OFF=round(T0-(EXC0+OFF)*FPS)   # 23
TAKE=WORK+'/take_cam12-62_sdr_24p.mp4'; TAKE_N=1200
SONG='song_master_24bit.wav'; SONG_FR=int(201.874313*FPS)
OUT_W,OUT_H=720,1280
GRADE="curves=all='0/0 0.25/0.16 0.5/0.39 0.8/0.68 1/0.86',eq=saturation=0.82,colorbalance=rs=-0.025:bs=0.035:rm=-0.02:bm=0.025:bh=0.02,vignette=angle=PI/4"
# framing per spot: (name, crop width at spot start, at spot end, face-centre height as fraction of the window)
FRAMING={
 'c009':('medium',720,700,0.30), 'c010':('close push-in',560,500,0.34), 'c011':('wide',1080,1080,None),
 'c013':('medium -> close push-in',780,600,0.30), 'c016':('close',540,530,0.34), 'c017':('wide -> medium push-in',1080,860,0.28),
 'c023':('medium',700,690,0.30), 'c025':('close',520,510,0.34), 'c027':('wide (slight push)',1000,920,0.30),
 'c028':('medium',720,680,0.30), 'c030a':('close push-in',560,500,0.34), 'c030b':('wide',1080,1080,None),
 'c033':('medium push-in',740,660,0.30), 'c034':('wide full body',1080,1080,None)}

v1=json.load(open(ROOT+'/analysis/edl_v1_resolved.json')); cold=v1['cold']; assert v1['T0_cold']==T0
ft=json.load(open(WORK+'/face_track.json'))
def interp(key):
    a=np.array([o[key] if o[key] is not None else np.nan for o in ft],float); i=np.arange(len(a)); ok=~np.isnan(a)
    return np.interp(i,i[ok],a[ok])
FX=gaussian_filter1d(interp('x'),10); FY=gaussian_filter1d(interp('y'),10); RAWX=interp('x'); FH=interp('h')

def spots():
    out=[]; seen={}
    for i,s in enumerate(cold):
        if not s['lipsync']: continue
        k=s['key']; seen[k]=seen.get(k,0)+1
        tag=k if k!='c030' else ('c030a' if seen[k]==1 else 'c030b')
        n=s['end']-s['start']; ex_in=s['start']+SRC_OFF; ex_out=s['end']+SRC_OFF
        a=ex_in-HANDLE; b=ex_out+HANDLE
        assert a>=0 and b<=TAKE_N, (k,a,b)
        out.append(dict(idx=i,tag=tag,key=k,start=s['start'],end=s['end'],n=n,ex_in=ex_in,ex_out=ex_out,med_a=a,med_b=b,
                        file=f"v3_take_{tag}_tl{s['start']:04d}.mp4"))
    return out

def window(sp,fr):
    """crop (x0,y0,w) in the 1080x1920 take for excerpt frame fr of spot sp"""
    name,w0,w1,fy=FRAMING[sp['tag']]
    u=np.clip((fr-sp['ex_in'])/max(1,sp['n']-1),0,1); u=u*u*(3-2*u)   # ease in/out push
    w=w0+(w1-w0)*u; h=w*16/9
    x0=np.clip(FX[fr]-w/2,0,1080-w)
    y0=np.clip(FY[fr]-fy*h,0,1920-h) if fy is not None else (1920-h)/2
    return x0,y0,w

def render(sps):
    os.makedirs(V3M,exist_ok=True)
    procs={}
    cap=cv2.VideoCapture(TAKE); fr=0
    first=min(s['med_a'] for s in sps); last=max(s['med_b'] for s in sps)
    while fr<last:
        ok,img=cap.read(); assert ok
        for s in sps:
            if s['med_a']<=fr<s['med_b']:
                if s['tag'] not in procs:
                    p=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{OUT_W}x{OUT_H}','-r','24','-i','-',
                        '-ss',f"{s['med_a']/FPS:.6f}",'-t',f"{(s['med_b']-s['med_a'])/FPS:.6f}",'-i',TAKE,'-map','0:v','-map','1:a',
                        '-vf',GRADE+',format=yuv420p','-c:v','libx264','-crf','15','-preset','medium','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',
                        '-c:a','aac','-b:a','160k','-shortest',f"{V3M}/{s['file']}"],stdin=subprocess.PIPE)
                    procs[s['tag']]=p
                x0,y0,w=window(s,fr); sc=OUT_W/w
                M=np.float32([[sc,0,-x0*sc],[0,sc,-y0*sc]])
                o=cv2.warpAffine(img,M,(OUT_W,OUT_H),flags=cv2.INTER_CUBIC if sc>1 else cv2.INTER_AREA,borderMode=cv2.BORDER_REPLICATE)
                procs[s['tag']].stdin.write(o.tobytes())
                if fr==s['med_b']-1: procs[s['tag']].stdin.close(); procs[s['tag']].wait()
        fr+=1
    for p in procs.values():
        if p.poll() is None: p.stdin.close(); p.wait()

def margins(s):
    """worst-case face position inside the visible window during the spot core (fraction from edge)"""
    worst=1
    for fr in range(s['ex_in'],s['ex_out']):
        x0,y0,w=window(s,fr); fx=(RAWX[fr]-x0)/w; worst=min(worst,fx,1-fx)
    return round(worst,3)

def rate(): return f'<rate><timebase>{FPS}</timebase><ntsc>FALSE</ntsc></rate>'
def file_el(fid,name,dur,video,defined,w=720,h=1280,audio_too=False):
    if fid in defined: return f'<file id="{fid}"/>'
    defined.add(fid)
    if video:
        media=(f'<media><video><samplecharacteristics>{rate()}<width>{w}</width><height>{h}</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></video>'
               +('<audio><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount></audio>' if audio_too else '')+'</media>')
    else:
        media='<media><audio><samplecharacteristics><depth>24</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount></audio></media>'
    return (f'<file id="{fid}"><name>{escape(name)}</name><pathurl>file://localhost/__MEDIA_ROOT__/{escape(name)}</pathurl>'
            f'{rate()}<duration>{dur}</duration><timecode>{rate()}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>{media}</file>')

def segments(sps):
    by={s['idx']:s for s in sps}; out=[]
    for i,s in enumerate(cold):
        if i in by:
            p=by[i]; nm,w0,w1,_=FRAMING[p['tag']]
            out.append(dict(kind='take',start=s['start'],end=s['end'],src_in=HANDLE,src_out=HANDLE+p['n'],file=p['file'],dur=p['med_b']-p['med_a'],key=p['tag'],
                 song_in=(s['start']+T0)/FPS,song_out=(s['end']+T0)/FPS,cam_in=EXC0+p['ex_in']/FPS,cam_out=EXC0+p['ex_out']/FPS,
                 label=f"REAL TAKE {p['tag']} ({nm}) replaces AI lip-sync: {s['label']}",framing=nm,notes=s['notes']))
        else:
            out.append(dict(kind='montage',start=s['start'],end=s['end'],src_in=s['src_in'],src_out=s['src_out'],file=s['file'],dur=CLIP_FR,key=s['key'],
                 song_in=(s['start']+T0)/FPS,song_out=(s['end']+T0)/FPS,cam_in=None,cam_out=None,label=s['label'],framing='',notes=s['notes'],mode=s['mode']))
    return out

def write_xml(segs,path):
    defined=set(); v=[]; dur=segs[-1]['end']
    for i,s in enumerate(segs):
        if s['kind']=='take':
            nm=f"REAL TAKE {s['key']} - {s['framing']}"; lab='Forest'
            com=f"{s['label']} | media {s['file']} = IMG_5633.mov cam {s['cam_in']-HANDLE/FPS:.3f}-{s['cam_out']+HANDLE/FPS:.3f}s (1 s handles), graded+reframed 720x1280 | used cam {s['cam_in']:.3f}-{s['cam_out']:.3f}s | song {s['song_in']:.3f}-{s['song_out']:.3f}s | sync: song = cam + {OFF} s | clip audio = the take's own room bleed (muted in sequence, for checking)"
            fid='file-take-'+s['key']
        else:
            nm=f"{s['key']} b-roll" if s.get('mode')=='free' else f"{s['key']} montage (no face)"; lab='Iris' if s.get('mode')=='free' else 'Mango'
            com=f"{s['label']} | src {s['src_in']/FPS:.3f}-{s['src_out']/FPS:.3f}s | song {s['song_in']:.2f}-{s['song_out']:.2f}s"
            fid='file-'+s['key']
        v.append(f'<clipitem id="v3-v{i+1}"><name>{escape(nm)}</name><enabled>TRUE</enabled><duration>{s["dur"]}</duration>{rate()}'
                 f'<start>{s["start"]}</start><end>{s["end"]}</end><in>{s["src_in"]}</in><out>{s["src_out"]}</out>'
                 f'{file_el(fid,s["file"],s["dur"],True,defined,audio_too=(s["kind"]=="take"))}'
                 f'<labels><label2>{lab}</label2></labels><comments><mastercomment1>{escape(com)}</mastercomment1></comments></clipitem>')
    a=[]
    for ch in (1,2):
        a.append(f'<track><clipitem id="v3-a{ch}"><name>YSL (Ice On) - album master</name><enabled>TRUE</enabled><duration>{SONG_FR}</duration>{rate()}'
                 f'<start>0</start><end>{dur}</end><in>{T0}</in><out>{T0+dur}</out>{file_el("file-song",SONG,SONG_FR,False,defined)}'
                 f'<sourcetrack><mediatype>audio</mediatype><trackindex>{ch}</trackindex></sourcetrack></clipitem>'
                 f'<enabled>TRUE</enabled><locked>FALSE</locked><outputchannelindex>{ch}</outputchannelindex></track>')
    mk=''.join(f'<marker><name>{escape("REAL TAKE "+s["key"])}</name><comment>{escape(s["notes"])}</comment><in>{s["start"]}</in><out>{s["end"]}</out></marker>' for s in segs if s['kind']=='take')
    xml=('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><project><name>YSL Ice On v3</name><children>'
         f'<sequence id="seq-v3-cold"><name>YSL_IceOn_v3_COLDOPEN_realtake</name><duration>{dur}</duration>{rate()}'
         f'<timecode>{rate()}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>'
         f'<media><video><format><samplecharacteristics>{rate()}<width>720</width><height>1280</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance><colordepth>24</colordepth></samplecharacteristics></format>'
         f'<track>{"".join(v)}<enabled>TRUE</enabled><locked>FALSE</locked></track></video>'
         f'<audio><numOutputChannels>2</numOutputChannels><format><samplecharacteristics><depth>24</depth><samplerate>48000</samplerate></samplecharacteristics></format>'
         f'{"".join(a)}</audio></media>{mk}</sequence></children></project></xmeml>\n')
    open(path,'w').write(xml); ET.parse(path)

if __name__=='__main__':
    sps=spots()
    print('SRC_OFF',SRC_OFF,'spots',len(sps))
    if '--no-render' not in sys.argv: render(sps)
    segs=segments(sps)
    for a,b in zip(segs,segs[1:]): assert a['end']==b['start']
    v1cuts=[s['start'] for s in cold]+[cold[-1]['end']]; v3cuts=[s['start'] for s in segs]+[segs[-1]['end']]
    assert v1cuts==v3cuts; print('timeline cuts identical to v1:',len(v1cuts)-1,'clips, end frame',v3cuts[-1],'=',v3cuts[-1]/FPS,'s')
    for s in sps:
        n=int(subprocess.run(['ffprobe','-v','error','-count_frames','-select_streams','v','-show_entries','stream=nb_read_frames','-of','csv=p=0',f"{V3M}/{s['file']}"],capture_output=True,text=True).stdout.strip())
        s['media_frames']=n; s['face_margin']=margins(s)
        assert n==s['med_b']-s['med_a'], (s['file'],n)
    write_xml(segs,V3+'/ysl_ice_on_v3.xml')
    with open(V3+'/edl_v3_coldopen.csv','w',newline='') as fh:
        w=csv.writer(fh); w.writerow('idx,tl_in_s,tl_out_s,dur_s,tl_in_fr,tl_out_fr,song_in_s,song_out_s,shot,kind,file,src_in_s,src_out_s,cam_in_s_IMG5633,cam_out_s_IMG5633,framing,label'.split(','))
        for i,s in enumerate(segs,1):
            w.writerow([i,f"{s['start']/FPS:.3f}",f"{s['end']/FPS:.3f}",f"{(s['end']-s['start'])/FPS:.3f}",s['start'],s['end'],f"{s['song_in']:.3f}",f"{s['song_out']:.3f}",s['key'],s['kind'],s['file'],
                        f"{s['src_in']/FPS:.3f}",f"{s['src_out']/FPS:.3f}",'' if s['cam_in'] is None else f"{s['cam_in']:.3f}",'' if s['cam_out'] is None else f"{s['cam_out']:.3f}",s['framing'],s['label']])
    json.dump(dict(segs=segs,spots=sps,T0=T0,OFF=OFF,SRC_OFF=SRC_OFF,HANDLE=HANDLE),open(V3+'/work/edl_v3_resolved.json','w'),indent=1)
    for s in sps: print(f"{s['tag']:6} tl {s['start']/FPS:6.3f}-{s['end']/FPS:6.3f} cam {EXC0+s['ex_in']/FPS:7.3f}-{EXC0+s['ex_out']/FPS:7.3f} {FRAMING[s['tag']][0]:24} face margin {s['face_margin']}")
