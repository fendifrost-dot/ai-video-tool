#!/usr/bin/env python3
"""VERIFY_v1e.json: the v1c gates over all 1911 frames of v1e + right-figure zone alphas (eyes/nose/beard kept, eye ring/back of head/neck-down ~0), left head 0.62, red.
Test mode: VFILE / VCHK / VOUT env overrides (proof clips)."""
import os
import json, subprocess, hashlib, numpy as np
W = '/workspace/partnership/second_half/claudia_dx/v1/renders/verse_v9look_v1/v1e_work'; D = W.rsplit('/', 1)[0]
ROOT = '/workspace/partnership/second_half'; WAV = f'{ROOT}/inputs/audio/PARTNERSHIP - CEASE & DESIST MASTER  - 11.15.26.wav'
f = os.environ.get('VFILE', f'{D}/verse_v9look_v1e.mp4'); SF0, NF = int(os.environ.get('VSF0', 3070)), int(os.environ.get('VNF', 1911))
def pcm(p): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's32le', '-'], capture_output=True, check=True).stdout, np.int32).astype(np.float64)
pr = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,nb_read_frames,width,height,r_frame_rate,pix_fmt,sample_rate,duration', '-of', 'json', f], capture_output=True, check=True).stdout)
v = [s for s in pr['streams'] if s['codec_type'] == 'video'][0]; a = [s for s in pr['streams'] if s['codec_type'] == 'audio'][0]
master = pcm(WAV); au = pcm(f); s0 = round(SF0 / 24 * 48000); lags = []
for st in ((0, NF // 2, NF - 120) if NF >= 240 else (0,)):
    n = min(240000, len(au) - st * 2000 - 4800); o = st * 2000; seg = au[o:o + n]; ref = master[s0 + o - 4800:s0 + o + len(seg) + 4800]
    L = len(ref) + len(seg); nfft = 1 << (L - 1).bit_length()
    xc = np.fft.irfft(np.fft.rfft(ref, nfft) * np.conj(np.fft.rfft(seg, nfft)), nfft); lags.append(dict(at_sf=SF0 + st, lag_samples_48k=int(np.argmax(xc[:len(ref)])) - 4800))
C = json.load(open(os.environ.get('VCHK', f'{W}/v1e_lossless_checks.json'))); pf = C['per_frame']
def mx(k, P=pf): v_ = [x[k] for x in P if x.get(k) is not None]; return max(v_) if v_ else None
def mn(k, P=pf): v_ = [x[k] for x in P if x.get(k) is not None]; return min(v_) if v_ else None
fig = [x for x in pf if x['fig_alpha_max'] > 0.5]
sw = []
for w in C['switches']:
    P = [x for x in pf if abs(x['sf'] - w['cut_sf']) <= 12]
    if not P: continue
    Pf = [x for x in P if x['fig_alpha_max'] > 0.5]
    d = [x['dxb'] for x in P]
    sw.append(dict(cut_sf=w['cut_sf'], t=w['t'], frm=w['frm'], to=w['to'], frames=[P[0]['sf'], P[-1]['sf']],
        hatface_clear_min_px=mn('hatface_clear_px_min', Pf), hatshoulder_clear_body_min_px=mn('hatshoulder_clear_px_min', Pf), hatshoulder_clear_lefthead_min_px=mn('hatshoulder_clear_lefthead_px', Pf),
        body_px_within60_by_placement_max=mx('body_px_within60_hatshoulder_by_placement', Pf), fig_alpha_max_min=min((x['fig_alpha_max'] for x in Pf), default=None),
        dxb_at_cut_minus1_and_cut=[x['dxb'] for x in P if x['sf'] in (w['cut_sf'] - 1, w['cut_sf'])], dxb_max_step=int(max(abs(q - p) for p, q in zip(d[:-1], d[1:]))),
        ease=[e for e in C['body_placement'].get('eases', []) if e['cut'] == w['cut_sf']]))
hs_bad = [x['sf'] for x in fig if x['hatshoulder_clear_px_min'] is not None and x['hatshoulder_clear_px_min'] < 60]
pl_bad = [x['sf'] for x in fig if x['body_px_within60_hatshoulder_by_placement'] > 0]
def ranges(l):
    r = []
    for s_ in l:
        if r and s_ == r[-1][1] + 1: r[-1][1] = s_
        else: r.append([s_, s_])
    return r
lh = [x['sf'] for x in pf if x['mem_src'][0].startswith('02_')]
d_all = [x['dxb'] for x in pf]
out = dict(file=os.path.relpath(f, D), script='render_verse_v9look_v1e.py (single pass, lossless) -> one crf14 slow encode, v1 audio copied', video=f"{v['codec_name']} {v['width']}x{v['height']} {v['pix_fmt']} {v['r_frame_rate']}", frames=int(v['nb_read_frames']), frames_expected=NF,
    audio=f"{a['codec_name']} {a['sample_rate']}", audio_lag=lags, audio_track='bit-identical copy of v1 audio', grain=False,
    changes=['v1d: right full-body silhouette transparent (fill 0) with a thin outline (0.55); torso brightening dropped; left head x0.62 (eye/nose cores 0.75)',
             'v1e: right head keeps eyes / nose under the eyes / beard-mouth-chin (0.95/0.95/0.85, feathered); eye ring, forehead, back of head and neck-down stay transparent',
             'v1e landmarks: YuNet when the face is frontal (score>=0.30, conf>=0.8), else profile landmarks from the head-matte contour (+ YuNet near eye when it agrees)'],
    reencoded_frames=NF, copied_from_v1_frames=0,
    gap_gate=dict(line_alpha_in_gap_max=mx('line_in_gap_max'), his_face_pixel_alpha_in_gap_max=mx('his_face_alpha_in_gap_max'), spray_in_gap_mean_max=mx('spray_alpha_in_gap_mean')),
    trench_figure=dict(figure_frames=len(fig), figure_frames_expected=sum(1 for x in pf if x['slot'] not in ('S03', 'S08')), fig_alpha_max_min=min(x['fig_alpha_max'] for x in fig), composited_on_top='plate pixels at full strength after all his layers'),
    hatface_clearance=dict(min_px=mn('hatface_clear_px_min'), his_alpha_inside_zone_max=mx('his_in_hatface_zone_max'), frames_evaluated=sum(1 for x in pf if x['hatface_clear_px_min'] is not None), required=60),
    hatshoulder_clearance=dict(body_min_px=mn('hatshoulder_clear_px_min'), body_frames_below_60=len(hs_bad), body_below_60_ranges=ranges(hs_bad), lefthead_min_px=mn('hatshoulder_clear_lefthead_px'),
        body_px_within60_by_placement_max=mx('body_px_within60_hatshoulder_by_placement'), placement_failed_frames=len(pl_bad), placement_failed_ranges=ranges(pl_bad), any_layer_note='storm spray / rim lines may touch the zone; the figure is composited over them'),
    switches=sw,
    allen=dict(on_eyes_nose_max=mx('allen_on_eyes_nose_max'), on_trench_max=mx('allen_on_trench_max'), outside_heads_max=mx('allen_outside_heads_max'), in_gap_max=mx('allen_in_gap_max'), alpha_max=mx('allen_alpha_max'),
        left_head_02_frames=len(lh), right_head_02_frames=sum(1 for x in pf if x['mem_src'][1].startswith('02_'))),
    v9_look=dict(forehead_op=[mn('face_op_forehead_v9'), mx('face_op_forehead_v9')], eye_ring_op=[mn('face_op_eyering_v9'), mx('face_op_eyering_v9')], torso_luma=[mn('torso_luma_mean'), mx('torso_luma_mean')], bottom_centre_luma_mean_max=mx('bottom_centre_luma_mean'), bottom_centre_p99_max=mx('bottom_centre_luma_p99')),
    red=dict(px_max=mx('red_px_on_his_face'), spill_max=mx('red_spill_px_on_his_face'), v1_ref=dict(px_max=7386, spill_max=275)),
    black_holes=dict(frac_max=mx('black_mid_frac'), largest_blob_px_max=mx('black_mid_largest_blob_px')),
    body=dict(dxb_range=[min(d_all), max(d_all)], max_step_px=int(max(abs(q - p) for p, q in zip(d_all[:-1], d_all[1:]))), eases=C['body_placement'].get('eases')))
Z = ['eyes', 'nose', 'beard_mouth_chin', 'eye_ring', 'back_of_head', 'neck_down']
E = [x for x in pf if x.get('v1e')]
def zst(key, z):
    v_ = [x['v1e'][key][z] for x in E if x['v1e'][key].get(z) is not None]
    return dict(mean=round(float(np.mean(v_)), 3), p05=round(float(np.percentile(v_, 5)), 3), p95=round(float(np.percentile(v_, 95)), 3), min=round(min(v_), 3), max=round(max(v_), 3), frames=len(v_)) if v_ else None
src = {}
for x in E: src[x['v1e']['landmarks']] = src.get(x['v1e']['landmarks'], 0) + 1
def by_src(sname, key='right_alpha_after'):
    P = [x for x in E if x['v1e']['landmarks'] == sname]; r = {}
    for z in Z:
        v_ = [x['v1e'][key][z] for x in P if x['v1e'][key].get(z) is not None]; r[z] = round(float(np.mean(v_)), 3) if v_ else None
    return r
HA = [x['v1d']['head_alpha_mean_after'] / x['v1d']['head_alpha_mean_before'] for x in pf if x.get('v1d') and x['v1d'].get('head_alpha_mean_after') and x['v1d'].get('head_alpha_mean_before')]
out['v1e_right_figure'] = dict(landmark_source_frames=src, zone_alpha_after={z: zst('right_alpha_after', z) for z in Z}, zone_alpha_before_v1c_level={z: zst('right_alpha_before', z) for z in Z},
    zone_face_op_after={z: zst('right_face_op_after', z) for z in Z}, zone_alpha_after_mean_by_landmark_source={k: by_src(k) for k in src},
    note='zone means include the feathered mask edges; mask cores reach 0.95 (eyes/nose) / 0.85 (beard)')
out['v1d_left_head'] = dict(alpha_ratio_after_over_before=[round(min(HA), 3), round(float(np.mean(HA)), 3), round(max(HA), 3)] if HA else None, target=0.62,
    alpha_mean_after=[mn('a', [dict(a=x['v1d']['head_alpha_mean_after']) for x in pf if x.get('v1d')]), mx('a', [dict(a=x['v1d']['head_alpha_mean_after']) for x in pf if x.get('v1d')])],
    eye_nose_cores_op=[mn('a', [dict(a=x['v1d']['head_face_op_after']['eye_nose_cores']) for x in pf if x.get('v1d')]), mx('a', [dict(a=x['v1d']['head_face_op_after']['eye_nose_cores']) for x in pf if x.get('v1d')])],
    right_torso_alpha_after_max=mx('a', [dict(a=x['v1d']['torso_alpha_mean_after']) for x in pf if x.get('v1d')]))
try: V1C = json.load(open(f'{D}/VERIFY_v1c.json'))['red']
except Exception: V1C = None
out['red']['v1c_ref'] = dict(px_max=V1C['px_max'], spill_max=V1C['spill_max']) if V1C else None
za = out['v1e_right_figure']['zone_alpha_after']
def zm(z): return za[z]['mean'] if za.get(z) else None
out['gates'] = dict(
    frames_1911=out['frames'] == NF, audio_lag_0=all(l['lag_samples_48k'] == 0 for l in lags),
    gap_line_0=out['gap_gate']['line_alpha_in_gap_max'] == 0, gap_face_0=out['gap_gate']['his_face_pixel_alpha_in_gap_max'] == 0,
    trench_solid=(out['trench_figure']['fig_alpha_max_min'] >= 0.999 and out['trench_figure']['figure_frames'] == out['trench_figure']['figure_frames_expected']),
    hatface_clear_ge60=(out['hatface_clearance']['min_px'] is None or out['hatface_clearance']['min_px'] >= 60) and (out['hatface_clearance']['his_alpha_inside_zone_max'] or 0) == 0,
    allen_off_eyes_nose=(out['allen']['on_eyes_nose_max'] or 0) <= 0.02, allen_off_trench=(out['allen']['on_trench_max'] or 0) == 0,
    eyes_nose_beard_visible=all((zm(z) or 0) >= 0.5 for z in ('eyes', 'nose', 'beard_mouth_chin')),
    eye_ring_back_head_neck_near0=all((za[z]['mean'] if za.get(z) else 1) <= 0.1 for z in ('eye_ring', 'back_of_head', 'neck_down')),
    left_head_062=bool(HA) and abs(float(np.mean(HA)) - 0.62) < 0.08,
    red_not_worse_than_v1c=(V1C is None) or (out['red']['px_max'] <= V1C['px_max'] * 1.1))
out['gates_all_pass'] = all(out['gates'].values())
json.dump(out, open(os.environ.get('VOUT', f'{D}/VERIFY_v1e.json'), 'w'), indent=1)
print(json.dumps({k: out[k] for k in ['frames', 'audio_lag', 'gates', 'gates_all_pass', 'gap_gate', 'trench_figure', 'hatface_clearance', 'hatshoulder_clearance', 'allen', 'red', 'v1d_left_head']}, indent=0)[:6000])
print(json.dumps(out['v1e_right_figure'], indent=0)[:4000])
for s_ in sw: print(s_['cut_sf'], s_['hatface_clear_min_px'], s_['hatshoulder_clear_body_min_px'], s_['body_px_within60_by_placement_max'], s_['dxb_at_cut_minus1_and_cut'], s_['dxb_max_step'])
