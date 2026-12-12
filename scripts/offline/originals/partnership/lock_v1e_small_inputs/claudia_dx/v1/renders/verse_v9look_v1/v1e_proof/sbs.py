import cv2, numpy as np, json
D = '/workspace/partnership/second_half/claudia_dx/v1/renders/verse_v9look_v1'; E = f'{D}/v1e_proof'
src_d = {3300: f'{D}/v1d_proof/full_sf3300.png', 4245: f'{D}/v1d_proof/full_sf4245.png', 3522: f'{E}/_v1d/full_sf3522.png'}
LM = json.load(open(f'{E}/right_face_landmarks.json')); met = {}
for sf in (3300, 4245, 3522):
    a = cv2.imread(src_d[sf]); b = cv2.imread(f'{E}/_v1e/full_sf{sf}.png')
    for im, lab in ((a, f'v1d sf{sf}'), (b, f'v1e sf{sf}')): cv2.rectangle(im, (0, 0), (330, 48), (0, 0, 0), -1); cv2.putText(im, lab, (12, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (255, 255, 255), 2, cv2.LINE_AA)
    sbs = cv2.resize(np.hstack([a, b]), (2560, 720), interpolation=cv2.INTER_AREA)
    za, zb = a[0:720, 1200:1920], b[0:720, 1200:1920]                 # right-figure zoom (head + shoulders), 1:1 pixels
    zoom = cv2.resize(np.hstack([za, zb]), (2560, 1280), interpolation=cv2.INTER_LINEAR)
    cv2.imwrite(f'{E}/v1d_vs_v1e_sf{sf}.jpg', np.vstack([sbs, zoom]), [cv2.IMWRITE_JPEG_QUALITY, 88])
    cv2.imwrite(f'{E}/still_v1e_sf{sf}.jpg', cv2.imread(f'{E}/_v1e/full_sf{sf}.png'), [cv2.IMWRITE_JPEG_QUALITY, 95])
    pf = {x['sf']: x for x in json.load(open(f'{E}/_v1e/v1e_sf{sf}_checks.json'))['per_frame']}[sf]
    met[sf] = dict(v1e=pf['v1e'], left_head=dict(alpha_mean_after=pf['v1d']['head_alpha_mean_after'], face_op_after=pf['v1d']['head_face_op_after']),
                   gates=dict(hatface_clear_px=pf['hatface_clear_px_min'], his_in_hatface_zone_max=pf['his_in_hatface_zone_max'], hatshoulder_clear_body_px=pf['hatshoulder_clear_px_min'],
                              line_in_gap=pf['line_in_gap_max'], his_face_alpha_in_gap=pf['his_face_alpha_in_gap_max'], fig_alpha_max=pf['fig_alpha_max'],
                              allen_on_eyes_nose=pf['allen_on_eyes_nose_max'], allen_on_trench=pf['allen_on_trench_max'], red_px_on_face=pf['red_px_on_his_face']),
                   landmarks_used=LM.get(str(sf)))
json.dump(met, open(f'{E}/v1e_proof_metrics.json', 'w'), indent=1); print(json.dumps(met, indent=0))
