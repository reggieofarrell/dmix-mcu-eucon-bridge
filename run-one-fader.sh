#!/bin/sh
set -eu
cd "$(dirname "$0")"
./build-midi-pipe.sh
exec node one-fader.ts "$@"
