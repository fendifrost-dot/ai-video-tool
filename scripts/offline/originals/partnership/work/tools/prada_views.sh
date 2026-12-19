#!/bin/bash
# usage: prada_views.sh <CODE like 2HC274_2DMI_F0002> <dest dir>
code="$1"; dest="$2"; mkdir -p "$dest"
style="${code%%_*}"; rest="${code#*_}"; mat="${rest%%_*}"; col="${rest#*_}"
base="https://www.prada.com/content/dam/pradabkg_products/${style:0:1}/${style:0:3}/${style}/${mat}${col}"
for v in SLF SLR SLD SLB SLL SLS SLT SLZ MDL MDF MDB MDR MDS MDD; do
  u="$base/${code}_${v}.jpg/_jcr_content/renditions/cq5dam.web.hebebed.2400.2400.jpg"
  c=$(curl -sS -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/127 Safari/537.36" -e "https://www.prada.com/" -o "$dest/$v.jpg" -w "%{http_code}" "$u")
  if [ "$c" = "200" ] && file "$dest/$v.jpg" | grep -q JPEG; then echo "$v ok $(stat -f %z "$dest/$v.jpg")"; else rm -f "$dest/$v.jpg"; fi
done
