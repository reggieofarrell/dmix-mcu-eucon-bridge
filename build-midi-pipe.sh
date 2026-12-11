#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p .build
if [ ! -x .build/midi-pipe ] || [ MidiPipe.m -nt .build/midi-pipe ] || [ mcu-pipe.h -nt .build/midi-pipe ]; then
    tmp=$(mktemp .build/midi-pipe.XXXXXX)
    trap 'rm -f "$tmp"' EXIT
    xcrun clang -fobjc-arc -Wall -Wextra -Wno-deprecated-declarations -framework Foundation -framework CoreMIDI MidiPipe.m -o "$tmp"
    chmod 755 "$tmp"
    mv "$tmp" .build/midi-pipe
fi
if [ ! -x .build/studio-view ] || [ StudioView.swift -nt .build/studio-view ]; then
    tmp=$(mktemp .build/studio-view.XXXXXX)
    trap 'rm -f "$tmp"' EXIT
    xcrun swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos13" StudioView.swift -o "$tmp"
    chmod 755 "$tmp"
    mv "$tmp" .build/studio-view
fi
if [ ! -x .build/bridge-status ] || [ BridgeStatus.swift -nt .build/bridge-status ]; then
    tmp=$(mktemp .build/bridge-status.XXXXXX)
    trap 'rm -f "$tmp"' EXIT
    xcrun swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos13" BridgeStatus.swift -o "$tmp"
    chmod 755 "$tmp"
    mv "$tmp" .build/bridge-status
fi
