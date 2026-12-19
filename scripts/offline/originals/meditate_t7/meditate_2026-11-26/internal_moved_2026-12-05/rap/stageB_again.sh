#!/bin/zsh
# runs chain_stageB.sh again once the first run has ended, for the shots whose ZIP parts had not landed yet
cd /Users/workhard/avt_work/meditate_2026-11-26/rap
while pgrep -f "zsh ./chain_stageB.sh" > /dev/null; do /bin/sleep 30; done
echo SECOND_PASS; ./chain_stageB.sh
