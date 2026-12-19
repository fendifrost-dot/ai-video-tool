#!/bin/zsh
# fetch.sh <dest.jpg under plates/terrace> [layout png to lay over it]: move the newest Gemini download to the T7 and make a look-at sheet in the scratchpad
export PATH=/opt/homebrew/bin:$PATH; W=/Volumes/T7/_avt_work/meditate_2026-11-26; S=/private/tmp/claude-501/-Users-workhard-Projects-ai-video-tool/f5bf345d-aa94-4ba4-be4a-4357577e5a82/scratchpad
F=$(ls -t ~/Downloads/Gemini_Generated_Image* 2>/dev/null | head -1); [ -z "$F" ] && { echo "no download"; exit 1; }; mv "$F" $W/plates/terrace/$1; find $W/plates/terrace -name '._*' -delete
~/.avt-venv/bin/python -I -c "
import cv2, numpy as np, sys
a=cv2.imread('$W/plates/terrace/$1'); print('$1', a.shape); s=cv2.resize(a,(1080,int(a.shape[0]*1080/a.shape[1])))[:1920]; t=[cv2.resize(s,(405,720))]
if '$2':
    l=cv2.imread('$2'); l=cv2.resize(l,(1080,1920)); e=cv2.Canny(cv2.cvtColor(l,cv2.COLOR_BGR2GRAY),40,120); ov=s.copy(); ov[cv2.dilate(e,np.ones((2,2),np.uint8))[:s.shape[0]]>0]=(0,255,0); t.append(cv2.resize(ov,(405,720)))
cv2.imwrite('$S/fetched.jpg', np.hstack(t))"
