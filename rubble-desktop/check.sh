#!/bin/zsh
# runs the built app through its own buttons, and a real video scan in a second copy; pictures go to shots/
cd "${0:h}"; rm -rf checkdata; mkdir -p checkdata/{a,b} shots/video
go() { "./Rubble Lab.app/Contents/MacOS/Rubble Lab" -screen-fullscreen 0 -screen-width 1600 -screen-height 1000 -logFile "$PWD/$1.log" --check 1 "${@:2}" >/dev/null; echo "$1 exit $?"; }
go check --shot "$PWD/shots" --data "$PWD/checkdata/a" & 
go video --shot "$PWD/shots/video" --data "$PWD/checkdata/b" --video "${VIDEO:-$PWD/../rubble-demo/scan/sample/test-blocks.mp4}" &
wait; grep -hE "CHECK|Exception" check.log video.log
