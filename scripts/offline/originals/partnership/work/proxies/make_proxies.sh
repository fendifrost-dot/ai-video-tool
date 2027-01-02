#!/bin/zsh
# 720p copies of the real takes for AVT's Setup (performance footage matched to the song). $0. One ffmpeg at a time.
T="/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit"; O="$T/work/proxies"; P1="$T/performance shots/1st half performance.mov"; P2="$T/performance shots/2nd half performance.mov"
enc() { # name src start dur
  [ -s "$O/$1.mp4" ] && return
  ffmpeg -loglevel error -y -noautorotate -ss "$3" -t "$4" -i "$2" -vf "scale=-2:720" -c:v h264_videotoolbox -b:v 3M -pix_fmt yuv420p -c:a aac -b:a 96k -ac 1 -metadata:s:v:0 rotate=0 -movflags +faststart "$O/$1.tmp.mp4" && mv "$O/$1.tmp.mp4" "$O/$1.mp4" && echo "done $1"
}
enc room_take_A "$P1" 16 106
enc room_take_B "$P1" 130 108
enc room_take_C "$P1" 262 106
enc room_take_D_side "$P1" 368 108
enc room_take_E "$P1" 476 104
enc room_empty_plate "$P1" 581 16
enc room_take_E_handheld_closeup "$P1" 603 25
enc storm_take_S1 "$P2" 15 83
enc storm_take_S2 "$P2" 140 59
enc storm_take_S3 "$P2" 282 96
enc storm_take_S5 "$P2" 548 127
enc car_take_6462 "$T/car shots/IMG_6462.MOV" 0 103.2
enc car_take_6465 "$T/car shots/IMG_6465.MOV" 0 101.7
enc car_take_6466 "$T/car shots/IMG_6466.MOV" 0 103.6
enc car_take_6467 "$T/car shots/IMG_6467.MOV" 0 103.9
enc car_insert_6455_dash_radio "$T/car shots/IMG_6455.MOV" 0 12
echo ALL_DONE
