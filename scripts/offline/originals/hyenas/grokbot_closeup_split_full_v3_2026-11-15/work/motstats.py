import json,numpy as np,math
L=json.load(open('build_log_full.json')); out={}
for S in ['S1','S2','S3','S4','S5','S6','S7','S8']:
    R=[r for r in L if r.get('seg')==S]; m=[r['mid'] for r in R]
    Z=np.array([x['Z'] for x in m]); cx=np.array([x['cx'] for x in m]); cy=np.array([x['cy'] for x in m]); th=np.array([x['rot_deg'] for x in m]); dx=np.array([x['dx'] for x in m]); dy=np.array([x['dy'] for x in m])
    # effective on-screen centre motion: source centre shift scaled by Z plus shake
    ex=np.diff(cx)*Z[1:]-np.diff(dx); ey=np.diff(cy)*Z[1:]-np.diff(dy)
    out[S]=dict(frames=len(R),Zmin=round(Z.min(),4),Zmax=round(Z.max(),4),first_frame_Z=round(Z[0],4),max_dZ_per_frame=round(np.abs(np.diff(Z)).max(),4),
      max_dcenter_src_px_per_frame=round(np.hypot(np.diff(cx),np.diff(cy)).max(),2),max_dcenter_screen_px_per_frame=round(np.hypot(ex,ey).max(),2),
      max_drot_deg_per_frame=round(np.abs(np.diff(th)).max(),5),rot_range_deg=[round(th.min(),4),round(th.max(),4)],shake_dx_range=[round(dx.min(),2),round(dx.max(),2)],shake_dy_range=[round(dy.min(),2),round(dy.max(),2)],
      max_face_diff=max(r['mid_face_maxdiff_vs_warped_delivered'] for r in R),laser_on_him_max=max(r['laser_on_him_max'] for r in R),laser_peak=max(r['laser_max'] for r in R),
      first_frame_note='slot entry is a hard cut from the v6c cutaway (cuts unchanged); motion starts at Z=%.3f with zero velocity jump inside the slot'%Z[0])
print(json.dumps(out,indent=1)); json.dump(out,open('../motion_stats_full_v2.json','w'),indent=1)
