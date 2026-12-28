#!/bin/zsh
cd "${0:h}"; "./Rubble Lab.app/Contents/MacOS/Rubble Lab" -screen-fullscreen 0 -screen-width 1600 -screen-height 1000 -logFile "$PWD/perf.log" --perf 1 --data "$PWD/checkdata" >/dev/null; grep -E "PERF|Exception" perf.log
