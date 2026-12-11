#!/bin/sh
set -eu
cd "$(dirname "$0")"
./build-midi-pipe.sh
export DMIX_BRIDGE_MENU=1
exec node run-bank.ts "$@"
