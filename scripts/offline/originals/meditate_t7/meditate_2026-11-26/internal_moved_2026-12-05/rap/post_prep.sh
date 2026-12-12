#!/bin/zsh
# After a shot's chain step: strip + dense crop + face sheet copy for the look, and the AVT preview copy. usage: post_prep.sh <TAG> <first song frame> <last song frame> <plate> "<label>"
cd /Users/workhard/avt_work/meditate_2026-11-26/rap; export PATH=/opt/homebrew/bin:$PATH; PY=~/.avt-venv/bin/python
TAG=$1; S=/private/tmp/claude-501/s/968765134068/scratchpad/post_$TAG; mkdir -p $S; P=$PWD/previews; s=$(echo $TAG | tr 'A-Z' 'a-z')
n=$(ls $TAG/graded_d1 | wc -l | tr -d ' '); st=$(( (n + 6) / 7 ))
ffmpeg -v error -y -i $TAG/${TAG}_graded_d1_song_720.mp4 -vf "select='not(mod(n,$st))',scale=360:-1,tile=7x1" -frames:v 1 $S/strip.jpg < /dev/null
ffmpeg -v error -y -i $TAG/${TAG}_graded_d1_song_720.mp4 -vf "crop=560:640:80:480,select='not(mod(n,4))',scale=280:-1,tile=9x3" -frames:v 1 -q:v 3 $S/dense.jpg < /dev/null
cp $TAG/face_sheet_head2x_d1.jpg $TAG/${TAG}_face_sheet_head2x_d1.jpg; cp $TAG/face_sheet_head2x_d1.jpg $S/face.jpg
$PY -I - $TAG <<'PY'
import cv2, numpy as np, glob, sys, json
tag=sys.argv[1]; fs=sorted(glob.glob(f"{tag}/graded_d1/f_*.png")); prev=None; d=[]
for f in fs:
    g=cv2.cvtColor(cv2.imread(f),cv2.COLOR_BGR2GRAY).astype(np.float32)
    if prev is not None: d.append(np.abs(g-prev).mean())
    prev=g
d=np.array(d); r=json.load(open(f"{tag}/graded_d1_report.json"))
print(tag, len(fs), "frames; frame-to-frame step mean %.2f median %.2f max %.2f at %d"%(d.mean(),np.median(d),d.max(),d.argmax()+2), "| face", r["samples"][0]["face_rgb"], "sky", r["samples"][0]["sky_rgb"], "face_luma %.4f"%r["face_luma"])
PY
cd /Users/workhard/Projects/ai-video-tool; $PY -I scripts/render/preview/make_preview.py /Users/workhard/avt_work/meditate_2026-11-26/rap/$TAG/${TAG}_graded_d1_song_720.mp4 --section rap_$s --version 1 --song-frames $2-$3 --label "$5" --built-from take=IMG_6547 --built-from plate=$4 --built-from grade=perfmatch_d1 --built-from size=preview --user 3ca10935-8c3d-4479-9a0c-8bfe8050840c --project 295ebf3f-3d92-449c-be13-e2b0f8b3fbc3 --out-dir $P > $P/rap_${s}_v1.json 2>&1
$PY -I -c "
import json; t=open('$P/rap_${s}_v1.json').read(); j=json.loads(t[t.index('{'):]); m=j['row']['metadata_json']; m['sha256']=j['sha256']; m['file_size_bytes']=j['bytes']
print(json.dumps([{'user_id':'3ca10935-8c3d-4479-9a0c-8bfe8050840c','project_id':'295ebf3f-3d92-449c-be13-e2b0f8b3fbc3','asset_type':'other','source_tool':'manual','shot_id':None,'approval_status':'pending','file_url':j['row']['file_url'],'version_number':1,'notes':j['row']['notes'],'metadata_json':m}])); print(j['frames'], j['sha256'])"
grep -E "LIPS $TAG" /private/tmp/claude-501/-Users-workhard-Projects-ai-video-tool/af0450f0-d928-4e89-8800-cce2692ac453/tasks/brl2g5vrv.output | cut -c1-240
