#!/bin/zsh
# usage: [SETUP=1] [SITE=..] [VIEWS=..] ./shot.sh   -> pictures in shots/
cd "${0:h}"; export SHOT="$PWD/shots"
/Applications/Unity/Hub/Editor/6000.6.11f1/Unity.app/Contents/MacOS/Unity -batchmode -projectPath "$PWD/RubbleLab" -executeMethod Setup.Shot -logFile "$PWD/shot.log"; echo "exit $?"
grep -nE "error CS|Exception|SITE |SUN|DRAWN|SHOTS|SETUP|SCAN|Shader error|missing" shot.log | sort -u -k2 | head -30
