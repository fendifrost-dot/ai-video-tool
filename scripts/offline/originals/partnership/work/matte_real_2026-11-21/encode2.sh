#!/bin/bash
# usage: encode.sh head|body
set -e
w=$1
if [ $w = head ]; then A=src/head_a.mov; a0=29; a1=421; B=src/head_b.mov; b0=14; b1=400; fi
if [ $w = body ]; then A=src/body_a.mov; a0=29; a1=417; B=src/body_b.mov; b0=22; b1=412; fi
mkdir -p deliver
RGB="[0:v]select='between(n,$a0,$a1)',setpts=N/24/TB[p1];[1:v]select='between(n,$b0,$b1)',setpts=N/24/TB[p2];[p1][p2]concat=n=2:v=1:a=0,setpts=N/24/TB,format=gbrp16le[rgb];[2:v]format=gray16le,setpts=N/24/TB[al]"
ffmpeg -v error -y -i $A -i $B -framerate 24 -start_number 4224 -i alpha16_${w}${AS}/alpha_%05d.png -filter_complex "$RGB;[rgb][al]alphamerge,format=yuva444p12le,split=2[m4k][m];[m]scale=1920:1080:flags=lanczos[m1080]" \
  -map "[m4k]" -c:v prores_ks -profile:v 4 -vendor apl0 -r 24 -frames:v 780 deliver/${w}${OS}_song176.000-208.458_4K_prores4444_rgba.mov \
  -map "[m1080]" -c:v prores_ks -profile:v 4 -vendor apl0 -r 24 -frames:v 780 deliver/${w}${OS}_song176.000-208.458_1080p_prores4444_rgba.mov
ffmpeg -v error -y -framerate 24 -start_number 4224 -i alpha16_${w}${AS}/alpha_%05d.png -c:v ffv1 -level 3 -pix_fmt gray16le -frames:v 780 deliver/${w}${OS}_song176.000-208.458_4K_alpha16_ffv1.mkv
# 1080p review: matte over black with song audio at song 176.000
ffmpeg -v error -y -i deliver/${w}${OS}_song176.000-208.458_1080p_prores4444_rgba.mov -ss 176 -t 32.5 -i "../inputs/audio/PARTNERSHIP - CEASE & DESIST MASTER  - 11.15.26.wav" -filter_complex "color=c=0x101010:s=1920x1080:r=24[bg];[bg][0:v]overlay=shortest=1,format=yuv420p" -map 1:a -c:v libx264 -crf 18 -preset fast -c:a aac -b:a 192k -shortest deliver/${w}${OS}_song176.000-208.458_1080p_review_over_dark.mp4
echo ok $w
