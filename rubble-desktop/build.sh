#!/bin/zsh
# builds "Rubble Lab.app"
cd "${0:h}"; /Applications/Unity/Hub/Editor/6000.6.11f1/Unity.app/Contents/MacOS/Unity -batchmode -projectPath "$PWD/RubbleLab" -executeMethod Setup.Build -logFile "$PWD/build.log"; echo "exit $?"; grep -nE "error CS|BUILD |Shader error|^Error" build.log | sort -u -k2 | head
