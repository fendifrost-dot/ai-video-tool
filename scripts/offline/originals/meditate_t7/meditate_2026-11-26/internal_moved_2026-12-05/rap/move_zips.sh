#!/bin/zsh
# moves finished Beeble pass ZIPs from Downloads to the T7 until rap/.zips_done exists
Z=/Volumes/T7/_avt_work/meditate_2026-11-26/rap_beeble_zips; S=/Users/workhard/avt_work/meditate_2026-11-26/rap/.zips_done
setopt null_glob
until [ -f $S ]; do
  for f in ~/Downloads/take_6547_k*_output_zip*.zip; do mv "$f" $Z/ && echo "moved ${f:t}"; done
  /bin/sleep 15
done
for f in ~/Downloads/take_6547_k*_output_zip*.zip; do mv "$f" $Z/ && echo "moved ${f:t}"; done
