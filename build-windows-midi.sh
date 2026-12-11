#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p .build
tmp=$(mktemp .build/midi-pipe-win.XXXXXX)
trap 'rm -f "$tmp"' EXIT
x86_64-w64-mingw32-gcc -std=c11 -O2 -Wall -Wextra -Werror -municode -static -s \
    MidiPipeWin.c -o "$tmp" -lwinmm -luser32
mv "$tmp" .build/midi-pipe.exe
(cd windows-views && GOOS=windows GOARCH=amd64 "${GO:-go}" build -trimpath -o ../.build/studio-view-settings.exe .)
python3 - <<'PY'
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

target = Path('.build/dMix-S3-Windows-x64.zip')
with ZipFile(target.with_suffix('.tmp'), 'w', ZIP_DEFLATED) as kit:
    kit.write('docs/windows.md', 'Windows setup.md')
    kit.write('Check S3 Ports.cmd')
    kit.write('Build Studio Reader.cmd')
    kit.write('WindowsStudioPage.cs')
    kit.write('.build/midi-pipe.exe')
    kit.write('.build/studio-view-settings.exe')
    kit.write('windows-views/NOTICE.txt','View reader notices.txt')
    for module in sorted(Path('.').glob('*.ts')):
        kit.write(module)
target.with_suffix('.tmp').replace(target)
PY
