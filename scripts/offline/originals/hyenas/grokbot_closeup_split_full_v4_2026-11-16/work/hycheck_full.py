import json,collections
L=json.load(open('build_log_full.json')); P=json.load(open('hy_plan.json'))
out={'tile_framing':[],'on_screen':{}}
for r in P:
    if r['hyena']: out['tile_framing'].append(dict(slot=r['slot'],box=r['box'],src=r['name'],frames=len(r['frames']),detected_frames=r.get('detected_frames'),face_inside_tile=r.get('inside_n'),pillarbox_frames=r.get('pillar_n'),
                                                   zoom_vs_original=r.get('zoom_vs_orig_range'),window_w_src_px=r.get('w_range'),w_orig=r.get('w_orig')))
for x in L:
    if 'hyena' not in x: continue
    S=x['seg']; d=out['on_screen'].setdefault(S,collections.Counter())
    d['frames']+=1
    vis=[h for h in x['hyena'] if h.get('vis_frac') is not None]
    if any(h['vis_frac']>0.999 and h['inside_tile'] for h in vis): d['frames_with_a_full_hyena_face_on_screen']+=1
    if any(h['vis_frac']>=0.5 for h in vis): d['frames_with_>=half_a_hyena_face_on_screen']+=1
    if not any(h['vis_frac']>0 for h in vis): d['frames_with_no_hyena_face_on_screen']+=1
out['on_screen']={k:dict(v) for k,v in out['on_screen'].items()}
json.dump(out,open('../hyena_face_check_full_v4.json','w'),indent=1)
for t in out['tile_framing']: print(t)
for k,v in out['on_screen'].items(): print(k,v)
