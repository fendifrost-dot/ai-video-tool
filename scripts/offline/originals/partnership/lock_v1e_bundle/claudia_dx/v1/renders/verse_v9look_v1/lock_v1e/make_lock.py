#!/usr/bin/env python3
"""LOCK_v1e.json: every input the v1e verse render reads, with size + sha256 (+ backup status from avt_uploads.json when present)."""
import os, json, hashlib, glob, sys
R = '/workspace/partnership/second_half'; V = f'{R}/claudia_dx/v1'; D = f'{V}/renders/verse_v9look_v1'; L = f'{D}/lock_v1e'
def G(p): return sorted(glob.glob(p))
E = []   # (group, path, role, rebuild/backup note)
def add(group, paths, role, note=''):
    for p in ([paths] if isinstance(paths, str) else paths): E.append((group, p, role, note))
add('scripts', f'{V}/render_verse_v9look_v1e.py', 'the v1e compositor (decoder -threads 3)')
add('scripts', f'{V}/render_verse_v9look_v1e_lm.py', 'same compositor, decoder -threads 1 (lower RAM); output identical by construction (only the ffmpeg decode thread count differs, lines 38 + 113)')
add('scripts', [f'{D}/v1e_work/pipeline_v1e.sh', f'{D}/v1e_work/pipeline_v1e_lm.sh', f'{D}/v1e_work/verify_v1e.py', f'{D}/v1e_work/sheets_verse_v1e.py', f'{D}/plate_prep.py'], 'pipeline / verify / sheet / plate rebuild')
add('scripts', [f'{V}/render_verse_parallel.py', f'{V}/render_verse_v9look_p.py'], 'older parallel chunked runner (superseded: warm-up based, not exact)')
add('chunked', [f'{V}/render_verse_v9look_v1e_p.py', f'{D}/ptest_v1e/prove.sh', f'{D}/ptest_v1e/cmp.py', f'{D}/ptest_v1e/memsamp.py'], 'v1e chunk runner: state snapshots + bounded readers (frames identical to v1e; see ptest_v1e/IDENTITY.json) + its proof scripts')
add('layout', [f'{D}/slots.json', f'{D}/framing.json', f'{D}/body_lock.json'], 'slot table, per-slot framing, body locks')
add('s07fix', [f'{D}/s07fix/probe_need.json', f'{D}/s07fix/trench_alpha_S07rt_1280_full.npy', f'{D}/s07fix/trench_matte_full.py', f'{D}/s07fix/matte_join.json'], 'env BODYPLACE / S07_TAL + how the S07 matte was made')
add('s07_default', f'{R}/claudia_dx/v6work/trench_alpha_S07rt_1280.npy', 'S07_TAL default when the env var is unset (not used by v1e)')
add('plates', G(f'{D}/_plates/*_rt.npy') + G(f'{D}/_plates/*_trench_alpha.npy'), 'retimed storm slot plates + trench alpha (memmaps)', 'rebuildable: plate_prep.py + inputs/storm/*.mp4 + slots.json + matte_real/rvm_resnet50.pth/rvm_repo (RVM on CPU: re-run may not be bit-identical) -> needs a T7 copy for an exact rebuild')
add('storm_src', G(f'{R}/inputs/storm/*.mp4'), 'storm plate sources for plate_prep.py')
add('verse_mattes', [f'{R}/matte_real/verse/register.json', f'{R}/matte_real/verse/head_verse_song127.917-176.000_4K_alpha16_ffv1.mkv', f'{R}/matte_real/verse/body_v2_verse_song127.917-176.000_4K_alpha16_ffv1.mkv',
                     f'{R}/matte_real/verse/rvm_verse.py', f'{R}/matte_real/verse/rvm_verse_lib.py', f'{R}/matte_real/verse/register.py', f'{R}/matte_real/verse/degreen_verse.py', f'{R}/matte_real/verse/degreen_verse_log.json',
                     f'{R}/matte_real/verse/continuity_head.json', f'{R}/matte_real/verse/continuity_body.json'], 'RVM verse mattes sf3070-4223 (16-bit alpha) + register + how they were made')
add('verse_src', G(f'{R}/matte_real/src_verse/*.mov') + [f'{R}/matte_real/src_verse/SHA256SUMS'], 'camera-original HEVC chunks for the verse (RGB under the verse mattes)')
add('deliver_mattes', [f'{R}/matte_real/deliver/head_song176.000-208.458_4K_prores4444_rgba.mov', f'{R}/matte_real/deliver/body_v2_song176.000-208.458_4K_prores4444_rgba.mov'], 'sf4224+ head/body 4K RGBA (read every frame from sf4224)',
    'rebuildable: matte_real/encode.sh from AVT project-clips matte_real/src/SILHOUTTE_*streamcopy*.mov + matte_real/*_4K_alpha16_ffv1.mkv (alpha) - ProRes re-encode should match with the same ffmpeg build; T7 copy recommended')
