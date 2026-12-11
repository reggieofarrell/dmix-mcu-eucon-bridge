---
name: dmix-bridge-debug
description: Debug the repository’s custom dMix bridge offline. Use for Hold after zoom or reconnect, stale or duplicated gestures, wrong View membership, Gain, send labels, meter scaling, or platform-specific reader regressions.
---

Establish whether the affected process is the custom bridge (`run-bank.ts` and its worker) or the vendor’s Fader Control app. This source tree implements the former. For a vendor app routing fault use the [native handoff](../../../docs/HANDOFF.md). Keep the user’s production requirement for zoom-independent operation in view when working on the historical Studio readers.

## Start with the smallest matching test

Run commands from the repo root with Node 24 or Python 3. Each row exercises an offline path. Read the named test to see what it simulates before interpreting a pass.

| Report | First command | What to inspect |
|---|---|---|
| Stuck on Hold, stale view after reconnect | `node --test tests/reconnect.test.ts` | `run-bank.ts` reader liveness, worker restart and saved View offset. Distinguish a closed launcher from a running reader reporting an unknown page. |
| Wrong channels after editing a numbered View | `node --test tests/selection-sync.test.ts` and `python3 tests/studio-groups_test.py` | `native-view.ts` for ordered IDs and linked partners. `studio-groups.py` decodes Mac View frames. The Windows settings reader lives in `windows-views/`. Check which Studio instance owns the View. |
| Jump on release, stale move after standby, repeated Mute | `node --test tests/bank-gesture.test.ts tests/bank-mute.test.ts` | `bank-gesture.ts` tracks touches and pending confirmation. `bank-toggle.ts` handles toggles. For a suspected physical double press also inspect raw note-on/off intervals in `tests/fixtures/` and filtering in `mcu-pipe.h`. |
| Wrong send or stale OLED after switching pages | `node --test tests/send-route.test.ts tests/named-sends.test.ts` | `send-route.ts` resolves allocation and Matrix sources. `follow-bank.ts` drives labels and fader assignment. Verify the intended desk key as well as the displayed name. |
| Gain, pan, level marks or meter disagreement | Run the matching file under `tests/`: `gain-strip.test.ts`, `bank-pan.test.ts`, `aux-pan.test.ts`, `scale.test.ts` or `meter-scale.test.ts` with `node --test`. | Separate preamp Gain from channel Trim, custom pre-fader meters from native post-fader meters, and reported dB from physical cap position. The S3 scale above unity has a measured limit. |

## Reproduce at the correct boundary

A report of Hold after UI zoom belongs first at the Studio reader. The macOS reader uses ScreenCaptureKit and a measured view profile. The Windows reader uses its own recognition logic. Inspect [StudioView.swift](../../../StudioView.swift) or [WindowsStudioPage.cs](../../../WindowsStudioPage.cs) for that host. A Channel Detail overlay should retain Main behavior for the active layout. A mixer-wide send page changes the target. Preserve Hold when the target is genuinely unknown. Changing a coordinate to match one screenshot leaves zoom dependence unresolved.

For a write bug, build the failing sequence around a simulated input, the expected desk address and a plausible wrong address. Include a delayed desk confirmation, a release, or a change of page when relevant. For a reader bug, show the reader output and the downstream mapping separately. Reuse the [existing fixtures](../../../tests/fixtures/) and [hardware journal](../../../docs/hardware-capabilities.md) to distinguish software defects from historical strip 5/8 issues.

Run the relevant test again after the fix, then the [repo verification commands](../../../AGENTS.md). Identify OS-specific skips. A Windows cross-build verifies compilation. An operator-observed round trip on the Dell verifies physical behavior. Record the result at the level actually tested.
