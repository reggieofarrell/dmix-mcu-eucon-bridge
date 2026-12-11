---
name: dmix-surface-check
description: Bring up or troubleshoot an Avid S3 or Artist Mix with EuControl and Violet Audio Fader Control on macOS or Windows. Use for silent ports, focus changes, blank strips, one dead bank, or one-fader hardware acceptance.
---

## Trace one Main fader

Check the [handoff](../../../docs/HANDOFF.md) for which combinations have passed. Write down the actual host, surface, application, layer, bank and strip before using an old capture. If the operator has paused hardware work, use the saved [native journal](../../../docs/native-mcu.md) and leave the live configuration alone.

1. **Find the surface.** Confirm that the intended workstation owns it under EuControl → My Surfaces. After sleep or a host change, check ownership again. Record current app and port assignments before changing them. For the native path the registered Mackie application is Fader Control. Pro Tools has no role in this check.
2. **Find the port pair.** In Fader Control select the actual input *and* output. Record names because enumeration indices can change. Start the Artist Mix trial with eight strips on one MCU pair. On the known S3 setup, strips 1–8 use the primary pair and 9–16 use XT. Confirm one strip on each connected bank. An eight-strip pass on S3 leaves Artist Mix unverified.
3. **Prove input before changing a level.** Tap Select on a known strip while watching incoming MIDI in Fader Control’s debugger. If it is silent, try with the registered app in front. A press and release there establishes input. Then bring Studio’s Live dMix tab in front and repeat to test focus. If only one bank is silent, inspect that pair first. Keep the EuControl assignment distinct from the port pairs selected within Fader Control.
4. **Prove the round trip on Main.** Match Mixer A, the active channel bank and the label. During an authorized hardware session, choose an idle input and note its current desk level and patch. Raise the physical fader slightly and release. Observe the intended input in Studio. Return that input to its recorded level from **Live dMix in Studio** and observe the physical motor. The originating app matters. A local drag in Fader Control behaved differently on the Mac.
5. **Extend the proven path.** Check Mute or Solo on an idle channel only when those changes are appropriate for the session, and return to the initial state. Check banking with Studio in front. For metering, use a known post-fader signal. Native meters can stay dark while Studio displays a pre-fader signal.

## Choose the next observation

| Symptom | Narrow it down |
|---|---|
| Select reaches Fader Control but Studio’s highlight stays put | On the tested setup, Studio’s Sync Domain was A and Fader Control’s Follow Me was on for outbound selection. Verify the local Studio instance and the channel bank. |
| Desk moves, motor stays put | Compare the same strip on Main from Studio. Check for a changed motor message on the correct output during the edit and again on bank recall. See the [native output probes](../../../diagnostics/native-mcu/). Restore the physical destination after substituting a receiver. |
| MIDI was sent, but the surface looked unchanged | Verify the label or motion physically. A successful send only proves the sender accepted the message. For a silent Windows diagnostic, check that the registered v3 Port Check window is in the interactive session and focused. [Dell notes](../../../docs/windows.md) |
| Studio shows an Aux or FX send | Confirm Fader Control’s destination before using the fader. For a disagreement, switch to [send-follow diagnosis](../dmix-send-follow/SKILL.md). On native 2.0.1, keep physical faders off the Matrix input page. |

Record the two directions separately in the native journal. Include the physical strip, desk input, bank, app in front and what the operator actually observed.