add('deliver_mattes', [f'{R}/matte_real/deliver/head_song176.000-208.458_1080p_prores4444_rgba.mov', f'{R}/matte_real/deliver/body_v2_song176.000-208.458_1080p_prores4444_rgba.mov'], 'sf4224+ 1080p RGBA (body-placement proxies)', 'already on AVT: project-clips .../matte_real/ (same size)')
add('deliver_mattes', [f'{R}/matte_real/deliver/head_song176.000-208.458_4K_alpha16_ffv1.mkv', f'{R}/matte_real/deliver/body_v2_song176.000-208.458_4K_alpha16_ffv1.mkv', f'{R}/matte_real/encode.sh'], 'sf4224+ 16-bit alpha (source of the ProRes) + encode recipe', 'ffv1 already on AVT: project-clips .../matte_real/ (same size)')
add('animator', [f'{R}/animator/final_v3/v3_2/final_spec_v3_2.json'], 'body matte cleanup params')
add('animator', [f'{R}/animator/final_v3/_work/plate_S07u_rt154_1280.rgb', f'{R}/animator/final_v1/_work/plate_S08_1280.rgb'], 'S07u / S08 storm plate memmaps (uint8 154/145 x 720x1280x3)')
add('allen', [f'{V}/allen_imagine/manifest.json', f'{V}/allen_imagine/clips_pass2.sha256'] + [f'{V}/allen_imagine/clips/{n}.mp4' for n in json.load(open(f'{V}/allen_imagine/manifest.json'))['items'] and
    [it['name'] for it in json.load(open(f'{V}/allen_imagine/manifest.json'))['items'] if it['comp_status'] == 'approved_v7']], 'the 8 approved_v7 Allen memory clips + manifest')
add('v1e_params', [f'{D}/v1e_proof/right_face_landmarks.json', f'{D}/v1e_proof/right_face_landmarks.py', f'{D}/v1e_proof/face_detection_yunet_2023mar.onnx', f'{D}/v1e_proof/v1e_proof_metrics.json', f'{D}/v1e_proof/run_proof.sh', f'{D}/v1e_proof/sbs.py'],
    'v1e right-face landmarks (env V1E_LMK default) + proof params/metrics')
add('audio', f'{R}/inputs/audio/PARTNERSHIP - CEASE & DESIST MASTER  - 11.15.26.wav', 'song master (muxed by the render; encode copies v1 audio)')
add('audio_ref', f'{D}/verse_v9look_v1.mp4', 'v1 final (its audio track is copied into the encode)')
def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''): h.update(b)
    return h.hexdigest()
old = {}
if os.path.exists(f'{D}/LOCK_v1e.json'):
    for g in json.load(open(f'{D}/LOCK_v1e.json'))['files']: old[g['path']] = g
UP = json.load(open(f'{L}/avt_uploads.json')) if os.path.exists(f'{L}/avt_uploads.json') else {}
files = []
for g, p, role, note in E:
    st = os.stat(p); o = old.get(p)
    h = o['sha256'] if (o and o['size'] == st.st_size and o.get('mtime') == int(st.st_mtime)) else sha(p)
    up = UP.get(p)
    files.append(dict(group=g, path=p, size=st.st_size, sha256=h, mtime=int(st.st_mtime), role=role,
                      backup=(f"AVT {up['bucket']}/{up['path']} (sha256 verified {up['verified']})" if up else (note or 'box only')), ))
    print(g, os.path.basename(p), st.st_size, h[:12], flush=True)
CMD = ('cd /workspace/partnership/second_half/claudia_dx/v1 && S07_TAL=$PWD/renders/verse_v9look_v1/s07fix/trench_alpha_S07rt_1280_full.npy BODYPLACE=$PWD/renders/verse_v9look_v1/s07fix/probe_need.json ENC_LOSSLESS=1 '
       '/workspace/venv_comp/bin/python render_verse_v9look_v1e.py --sf0 3070 --nf 1911 --out renders/verse_v9look_v1/v1e_work/v1e_lossless.mp4 '
       '--stills 3172,3268,3276,3446,3453,3645,3653,3657,3661,3764,3868,3876,4230,4238,4245,4392,4612,4620,4682,3522 --stilldir renders/verse_v9look_v1/v1e_work/_stills')
out = dict(locked='v1e verse setup (sf3070-4980, 1911 frames)', command=CMD,
           env=dict(S07_TAL=f'{D}/s07fix/trench_alpha_S07rt_1280_full.npy', BODYPLACE=f'{D}/s07fix/probe_need.json', ENC_LOSSLESS='1 (qp0 lossless intermediate; unset = crf14)', V1E_LMK='unset -> v1e_proof/right_face_landmarks.json'),
           python='/workspace/venv_comp/bin/python', tools=dict(ffmpeg=os.popen('ffmpeg -version | head -1').read().strip(), numpy=os.popen("/workspace/venv_comp/bin/python -c 'import numpy,cv2,scipy;print(numpy.__version__,cv2.__version__,scipy.__version__)'").read().strip()),
           lm_variant_diff='render_verse_v9look_v1e_lm.py differs only in ffmpeg decoder "-threads 3" -> "-threads 1" (verse_cmd line 38 and the sf4224+ ProRes reader line 113); decoded frames are the same, so output is the same; lower RAM, slower decode',
           files=files, total_bytes=sum(f['size'] for f in files))
json.dump(out, open(f'{D}/LOCK_v1e.json', 'w'), indent=1); print('total', out['total_bytes'], len(files))
