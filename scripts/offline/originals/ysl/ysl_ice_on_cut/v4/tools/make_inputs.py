"""Per spot: the frames sent to Sync (lossless-ish H.264 from the Seedance clip) and the vocal-stem slice that drives them,
both written as data: URIs for Fal's ffmpeg compose (which hosts them as one mp4 the lip-sync model can fetch)."""
import json,subprocess,base64,os
V4='/workspace/ysl_ice_on_cut/v4'; ROOT='/workspace/ysl_ice_on_cut'; FPS=24
VOC='/workspace/ysl_lipsync_test/vocals_full.wav'   # AVT Demucs vocals stem (asset 50f8e58d), same clock as song_master
os.makedirs(V4+'/work/inputs',exist_ok=True)
for p in json.load(open(V4+'/work/plan.json')):
    if p['reuse']: continue
    t=p['tag']; d=V4+'/work/inputs/'+t
    subprocess.run(['ffmpeg','-v','error','-y','-i',ROOT+'/media/'+p['file'],'-vf',f"trim=start_frame={p['send_a']}:end_frame={p['send_b']},setpts=PTS-STARTPTS",'-an','-c:v','libx264','-crf','14','-preset','slow','-pix_fmt','yuv420p','-r','24',d+'_video.mp4'],check=True)
    subprocess.run(['ffmpeg','-v','error','-y','-ss',f"{p['song_a']:.4f}",'-t',f"{p['send_s']:.4f}",'-i',VOC,'-ac','1','-ar','16000',d+'_vocals.wav'],check=True)
    for k,m in (('video','video/mp4'),('vocals','audio/wav')):
        ext='mp4' if k=='video' else 'wav'
        open(f'{d}_{k}.uri','w').write(f'data:{m};base64,'+base64.b64encode(open(f'{d}_{k}.{ext}','rb').read()).decode())
    print(t,p['send_b']-p['send_a'],'fr',int(p['send_s']*1000),'ms',os.path.getsize(d+'_video.uri'))
