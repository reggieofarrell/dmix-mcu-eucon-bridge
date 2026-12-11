#!/bin/sh
set -eu
cd "$(dirname "$0")"
app="${1:-$HOME/Applications/dMix Surface Diagnostic.app}"
if [ -e "$app" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Contents/Info.plist")" != local.dmix.SurfaceDiagnostic ]; then
  echo "Choose a destination for the diagnostic bundle." >&2
  exit 1
fi
mkdir -p "$app/Contents/MacOS"
xcrun clang -Wall -Wextra -Wno-deprecated-declarations -fobjc-arc -framework Cocoa -framework CoreMIDI Diagnostic.m -o "$app/Contents/MacOS/dMix Surface Diagnostic"
cp Info.plist "$app/Contents/Info.plist"
codesign --force --sign - "$app"
