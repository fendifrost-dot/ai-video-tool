#!/bin/bash
# usage: prada_rtw_views.sh <CODE like SGN955_1WQ9_F0002_S_OOO> <dest dir>
code="$1"; dest="$2"; mkdir -p "$dest"
style="${code%%_*}"; rest="${code#*_}"; mat="${rest%%_*}"; r2="${rest#*_}"; col="${r2%%_*}"
base="https://www.prada.com/content/dam/pradanux_products/${style:0:1}/${style:0:3}/${style}/${mat}${col}"
for v in SLF SLR SLD SLB SLL SLS MDF MDB MDL MDR MDS MDD MDH MDZ; do
  u="$base/${code}_${v}.png"
  c=$(curl -sS -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/127 Safari/537.36" -e "https://www.prada.com/" -o "$dest/$v.png" -w "%{http_code}" "$u")
  if [ "$c" = "200" ] && file "$dest/$v.png" | grep -q -E "PNG|JPEG"; then echo "$v ok $(stat -f %z "$dest/$v.png") $(sips -g pixelWidth -g pixelHeight "$dest/$v.png" | tail -2 | awk '{print $2}' | tr '\n' x)"; else rm -f "$dest/$v.png"; fi
done
