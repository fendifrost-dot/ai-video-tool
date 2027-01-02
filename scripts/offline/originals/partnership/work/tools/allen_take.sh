#!/bin/zsh
# allen_take.sh NAME TRY  -> moves the newest Grok download to raw/NAME_tTRY.mp4 and builds its QA sheet
W="/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work"
S="$HOME/Desktop/Grok Ops/AVT/video-directives/partnership/allen_imagine/src"
n=$1; t=$2
f=$(ls -t $HOME/Downloads/grok-video-*.mp4 2>/dev/null | head -1)
if [ -z "$f" ]; then echo "NO DOWNLOAD FOUND"; exit 1; fi
echo "download: ${f:t}"
mv "$f" "$W/allen_imagine/raw/${n}_t${t}.mp4" || exit 1
$HOME/.avt-venv/bin/python -I "$W/tools/allen_clip_qa.py" "$S/$n.png" "$W/allen_imagine/raw/${n}_t${t}.mp4" "$W/allen_imagine/qa/${n}_t${t}.jpg" 2>&1 | grep -v "W0000\|I0000\|INFO\|WARNING"
