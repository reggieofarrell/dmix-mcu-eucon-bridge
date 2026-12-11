# Project handoff · December 11, 2026

The native Mac proof of concept succeeded. A physical S3 fader changed the intended dMix Main input, and lowering that input in Live dMix Studio moved the same S3 motor back. This worked on a strip from each eight-channel port. The outstanding show-critical issue is that Studio and the surface can be on different send destinations. **Use Studio for Matrix input levels on Fader Control 2.0.1. A surface gesture on that page can change a Main input.**

## Current checkpoint · December 11

Development is paused at the hardware bench. Resume when the operator is ready for the Artist Mix Main-fader test below. The standalone repository is named `dmix-mcu-eucon-bridge`. The initial repository version is 0.1.0, recorded in `package.json`. The approved remote is the public [reggieofarrell/dmix-mcu-eucon-bridge repository](https://github.com/reggieofarrell/dmix-mcu-eucon-bridge). The shared branch is `main`. Use the [machine-switch workflow](../AGENTS.md#switching-machines) to transfer each checkpoint. The four original setup messages were rewritten locally to follow Conventional Commits before publication. Use the current history for handoff SHAs. On a fresh clone run `npm ci --include=dev` to activate the commit-msg hook.

## Where the operator paused

The S3 was claimed by the Mac Studio. Fader Control 2.0.1 was connected to the dMix 128 on firmware 2.0.4. In EuControl, `fader-control` had Mackie group 1–4. Fader Control used Euphonix ports 1 and 2 for the primary and XT banks, with 16 strips and XT display ID 0x15 on port 2. Studio was in **Live dMix**, Mixer A, Sync Domain **A**. Fader Control **Follow Me** was on. Both applications were last verified on **Main, CH 17–32**. These are last observations, not a saved show or a live status check.

The operator owns an **Avid Artist Mix** and favors its size and weight for compact FOH. It has yet to be tested in this project. The S3 remains the reference surface. The Dell is a Windows 11 target and was released from S3 ownership for the Mac tests. Pro Tools is outside the signal path. Release the surface from its current workstation when moving it to another host.

## Native Fader Control results

| Function | Evidence from the Mac S3 rig | Practical consequence |
|---|---|---|
| Main levels and displays | Physical strip 2 / CH 50 and strip 15 / CH 63 passed surface-to-desk writes and motor return from Live dMix. Both banks displayed labels. The CH 63 motor did not refresh after a drag inside Fader Control itself. | Use the **Live dMix** tab in Studio for the reverse test. State which app originated a move. |
| Mute and Solo | Operator confirmed both directions. An independent desk capture also recorded the Mute transitions. | Both worked across the two tested strips. |
| Pan | Physical encoder turns reached the desk. Recentring pan in Studio updated Fader Control, but its MIDI output did not refresh the surface indication until later interaction. | A valid display inside Fader Control does not guarantee an updated encoder ring or OLED. |
| Selection and navigation | Bank and Nudge worked. Studio selections of CH 33 then CH 31 switched the native bank to 33–48 then 17–32 with Sync Domain A. Selecting strip 16 highlighted CH 32 in Studio with Follow Me on. Operator observed S3 banking also bank Studio. | Use shared channel sync. Passing the channel-selection test does not establish send-page sync. |
| Metering | Operator saw strip 15 follow CH 31 as its Main fader went up and down. Native MCU meters use post-fader input data and send at roughly 80 ms intervals. | A channel at the floor can have signal on Studio’s pre-fader meter and no S3 meter activity. |
| Aux and FX writes | Selecting Aux 1 or FX 1 explicitly in Fader Control let S3 strip 2 write CH 50’s intended send. Aux 1 and 2 were linked. A Studio send edit reached the desk and Fader Control, but the motor position was emitted only on bank or destination recall in the measured cases. | A fresh write target and fresh motor feedback are separate requirements. |
| Following the send destination | With Sync Domain A and Follow Me both on, choosing Aux 1 or Aux 3 in Studio left Fader Control on Main LR. Fader Control on Aux 3 could coexist with Studio on Aux 1 or FX 1 (Reverb). | Check the assigned destination in Fader Control before touching a send. |
| Matrix inputs | In an offline run of the installed MIDI handler, Matrix 1, strip 2 emitted `i.1.mix` (Main CH 2). The correct target is `xi.1.mtx.0.value`. A Studio move changed that correct parameter and Fader Control’s readout, with a motor position only on Matrix recall. The earlier physical gesture’s effect on Main CH 2 was not captured. | Keep live hardware faders off the native Matrix input page. Matrix master behavior needs a separate check. |

The [chronological journal](native-mcu.md) gives versions, steps and which observations supersede early provisional results. The [native captures](evidence/native-mcu/) include the CH 63 main/gesture pair, XT pan output, CH 50 Aux/FX and primary output, Matrix source vs. motor timing, and domain A selections. Test timestamps are comparable within each controlled run. Some logs start with an initial state or include a later recall.

## How the project got here

- **December 8–9 · custom bridge on Mac.** EuControl’s MCU/XT translation plus the dMix browser transport and VSKP readback proved the two-way fader path. The custom bridge then covered sixteen strips, Mute/Solo, pan, bank/nudge, selected channel, meters, reconnect, named sends, Gain/Trim, and native Studio Views. Pink noise on 31/32 stayed audible through a bridge restart. Low-latency measurements and the limits of the S3’s above-unity scale are in [desk tests](dmix.md).
- **December 9–10 · physical behavior and presentation.** Strips 5 and 8 were intermittent. After a power cycle both ultimately passed two-way fader tests. Strip 8 had measured duplicate button events. The custom bridge applies a 25 ms per-button release filter to Mute/Solo on all strips. No hardware fault diagnosis or service was confirmed. Reliable direct control of the small color LEDs above the OLEDs remains unverified. The working sends indicator alternates source and destination every 500 ms, with a temporary dB readout on a move. Gain uses the primary label row because a consistently visible lower row was not established. Earlier strip-8 read-only restrictions were lifted. [Hardware journal](hardware-capabilities.md)
- **December 10 · custom bridge on Windows.** Physical Main and Aux 4 round trips passed, along with two-way control of an input in View 1. Editing View membership could take a second or longer to appear. Studio Views belong to each Studio instance. Hard-coded layouts are unsuitable. Channel Detail should retain Main control. Zoom could trigger Hold in the visual page reader. Automatic EuControl reclaim after sleep/power loss was unresolved. The operator deferred Studio’s own loss of View assignments after restart. [Windows notes](windows.md) · [Earlier backlog](roadmap.md)
- **December 10 · native-first pivot.** The operator wants the existing Violet Audio MCU implementation wherever possible. Chrome on the Dell exchanged MIDI including SysEx with EuControl, LCD labels and a motor test. The desk HTTP mixer lacked Web MIDI on the tested origin/build. The vendor standalone browser file reached the desk but failed the V2 allocation handshake. The vendor desktop app connected on Windows. Its full Windows surface round trip remains unverified. On the Mac the desktop app passed the tests above. The [original brief](original-project-brief.md) records the starting proposal and hypotheses.

## Resuming the compact FOH experiment

1. **Artist Mix first.** On the chosen workstation, record the current S3 assignment before changing it. Claim the Artist Mix in EuControl, select its actual first MCU port pair in Fader Control and use eight strips. Treat this as a proposed setup. Begin on Main with a known idle channel and its original level recorded. Check one physical write, Studio motor return, labels, Mute/Solo and banking with Studio in front. Test the meter with an actual post-fader signal. Note the surface model in each result.
2. **Find a coordinate-independent send-page handoff.** Establish whether the paired Studio instance exposes its current page *and exact destination*, and whether Fader Control accepts an explicit command selecting that same destination. Inspect supported state, commands and mappings first. Studio’s observed View membership messages and channel-selection broadcasts have different meanings. Neither proves that Aux/FX page changes are broadcast. A small helper remains a hypothesis until both interfaces are demonstrated.
3. **Prove the destination under transitions.** With an idle input, try Aux 3 → Reverb → Main, including a switch during touch. Check the intended desk parameter, nearby unrelated levels, release behavior and external motor feedback. Continue to treat Matrix input writes separately. Recheck on Windows before claiming platform parity.
4. **Choose the smallest implementation supported by the results.** A one-bank native setup may be enough for compact Main mixing. A MIDI proxy is appropriate for a demonstrated message-format or feedback mismatch that it can actually observe. The custom bridge is a working reference if the vendor app lacks a required interface. The operator does not want the production solution tied to pixel locations or UI zoom.

## Files for the next developer

| Concern | Entry points |
|---|---|
| Custom bridge lifecycle, coalesced writes and authoritative feedback | `run-bank.ts`, `follow-bank.ts`, `fast-fader.ts`, `one-fader.ts` |
| MCU ports and surface messages | `MidiPipe.m`, `MidiPipeWin.c`, `mcu-pipe.h`, `Diagnostic.m`, `midi-port-ownership.ts` |
| Scale, labels, controls and routing | `scale.ts`, `channel-label.ts`, `gain-strip.ts`, `bank-*.ts`, `send-route.ts`, `selection-bank.ts`, `meter-*.ts` |
| Studio recognition and instance-specific Views | `StudioView.swift`, `studio-view-profile.json`, `WindowsStudioPage.cs`, `studio-groups.py`, `native-view.ts`, `windows-views/` |
| Native diagnostics | [Chrome MIDI test and receive-only macOS MIDI probes](../diagnostics/native-mcu/). The Chrome test can drive labels and a motor. The three Objective-C probes create temporary destinations for measuring Fader Control output. Restore the physical output after a measurement. |

The test journals retain the historical private LAN addresses and equipment/software versions so results can be traced to the rig. Obtain the current allocation identity and endpoints on the actual host. Generated binaries, deployment-specific launchers, EuControl preferences, SSH material, vendor downloads and raw screen captures stay on the originating machine. The project-owned captures, tests and source in Git are sufficient to start an offline review.

## Initial repository verification · December 11

On the Mac, all 41 Node tests and both Python View-decoder tests passed. The Windows View reader’s host-compatible Go tests passed. The Windows-specific tests compiled for x64. The macOS MIDI helper, Studio reader, menu-bar helper and diagnostic app built locally. The Windows x64 kit cross-built and passed ZIP integrity checking. Hardware remained paused during repository verification. Physical Windows and Artist Mix results are limited to the observations explicitly recorded above.
