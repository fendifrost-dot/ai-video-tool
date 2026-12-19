#!/bin/zsh
# allen_take_many.sh TRY NAME [NAME...]  -> assigns the Grok downloads (oldest first) to the names in order,
# files them as raw/NAME_tTRY.mp4 and builds each QA sheet.
W="/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work"
S="$HOME/Desktop/Grok Ops/AVT/video-directives/partnership/allen_imagine/src"
t=$1; shift
# only downloads made during this job (newer than the job stamp); older Grok files in Downloads are not touched
files=()
for f in ${(f)"$(ls -tr $HOME/Downloads/grok-video-*.mp4 2>/dev/null)"}; do
  [ "$f" -nt "$W/allen_imagine/.job_start" ] && files+=("$f")
done
if [ ${#files} -ne $# ]; then echo "MISMATCH: ${#files} downloads for $# names"; printf '%s\n' $files; exit 1; fi
i=1
for a in "$@"; do
  # a name may carry its own try number: NAME@TRY
  n=${a%@*}; if [[ "$a" == *@* ]]; then t=${a#*@}; fi
  f=${files[$i]}; i=$((i+1))
  echo "=== $n try $t  (${f:t})"
  mv "$f" "$W/allen_imagine/raw/${n}_t${t}.mp4" || exit 1
  $HOME/.avt-venv/bin/python -I "$W/tools/allen_clip_qa.py" "$S/$n.png" "$W/allen_imagine/raw/${n}_t${t}.mp4" "$W/allen_imagine/qa/${n}_t${t}.jpg" 2>&1 | grep -v "W0000\|I0000\|INFO\|WARNING\|^clip \|sheet:"
done
