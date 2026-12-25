#!/usr/bin/env python3
"""sheet_v1e.jpg: the v1c sheet frames (switches, S07 hat clear) plus sf3522 (most frontal right face) and sf3172/3764/4682, from the v1e render stills."""
import cv2, json, numpy as np, sys
D = '/workspace/partnership/second_half/claudia_dx/v1/renders/verse_v9look_v1'; ST = sys.argv[1] if len(sys.argv) > 1 else f'{D}/v1e_work/_stills'
OUT = sys.argv[2] if len(sys.argv) > 2 else f'{D}/sheet_v1e.jpg'
S = json.load(open(f'{D}/slots.json'))['slots']
def slot(sf): return next(s for s in S if s['sf0'] <= sf <= s['sf1'])['id']
LAB = {3172: 'S01', 3268: 'SW1 -8', 3276: 'SW1 cut', 3446: 'SW2 cut', 3453: 'SW2 +7', 3522: 'frontal right face', 3645: 'SW3 -8', 3653: 'SW3 cut', 3657: 'SW3 +4', 3661: 'SW3 +8', 3764: '',
       3868: 'S04>S05 -8', 3876: 'S04>S05 cut', 4230: 'SW4 -8', 4238: 'SW4 cut', 4245: 'S07 hat clear', 4392: 'SW5 cut', 4612: 'SW6 -8', 4620: 'SW6 cut', 4682: ''}
F = sorted(LAB)
tiles = []
for sf in F:
    im = cv2.imread(f'{ST}/full_sf{sf}.png')
    im = cv2.resize(im, (480, 270), interpolation=cv2.INTER_AREA) if im is not None else np.zeros((270, 480, 3), np.uint8)
    cv2.rectangle(im, (0, 0), (480, 24), (0, 0, 0), -1)
    cv2.putText(im, f"v1e sf{sf} {slot(sf)} {LAB[sf]}", (6, 17), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (255, 255, 255), 1, cv2.LINE_AA); tiles.append(im)
cv2.imwrite(OUT, np.vstack([np.hstack(tiles[i:i + 4]) for i in range(0, 20, 4)]), [cv2.IMWRITE_JPEG_QUALITY, 88]); print('sheet ok', len(F))
