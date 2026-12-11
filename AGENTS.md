# Working on the dMix MCU–EUCON Bridge

Read [the handoff](docs/HANDOFF.md) before choosing a hardware or architecture task. This standalone checkout is the working source for future changes. Some field guides describe an earlier checkout, an installed kit on a removable drive, or tools already registered on one workstation.

## Repo-local skills

Choose the guide that matches the failing part of the signal path. Each guide is also readable directly from a fresh clone.

| When the task is about | Skill |
|---|---|
| Claiming an S3 or Artist Mix, a silent EuControl port, or verifying a Main fader in both directions | [dmix-surface-check](.agents/skills/dmix-surface-check/SKILL.md) |
| Studio and Fader Control selecting different destinations, or a send motor updating only on recall | [dmix-send-follow](.agents/skills/dmix-send-follow/SKILL.md) |
| A regression in the custom bridge, its Studio reader, or its simulated hardware tests | [dmix-bridge-debug](.agents/skills/dmix-bridge-debug/SKILL.md) |

### Updating skills as we learn

Any repo-local skill can evolve as hardware tests, software updates, or operator feedback change what we know. When a finding changes a procedure, tell the operator which skill you would update, what you would change, and why. Get the operator’s permission before editing the skill or its bundled helpers. An explicit request to make that change already grants permission for it.

Once approved, update the affected steps, link the supporting journal entry or test where available, and verify the revised instructions. Keep model-, platform-, and version-specific findings scoped to the setup that was tested.

## Starting without hardware

From the repository root, with Node 24 and Python 3 installed:

```sh
node --test tests/*.test.ts
python3 tests/studio-groups_test.py
(cd windows-views && go test ./...)
```

The Go module declares its minimum Go version in `windows-views/go.mod`. The macOS tests use temporary MIDI substitutes for worker tests. Running the test suite does not require launching a live bridge. On macOS with the Xcode command line tools, build the helpers and diagnostic into the ignored build directory:

```sh
./build-midi-pipe.sh
./build.sh "$PWD/.build/dMix Surface Diagnostic.app"
```

The Windows x64 kit is built by `./build-windows-midi.sh` with Go, Python and MinGW-w64. Build the Studio reader on Windows using the included batch file. A cross-build establishes compilation only. Windows-specific Go tests can be run in the module directory on Windows. The manual bank command and Studio/View flags are documented in [Windows setup](docs/windows.md). The TM30 launcher names refer to installed, site-specific wrappers. A fresh clone needs its own desk, allocation identity and port names. The lab used a split allocation and firmware 2.0.4.

## Keeping project memory useful

- Add dated results to the matching journal, and update the handoff when the last working setup, a major limitation or the next experiment changes. Identify the surface, host, app version, mode, target, direction and evidence.
- Record what the operator saw separately from desk readback, MIDI output, software simulation and offline code inspection. Capture the desk value before and after a live write. A successful MIDI send alone does not prove motor travel.
- Prefer the vendor’s existing MCU implementation. Keep both macOS and Windows 11 in scope. The operator wants dependable console control at show speed, independent of UI zoom and screen coordinates. Avoid running two programs that can write from the same surface at once.
- For another workstation, rediscover the actual MIDI endpoints and current console state. Keep local sessions, credentials, EuControl backups, device-specific allocation IDs, vendor installers and personal screenshots outside Git. Commit small project-owned diagnostics or narrowly scoped evidence when they explain a result.
- The last operator request paused live work. Moving the code into this repository was a documentation and version-control task. Resume physical tests when the operator is ready.
