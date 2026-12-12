#!/bin/zsh
cd /Users/workhard/avt_work/meditate_2026-11-26/terrace; T=/Volumes/T7/_avt_work/meditate_2026-11-26/terrace
~/.avt-venv/bin/python -I tpeople_build.py t6 $T/t6/T6_6157b9c6.mp4 --empty 1-12 --bare 138-145 --card full > $T/t6/tpeople.log 2>&1
~/.avt-venv/bin/python -I tpeople_build.py t4 $T/t4/T4_b1f495d8.mp4 --empty 1-26 --card bare > $T/t4/tpeople.log 2>&1
echo TPEOPLE_ALL_DONE
