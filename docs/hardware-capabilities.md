# Mac Studio hardware session, December 8, 2026

Host: Apple M1 Ultra, macOS 15.8.1, wired address 192.168.1.219. EuControl 2026.4.0.23 and MC_Client are installed and running. The Euphonix CoreMIDI driver exposes four matched input and output pairs. Available development tools include Xcode, clang, Swift 6.2.4, Python 3.9.6 and Node 24.22.3. Ableton Live 12.4.16 is installed.

EuControl added “S3Mix CS (Avid S3)” at 192.168.1.207 to My Surfaces and established a live TCP connection. The dMix at dmix.local (192.168.1.170) served its mixer web entry page. The desk reports firmware 2.0.4 over VSKP. The browser mixer HTML references Socket.IO. The individual fader test uses the manufacturer’s VSKP interface. [Console test results](dmix.md).

| Test | Direction | Port | Evidence and status |
|---|---|---|---|
| Register the bundle and focus it | Mac → EuControl | 1–4 | Confirmed. The Avid logs record the helper starting for this app and EuControl attaching to its node. |
| Observe startup SysEx | EuControl → app | 1 and 2 | Confirmed. Device IDs 14 and 15 hex respectively, command 01 on both. [Raw capture](../tests/fixtures/eucontrol-startup.log). |
| Route application focus to the surface | EuControl → S3 | Both banks | Original Applications list contained only Pro Tools. The Avid log explicitly blocked the diagnostic. Added the diagnostic alongside Pro Tools. EuControl then logged the node as focused, and Assign showed the diagnostic and all 16 S3 strips. |
| Query the emulated MCU version | App ↔ Avid helper | 1 and 2 | Confirmed with the diagnostic focused and the ports reopened. Both devices replied V2.12. This is the emulated MCU version. [Raw round trips](../tests/fixtures/eucontrol-version-query.log). |
| Touch, move and release fader 1 | S3 → app | 1 | Confirmed after enabling focus. Note 0x68 at velocity 127/0 bracketed 61 pitch-bend samples, ranging from 0 to 16368. [Gesture capture](../tests/fixtures/s3-strip1-gesture.log). |
| Press and release strip 1 Select | S3 → app | 1 | Confirmed. Note 0x18 at velocity 127/0 followed the fader gesture. |
| Touch, move, release and Select on strip 9 | S3 → app | 2 (XT) | Confirmed. Touch note 0x68 bracketed 60 pitch-bend samples on XT MIDI channel 1. Select note 0x18 followed with press and release. [XT gesture and motor command](../tests/fixtures/s3-strip9-xt.log). |
| Set fader 9 position | App → S3 | 2 (XT) | Confirmed. After release, E0 00 40 moved only fader 9 up to approximately mid-travel, as observed by the operator. |
| Display strip names on all 16 OLEDs | App → S3 | 1 and 2 | Confirmed by operator. TEST01 through TEST16 appeared in order after a full 56-character MCU display row at offset zero on each port and the EuControl focus fix. |
| Align the printed 0 dB mark | S3 → app | 1 | Confirmed by operator placement. The final sample before release was 14304 (E0 60 6F). [Unity capture](../tests/fixtures/s3-strip1-unity.log). |
| Set fader 1 position | App → S3 | 1 | After release, sent E0 00 40 (8192). Operator confirmed the motor moved between the −10 and −20 faceplate marks. |
| Restart bridge with active test level | dMix → app → S3 | VSKP / MCU 1 | Confirmed for input 64. The desk retained −60 dB and BRG 64 across stop and relaunch. The bridge read both back and initialized the surface to position 1100. |
| Initialize Mixer A inputs 1–16 in read-only mode | dMix → S3 | 1 and 2 | The desk supplied 16 levels and names. CoreMIDI accepted all 16 label and motor commands. Independent readbacks showed identical names and levels before and after. [Bank capture](../tests/fixtures/mixer-a-1-16-follow.log). |
| Lift and release strips 8 and 9 together | Both | 1 and 2 | Operator observed strip 9 return and strip 8 stay put. The raw capture contains strip 9 movement and release, and primary strip 7 touch notes. No strip 8 movement or release reached the capture on that attempt. EuControl Assign showed strip 8 auto-assigned. [Paired gesture capture](../tests/fixtures/strip8-9-return.log). |
| Isolate logical strip 8 | Both | 1 | CHK 8 appeared on the intended physical strip. Its Select button produced 90 1F 7F/00 and adjacent strip 7 Select produced 90 1E 7F/00. No fader-8 gesture reached the logger between those button presses. The operator saw no repeatable response to isolated E7 bottom/midpoint commands. |
| Remaining faders, buttons, encoders, OLEDs, LEDs and meters | Both where applicable | 1 and 2 | Untested. |
| Operate the surface with a browser focused | Both | 1 and 2 | Untested. Focus the diagnostic for the baseline. |
| Full-travel live fader, including movements above −60 dB | Both | MCU 1 / WebSocket writes / VSKP feedback | Confirmed. The desk reached +10 dB from the S3 and the S3 followed the official browser gesture. The operator confirmed tracking in both directions. [Timing report](dmix.md#full-travel-latency-on-real-hardware). |
| Move Mixer A input 64 with S3 fader 1 | S3 → dMix | MCU 1 / VSKP | Confirmed. The operator moved strip 1. A second client observed the input level rise from −200 to −60 dB. The bridge returned to follow-only on release. [Merged timestamped capture](../tests/fixtures/s3-to-dmix-input64.log). |
| Follow an official dMix browser fader change | dMix → S3 | VSKP / MCU 1 | Confirmed. Operator returned Mixer A input 64 to its minimum in the official browser and observed the S3 motor follow to the bottom. The bridge sent ten position updates and zero mixer writes during that move. [Return path and restart](../tests/fixtures/dmix-to-s3-and-restart.log). |

The surface generated startup traffic before the diagnostic sent any feedback. Fader input and OLED feedback worked without sending a host connection reply in this session. The full session log retains packet timestamps and all messages sent by the diagnostic.

## Strip assignment swap after standby, December 9

EuControl assigned Mixer A input 9 to physical strip 8 and input 8 to strip 9. The operator confirmed the swapped labels. After wake, physical fader 8 stayed between −5 and −10 dB while the other faders touched returned to the bottom. For input 9 the diagnostic recorded touch and release on port 2, and the bridge sent position 0 at release. Both desk inputs read −200 dB. The symptom stayed with physical strip 8 across both assignments. Motor response in native Pro Tools remains untested. EuControl auto-assignment was restored on both strips and the read-only bank restarted. [Touch and return commands](../tests/fixtures/s3-strip8-swapped-wake.log).

## Two-way Mixer A bank, December 9

The operator raised physical S3 faders 2 and 16 together and confirmed that Mixer A inputs 2 and 16 followed. Lowering those inputs in the dMix browser returned both physical faders to the bottom. This exercised one fader on each MIDI port. Simulated gestures separately verified the channel mapping and return commands for all 15 enabled strips. Strips 1–7 and 9–16 are configured for two-way control. Strip 8 is read-only.

## Mute buttons and feedback, December 9

Physical Mute on strip 2 emitted note 0x11 on port 1. Strip 16 emitted note 0x17 on port 2. Each press sent velocity 127 and each release sent zero. The operator confirmed that pressing Mute lit both buttons and muted their matching dMix inputs. Unmuting those inputs in the dMix browser extinguished both S3 lights. An independent desk read confirmed both inputs ended unmuted. [Button capture](../tests/fixtures/s3-mute-buttons.log).

## Solo buttons and feedback, December 9

Strip 2 Solo sent note 0x09 on the primary port. The repeat capture included two press/release pairs 61 ms apart. Strip 16 sent note 0x0F on the extender. An independent dMix subscription confirmed each input Solo write and its restoration. CoreMIDI accepted the corresponding light commands on both ports. All 16 inputs read Solo off after testing. The operator confirmed that pressing Solo on physical strips 2 and 16 lit each button and soloed its matching dMix input. Clearing Solo in the browser turned off the corresponding S3 light. [Button capture](../tests/fixtures/s3-solo-buttons.log).

## Lower encoder pan, December 9

The lower encoders on strips 2 and 16 sent CC 0x11 on the primary port and CC 0x17 on the extender. An isolated clockwise turn on strip 2 sent twelve 0x01 steps. Both ports also produced 0x41 in the opposite direction. The dMix confirmed normalized pan values of 0.35 on input 2 and 0.65 on input 16 in separate tests. The bridge sent the corresponding position indicators, and the bank returned to center. The live turns moved input 2 right and input 16 left. The operator saw no pan position on the S3 screens using indicator messages alone. The operator also saw no pan text when the bridge wrote to the lower MCU display line. The operator confirmed that the pan value appeared on the channel-name line and that the input name returned afterward. [Encoder capture](../tests/fixtures/s3-pan-encoders.log). [MCU indicator encoding](https://github.com/NicoG60/TouchMCU/blob/main/doc/mackie_control_protocol.md#vpots-led-ring).

On physical strip 2, a lower encoder press followed by an upper encoder press produced one primary-port note-on (0x21, velocity 127) across the whole test. No release was captured. The two presses had no intervening MIDI marker, so the sending row remains unidentified. All 320 sampled Mixer A fields matched before and after. [Encoder push capture](../tests/fixtures/s3-strip2-encoder-push.log).

Three Select presses on physical strip 2 marked the start, midpoint and end of a repeat test. The lower encoder push generated one note-on (90 21 7F) on port 1 with no observed release. The upper encoder push produced no MIDI message between its markers in this assignment. All three Select presses and releases were present. [Marked encoder capture](../tests/fixtures/s3-strip2-marked-encoder-push.log).

On strip 2, three clockwise and three counterclockwise clicks of the upper encoder produced no messages on either MIDI port between two confirmed Select presses. Input 18 pan remained centered. This observation applies to the tested EuControl assignment. [Upper encoder rotation capture](../tests/fixtures/s3-strip2-upper-turn.log).

On physical strip 10 (Mixer A input 26), two lower-encoder presses between Select markers each sent 90 21 7F on the extender, 1.729 seconds apart. No encoder release appeared. Four rotation messages accompanied the first press, alternating one step left and right. The desk feedback showed Pan L2 and Pan C twice and ended at center. [Strip 10 lower encoder capture](../tests/fixtures/s3-strip10-lower-push.log).

The bridge now uses a lower encoder press on Main to display desk-confirmed pan. Replaying the captured press bytes from strips 2 and 10 through separate virtual CoreMIDI ports into the read-only worker on the physical desk produced **Pan C** on both outgoing label streams. Input names returned after 1.500 and 1.501 seconds. All 320 sampled mixer fields matched. The operator confirmed the readout and return to the input name on physical strips 2 and 10. Strip 10 also reported small pan changes during the check and ended at center.

On Aux 2 and FX 2, the same press packets were replayed on two virtual CoreMIDI ports against the physical desk in Studio-follow mode. The worker sent **A In18** and **A In26**, then restored each destination label in 1.50 seconds. Switching to Matrix during a readout canceled it. All 576 sampled input and send fields matched after the test. A mock desk with a named source verified abbreviation and collision handling during a live rename. These send-page checks measured outgoing label commands.

## Mixer A banking, December 9

Bank Right sent note 0x2F on the primary port. Bank Left sent 0x2E. Each press was followed by a zero-velocity release. A simulated surface traversed all four banks against the live desk, exercised repeated presses and bank boundaries, and used strip 16 on the last bank to change and restore input 64 pan. Independent desk snapshots matched for all 64 names, levels, mute, solo and pan states before and after. The operator confirmed that Bank Right displayed inputs 17–32 and Bank Left returned to inputs 1–16. The bridge sent physical strip 8 a bottom-position command on both transitions, for input 24 and then input 8. The operator reported that the fader stayed in place. [Button capture](../tests/fixtures/s3-bank-buttons.log).

## One-channel navigation, Select and input meters, December 9

With the official dMix browser in front on the Mac Studio, Nudge Right moved the first strip from input 1 to input 2. Nudge Left returned it to input 1. The primary MCU port sent notes 0x31 and 0x30 respectively. Select on strip 16 lit its button, and a display-only meter test on that strip produced two visible rises and falls. Selection is stored by Mixer A input in the bridge. [Nudge capture](../tests/fixtures/s3-nudge-buttons.log).

The independent meter connection received 56 VU packets in a 1.8-second sample. Both input meter arrays contained 128 bytes per packet. The bridge displays pre-fader levels. The test window was silent. Comparison of physical segment heights against a known audio level remains open.

With Mixer A inputs 17–32 on the S3, pink noise on inputs 31 and 32 produced low, steady activity on physical strips 15 and 16. In a 67-frame sample, both inputs mapped to two segments throughout. The operator confirmed activity on both strips and observed the meters respond to a gain increase at the dMix. Absolute dB calibration remains unmeasured.

Selecting Mixer A inputs 25 and 26 in the Live dMix tab of the macOS dMix Studio app produced no selection event at the independent listener while Sync Domain was Off. The desk subsequently relayed a diagnostic BMSG carrying SYNC_ID (id 0, strip 24) from a second client to the same listener. The browser code emits selection broadcasts only for a positive local sync domain and ignores incoming broadcasts for domain 0. The default is Off. The operator found Sync Domain Off in Live dMix, set it to A, and selected inputs 25 then 26 again. The listener received domain 1 with strip strings i.24 and i.25 in order. [Live dMix selection capture](../tests/fixtures/dmix-studio-select-domain-a.log). With the physical bridge listening on A, a second client repeated those broadcasts. CoreMIDI accepted Select light updates first on strip 9, then strip 10. The observer received exactly the two test broadcasts. All 320 checked Mixer A fields matched across startup and the repeat. The operator confirmed that pressing physical strip 9 Select selected input 25 in Live dMix, then selecting input 26 in Live dMix moved the S3 Select light from strip 9 to strip 10.

A domain A test client selected input 33 while the live bridge showed 17–32 with input 26 selected. The bridge sent only a Select-off command to strip 10 and held its bank. A separate read-only bridge with simulated MIDI banked to 33–48 and lit only strip 1. Banking it back cleared its visible selection. Restoring input 26 relit strip 10 on the live bridge. All 320 checked Mixer A fields matched before and after.

## Disconnect and restart, December 9

An isolated live bridge session lost its VSKP socket after nudging to inputs 2–17 and receiving a simulated fader touch. The launcher started a fresh session and restored inputs 2–17. A position message followed by release after reconnect produced no desk change. Independent snapshots of all 64 Mixer A input names, levels, mutes, solos and pans matched before and after. The physical bridge also reopened its saved live configuration on inputs 1–16 with input 16 selected. Listening for audio continuity during shutdown was deferred by the operator.

With pre-fader meter traffic active, a separate bench sent 100 alternating simulated encoder steps to silent Mixer A input 64. From simulated MIDI input to confirmation on an independent desk connection, median latency was 2.61 ms, 95th percentile 4.78 ms and maximum 35.91 ms. All 320 checked desk fields returned to baseline.

An isolated worker connected to the physical desk was killed with SIGKILL while a simulated fader was touched. The launcher reopened inputs 2–17 and ignored position and release events from the old gesture. All 320 sampled Mixer A fields matched before and after. A subsequent graceful restart of the physical bridge restored inputs 1–16, selection on input 16 and the meter feed, with all 320 fields again matching. These checks compare console settings.

For the listening test, the operator supplied pink noise on Mixer A inputs 31 and 32 and reported that it seemed steady on the initial pass. Raw S3 gestures showed those two faders rising after the first reconnect. Two subsequent three-second stops used the raised levels. An independent dMix pre-fader meter connection showed activity on both inputs in every sample during both stops (89 and 88 frames respectively). The physical bridge resumed on inputs 17–32 with meters active, and all 320 Mixer A fields matched their pre-stop values on both repeats. The operator heard no interruption in the pink noise during the final stop and restart. This completes the audible continuity check for the tested monitor path.

## Physical fader 8 manual move, December 9

The operator moved physical fader 8 to the bottom on the 1–16 bank. The raw capture showed no new primary-port strip 8 position message. Around the report it contained a strip 7 touch and release without position data. Mixer A input 8 read −200 dB. Live mode now applies the write restriction to physical fader 8 level gestures only.

During the 17:00–17:01 UTC button test the primary port reported 22 strip 8 Mute presses and 20 Solo presses. The bridge sent the same number of corresponding desk-confirmed light changes. The shortest press-to-press intervals were 20 ms for Mute and 30 ms for Solo. Strip 7 also reported closely spaced Mute presses (27 ms). The number of intended physical taps was not recorded. [Strip 8 Solo capture](../tests/fixtures/strip8-solo-rapid-presses.log).

In the 17:08 UTC follow-up, the operator was asked for four spaced taps per button. Strip 8 reported six Solo presses, including pairs 89 and 99 ms apart, and six Mute presses, including a pair 99 ms apart. Strip 7 reported four Solo presses and six Mute presses, including a pair 119 ms apart. Each received press had a matching toggle in the bridge log. The capture provides a baseline for a repeat test after service. A physical tap that produced no MIDI event cannot be identified by timestamp from these logs alone.

## Aux 1 sends on faders, December 9

On the 49–64 bank, the operator raised S3 fader 16 and observed input 64’s Aux 1 send rise in Live dMix. The desk reported a peak of −46.64 dB. Pulling the same send down in Live dMix returned the physical fader to the bottom. A parallel subscription to input 64’s main level reported only its initial −200 dB. [Desk capture](../tests/fixtures/aux1-input64-roundtrip.log).

## S3 right-hand function keys

Strip 16 Select bracketed F1 and F2 on the Aux 1 bank. All three Select markers arrived on the extender. The EuControl log identified section 16 (S3 Right Edit), SoftKey1 and SoftKey2, each with no bound command. [Initial capture](../tests/fixtures/s3-f1-f2-unassigned.log).

In EuControl Settings → Soft Keys for dMix Surface Diagnostic, a copy of the default Mackie appset was imported with those two controls assigned to the Mackie F1 and F2 commands. EuControl saved them in the diagnostic’s user appset with labels Main and Aux 1. The Soft Keys tab’s Restore command can return this application to its factory profile. Both physical keys then produced distinct events on the primary port. F1 sent note 0x36 and F2 sent 0x37, each at velocity 127 on press and zero on release. [Assigned key capture](../tests/fixtures/s3-layer-keys.log). A simulated surface on the real desk recalled motor position 14116 on Main and 0 on Aux 1 for input 1. After repeated switches and a stale position message, all 320 sampled Mixer A fields and 128 send values matched their initial readings.

On inputs 49–64, the operator confirmed F1 displayed the Main input labels and F2 restored the Aux 1 labels. The bridge log showed strip 16 switching between A In64 and Aux1 64.

An isolated session with simulated surface buttons on the physical desk muted only input 64’s Aux 1 send. Its Mute light command went off on Main and back on with Aux 1. An independent desk-side unmute cleared the Aux 1 light command. All 320 monitored Mixer A fields, 128 Aux 1 send levels and 128 Aux 1 send mute flags matched the baseline after testing. On the physical S3, the operator confirmed that strip 16 Mute disabled input 64’s Aux 1 send and that enabling the send in Live dMix cleared the S3 Mute light. The independent capture showed the send mute change from 0 to 1 and back to 0, with input 64’s main mute at 0 throughout. [Aux 1 mute round trip](../tests/fixtures/s3-aux1-mute-roundtrip.log).

An isolated live bridge was terminated while following Aux 1 with input 64 selected. The tester muted that send at the desk before the replacement worker connected. On the simulated surface, the first strip 16 mute command after reconnect was on. The independent desk unmute cleared the light command. All 576 checked fields matched the starting state after restoration.

## Gain readout on the lower display line

On physical strip 15 (Mixer A input 31), the bridge sent **Gain 31** to the upper MCU row and **LOWER** to the lower MCU row on the extender port. The test included a seven-character strip write and a complete two-row frame. CoreMIDI accepted both formats. The operator reported that **LOWER** did not appear. The bridge restored **31 +20** on the channel-name line. Moving gain solely to the lower MCU row would remove its only verified visible readout in this configuration.

## Frozen Live dMix view observer

On the Mac Studio, the test suspended only the window observer while the S3 followed Main, inputs 17–32. The live MIDI log recorded Hold labels on all 16 strips by 0.79 seconds after suspension and a full Main refresh by 2.92 seconds. The launcher replaced the observer and retained the mixer worker. All 320 sampled Mixer A input names, levels, mutes, solos and pans matched before and after. The bank and input selection persisted.

A second test changed Live dMix to FX 2 while the surface was on Hold. The new observer confirmed FX 2 and the worker sent the corresponding labels directly, including **FX2 32** on strip 16. Returning Studio to Main restored input 32 on that strip. This test verified outgoing MIDI and desk state. It exercised a suspended observer process, not a console power cycle.

## S3 fader response after idle

With the bridge read-only on Mixer A inputs 17–32, physical faders 2 and 9 each reported a move and release before idle. After 11 minutes without surface input, strip 1 Select arrived on the primary port. Fader 2 then sent touch, 46 position messages and release on that port. Fader 9 sent touch, 37 position messages and release on the extender. For each release the bridge sent motor position zero in the same logged millisecond. The operator saw both faders return to the bottom. [Wake capture and motor commands](../tests/fixtures/s3-two-port-wake.log).

Live control resumed on inputs 17–32 with input 32 selected and meters connected. The original 10-minute OLED timer was restored. All 320 sampled Mixer A input names, levels, mutes, solos and pans matched the baseline before and after live control resumed. A separate simulated desk test covered a missing release on both ports. After a minute of surface inactivity, stray positions produced no writes and fresh touches worked on both ports.

## Mac menu-bar status

On the Mac Studio the menu-bar item reported **dMix Live** with **Main · Mixer A inputs 17–32**. Suspending the Studio view observer changed the actual macOS accessibility label to **dMix Hold**. The replacement observer restored the same live assignment. All 320 sampled Mixer A fields matched their pre-deployment values after both the launcher restart and observer recovery. An isolated launcher test verified the read-only, Matrix and reconnecting indications.

During a mixer worker restart the live menu showed **Reconnecting**, **Syncing**, then **Live** on the same bank. The worker resumed live control in 0.88 seconds and reconnected meters in 1.08 seconds, measured from the launcher’s reconnect log entry. All 320 sampled Mixer A fields matched across this restart.

## Matrix source readout

The physical dMix reported an empty patch for all twelve Matrix inputs. On firmware 2.0.4 Studio reads the patch from `xi.N.src` and the send to destination D from `xi.N.mtx.D.value`. Both indices are zero-based. A read-only Studio-follow worker connected to the desk received encoder presses on two virtual CoreMIDI ports. On MTX 1 and MTX 2 it sent **None** on strips 2 and 10, then restored the destination labels after 1.50 seconds. A strip 13 press produced no label. Returning to Main during an active readout restored the input bank. All 648 sampled input, send and Matrix fields matched before and after. Populated patches, stereo sides and split-mixer ownership were exercised with fixtures derived from Studio’s source mapping.

In an isolated read-only worker, simulated patches on strips 2 and 10 produced **B MainL** and **A FX2L**. A simulated repatch during the readout changed strip 10 to **A FXR2R** before its destination label returned.

The operator confirmed **None** appeared on both physical OLEDs on MTX 1. The bridge recorded the return to **MTX1 2** after 1.501 seconds and **MTX1 10** after 1.500 seconds.

## F3 and F4 on send pages

Replayed F3/F4 press and release messages through a separate primary CoreMIDI port stepped Live dMix through Aux 1–12, FX 1–7 and MTX 1–12 in both directions. The physical bridge followed the Studio window during the replay. Previous at the first row and Next at the last row left each destination selected. All 648 sampled mixer fields matched before and after. The menu-bar launcher reloaded only the Studio observer to deploy the change.

During the subsequent physical test, F4 and F3 press and release packets arrived on the primary port. The live observer confirmed FX 2 and then FX 1, and the bridge sent the corresponding strip labels.

## Duplicate bridge launches

On the Mac Studio, a second bank launch requested Main while the S3 followed FX 1 on Mixer A inputs 17–32. It reported that Euphonix Port 1 was busy and exited before starting a mixer worker. The original worker continued, the saved configuration was byte-identical, and all 648 sampled mixer fields matched across deployment and the duplicate launch.

With virtual CoreMIDI endpoints, a bank with reversed port order, a directly started bank worker and a single-fader session using only the extender were also rejected. Removing both endpoints put the original launcher into reconnect. It retained both reservations and resumed when the endpoints returned. After a forced launcher exit, a replacement acquired the ports when the remaining owner processes finished.

## Fine Gain and Trim on the lower encoders

An isolated Studio-follow worker connected to the physical dMix received lower-encoder turns over separate virtual CoreMIDI ports. Mixer A inputs 50 and 64 were unpatched and unlinked. Three clockwise messages raised each trim from 0 to +0.3 dB, with the confirmed display values and motor positions updating on strips 2 and 16. Three counterclockwise messages returned both to zero. In follow mode the same turns left the sampled parameters unchanged. All 512 sampled values matched the baseline at the end, including 128 trims, 32 analog gains and 32 phantom settings. Analog Gain and tracked trim step sizes were verified in software.

With two input strips assigned to the same simulated analog preamp, three turns split between the primary and extender ports raised its gain from +20 to +23 dB. Both strips displayed +23. A turn on the extender while the primary fader was held produced no write.

On physical strip 16 the extender captured turns in both directions. The bridge sent confirmed input 64 trim readouts in 0.1 dB steps up to +1.1 dB and back to 0. An independent desk query confirmed the final zero. The operator could not count physical clicks, so step size is specified per MIDI turn report. FX 1 and inputs 17–32 were restored.

## Stereo Aux send pan

Studio enables the send pan control when the selected Aux is linked and the input send has Follow Pan off. With Follow Pan on it displays the input’s main pan. On firmware 2.0.4, the Aux masters use reciprocal `a.N.linked` prefixes and `linkedLR` values 1 (left) and 2 (right). The individual input send has separate `pan` and `followpan` fields on each bus.

A worker using virtual MIDI ports and a simulated linked Aux pair sent equal pan values to both bus members for each tested input. Fader and Mute writes also addressed both members. Switching Follow Pan on updated the displayed effective pan and blocked encoder writes. A partial unlink put the surface on Hold and a stale fader position after the unlink produced no write. All twelve Mixer A Aux masters were mono on the physical desk at the initial check. Against real Aux 12, turning a replayed encoder on unpatched input 64 left all 776 sampled fields unchanged. Pressing it displayed the input name.

With Aux 1 and 2 linked on the physical desk, a virtual encoder on strip 16 moved both send pans for unpatched input 64 from 0.50 to 0.51 and back. The bridge sent `Pan R2` and `Pan C` to the display. Independent reads of 832 main and send parameters showed that only the two intended pan values changed. All 832 returned to baseline. Studio displayed the linked pair as Aux 1 and placed Aux 3 in the second visible row.

The operator turned physical strip 16 to the right and back and confirmed the OLED tracked both directions. The live display log reached `Pan R34` and returned to `Pan C`. An independent desk query read 0.50 on both Aux sends and on the main pan. A separate client then moved the linked send to 0.60 and back to 0.50. The physical S3 port received `Pan R20` and ring position 7, followed by `Pan C` and ring position 6. All 832 sampled desk parameters returned to baseline.

With Live dMix in front and Aux 1/2 linked, replayed F4 and F3 presses visited all eleven visible Aux destinations in both directions. F4 went directly from Aux 1 to Aux 3. Pressing beyond either end kept the current destination. The observer returned to Aux 1, and 648 sampled desk parameters matched their initial values.

On unpatched Mixer A input 64, a separate pair of virtual MIDI ports drove the live bridge worker against the physical linked Aux. A strip 16 fader gesture set both send levels to −60.003 dB. A Mute press set both send mutes. Independent desk resets produced a motor-position command of zero and a Mute light command of off on the test ports. With Follow Pan enabled on both sends, moving input 64’s main pan to 0.65 produced `Pan R30` and ring position 8. Turning the send encoder left both stored send pans at 0.50. Restoring the main pan produced `Pan C` and ring position 6. Follow Pan was restored to off. All 832 sampled parameters matched their original values.

## Input high-pass filter discovery

On firmware 2.0.4, Mixer A inputs 1–64 returned native frequency, bypass, slope and type values at `i.N.eq.hp.{freq,bypass,slope,type}`, where N is the zero-based console input. Unpatched input 64 reported 80 Hz, bypass on, slope 12 and type `hpf`. A VSKP change to 85 Hz and back to 80 Hz altered only the target frequency among the 256 fields sampled. This check covered the desk protocol. S3 mapping and EQ-page following are pending.

## Follow the selected input

On the physical bridge in Main, an independent client on Studio sync domain A selected Mixer A inputs 47, 31 and 1 in sequence. The S3 ports received the corresponding bank labels and Select-light messages for strip 15 of bank 33–48, strip 15 of bank 17–32, and strip 1 of bank 1–16. All 648 sampled mixer fields matched across the selections.

A separate worker on the real desk used two virtual MIDI ports and sync domain B. Input 17 stayed on strip 16 in a nudged 2–17 window. With faders held on both ports, two off-bank selections waited until the last release and only the newest bank appeared. A newer selection on the visible bank canceled a deferred move. Selecting an input while viewing Matrix preserved the Matrix layout and brought that input onto the next Gain bank.

## Named sends on faders

With the physical bridge running, changes from Main to Aux 1, FX 1 and MTX 1 in Live dMix sent the destination to all assigned S3 strips. About 1.5 seconds later both eight-strip MIDI ports received the input labels on Aux and FX. The twelve unpatched Matrix sources received `None`. Main, the selected input, follow-selection, and the 1–16 bank were restored. All 648 sampled desk fields matched.

A read-only worker on separate MIDI ports followed a temporary name on unpatched input 64. The Aux OLED command showed `LdVox12` for “Lead Vocal 12” and updated to `Snr Bot` after a rename to “Snare Bottom.” A lower encoder press recalled `Aux1` on that strip for 1.5 seconds. Banking returned directly to the appropriate source names. The test restored the input’s original empty name. Automated fixtures also cover named Matrix input patches, renames, repatching and switching destinations during the display timeout.

With continuous send-label alternation enabled, both physical S3 MIDI ports received six consecutive changes on Aux 1. Each of the 16 strips alternated between the destination and its own input label. Intervals measured at the bridge’s CoreMIDI send confirmations ranged from 497 to 503 ms. All strips received each change within 5 ms of one another. An isolated stereo Aux replay verified that an encoder turn kept its pan readout while adjacent strips continued alternating. The live bridge resumed on Aux 1, inputs 1–16, and all 648 sampled mixer fields matched.

## Fader level readout

With Aux 1/2 linked, a replayed strip 16 touch on separate MIDI ports requested the current level of unpatched input 64. A fader move produced the OLED command `-60.0dB`; an independent desk read returned −60.003 dB on both sends. The level stayed on that strip during a sustained touch while strip 15 continued its 500 ms label alternation. Normal labels resumed 1.5 seconds after release. A desk-side change produced `-48.0dB` and restoring the fader to its minimum produced `-inf dB`. The test restored all 832 sampled values. This test measured outgoing display commands.

## Physical strip 5 report

After the operator reported an unresponsive fifth fader, the recent physical primary-port capture contained touch, position and release packets from strips 4 and 6. It contained no strip 5 touch or position packets in that interval. Strip 5 was enabled. On separate virtual MIDI ports, a strip 5 gesture drove unpatched Mixer A input 53 to −60.003 dB and resetting the desk level returned motor command zero to the test port. All 320 main mixer fields matched after the test.

In a marked physical test, the strip 5 lower encoder sent two primary-port presses 5.769 seconds apart. Neither port reported any MIDI event between those markers while the operator touched and released the cap. The operator saw no dB readout. The bridge sent `Pan C` on strip 5 for each encoder press.

A further strip 5 encoder press triggered two motor commands on the primary port: midpoint (`E4 00 40`) and bottom (`E4 00 00`), 2.178 seconds apart. CoreMIDI accepted both. The operator reported no physical movement. Mixer A input 5 read −200 dB before and after. Delivery beyond CoreMIDI and the cause of the missing touch and motor response remain unverified.

After a surface power cycle and a restart of EuControl, the Mac received touch and release from physical strips 4, 5 and 8 on the primary port. Strips 5 and 8 also reported position zero while touched. The operator saw the level readout on all three OLEDs. The caps were touched at rest, so this check established touch response only. Strip 8 level writes were disabled during the check.

After reconnect, the operator confirmed two-way level control on physical strip 5. During the strip 8 test, the primary port reported 443 strip 8 position messages spanning 0–12176. The operator saw the motor return to the desk position on release with level writes disabled. The bridge then enabled touched-fader writes on strip 8 in all live views. A replay on separate MIDI ports drove unpatched Mixer A input 56 from the bottom to −60.003 dB via strip 8, and a desk reset produced a strip 8 motor command of zero. All 320 sampled mixer fields matched the baseline after the test.

With all 16 faders enabled on Main, the operator confirmed that raising physical fader 8 raised Mixer A input 8 in Live dMix and that its level held on release. Pulling input 8 down in Live dMix moved the S3 fader back to the bottom. The bridge logged −inf dB and motor position zero on strip 8 at the end of the return.

In the post-reboot four-tap test on physical strip 8, CoreMIDI reported four Mute presses and six Solo presses. The bridge confirmed a desk toggle for each. During the final Solo tap two extra note-ons arrived 7 ms after their respective note-offs. Strip 8 Mute and Solo now each ignore a new press received within 25 ms of the same button’s most recent release. Replaying the captured MIDI sequence through virtual CoreMIDI ports with the original timing yielded four accepted presses per button.

The next physical strip 8 Solo test produced four desk-confirmed toggles and ended with Solo off. The bridge now applies the same 25 ms release filter independently to Mute and Solo on every physical strip. Virtual CoreMIDI replay verified all 32 buttons across both ports, including adjacent strips, Mute and Solo in quick succession, and a subsequent tap after the window.

With the 14080-unity calibration, the operator set Mixer A input 1 to a displayed +6.0 dB in Live dMix. The desk read +5.97435 dB and the bridge sent motor position 15551. The operator observed strip 1 between the printed 0 and +6 marks, slightly closer to 0.

A motor-only check on strip 1 sent the bridge’s +10 dB position (16368, E0 70 7F) and restored the prior position (15551, E0 3F 79) about six seconds later. The operator observed the cap just below the printed +6 tick and estimated +4.5 during the hold. Input 1 read +5.974352633 dB before and after. This records the endpoint of the current mapping on strip 1. The capture did not independently measure a dB value at that physical position.

## Indicators above the S3 OLEDs

A strip 2 lower encoder press triggered two pulses of the Mackie Send assignment light on the primary MIDI port. CoreMIDI accepted both on/off pairs (note 0x29, velocities 127 and 0), spaced about 1.6 seconds between transitions. The operator saw no flash on the S3. This checks Send assignment feedback only. Direct color control of the indicators above the OLEDs remains unverified. The alternating source and send names provide the live sends-on-faders indication.

## Live dMix custom Views

The operator observed that each connected dMix Studio instance has its own six custom Views. Two instances on the same console can assign different channels to View 1. The S3 should take the active View and its ordered channels from the Studio instance paired with the bridge.

The operator enabled View 1 in Studio. The actual Live dMix window showed CH 1 through CH 8, then FX-R 1 and FX-R 2. A separate mixer WebSocket session reported six empty vg lists in INIT and did not receive the View 1 selection during the observation. The 2.0.4 frontend sends VIEW_GROUP with an index, unit and ordered IDs when the operator selects a View. This observation does not establish that another desk client can subscribe to those requests.

On December 10, a 22-second capture of the Studio loopback client connection decoded the native VIEW_GROUP messages for leaving and recalling View 1 on Main. Leaving produced {"idx":-1,"unit":"E","ids":null}. Recall produced {"idx":0,"unit":"E","ids":["i.0","i.1","i.2","i.3","i.4","i.5","i.6","i.7","r.0","r.2"]}. The second displayed FX return therefore uses r.2 in this allocation. Independent desk readback showed r.0.mix at unity and r.2.mix at −0.19613 dB, consistent with Studio’s 0.0 and −0.2 readouts. This verifies the ordered event at its source.

Session View following was enabled on December 10 through the macOS Studio observer. Toggling View 1 off sent the standard 1–16 bank. Recalling it produced physical-port feedback for CH 1–8 on strips 1–8, FX-R 1 and FX-R 2 on strips 9 and 10, and blank assignments on strips 11–16. The status menu reported Main · View 1. An independent MIDI replay used a reordered View with input 53 on strip 2. Moving that strip to −60 dB changed only input 53 among 320 sampled mixer fields. Returning the input to the bottom from the desk produced motor feedback on strip 2, and the baseline was restored.

The operator confirmed that physical strip 10 controlled FX Return 2 in View 1 and followed a level change made in Live dMix. The MIDI log recorded the touch, movement and release on the second port. During the return move the bridge sent motor updates through 0.0 dB and then restored the FX-R 2 label.

A read-only replay on separate virtual MIDI ports exercised a 36-channel View. Bank and Nudge preserved the programmed order across the 16-strip boundary. The final window displayed both FX returns on their assigned strips. Holding a fader blocked a bank change. Leaving the View restored inputs 1–16 on the virtual surface.

On December 10 the desk supplied pre-fader samples for 128 inputs, 12 stereo FX returns, 12 stereo FX sends, 12 stereo subgroups, 24 Aux masters, 12 Matrix outputs, 12 Matrix sources and stereo Main. A virtual S3 Select press for FX Return 2 produced a domain B selection for r.2 at an independent listener. Selecting r.0 on the desk connection then lit the assigned virtual strip and cleared the previous light. A separate replay opened MTX 1 with the custom View unknown and restored inputs 17–32 from a saved View offset. Restarting the physical bridge worker restored Main · View 1, FX-R 2 on strip 10 and the meter connection while the observer stayed connected.

The operator confirmed that physical Select on strip 10 selected FX Return 2 in Live dMix. Selecting FX Return 1 in Studio then moved the S3 Select light to strip 9. This verifies mixed-strip selection in both directions on the Mac Studio and S3.

On the Dell, the operator reported the Windows input check working after installing port check v3. The earlier silent test had used the terminal-only build. Physical feedback from the Dell to the S3 still needs verification.

On the Dell, the registered v3 check in the interactive Windows session received Select on strips 1 and 16. EuMidi1 and EuMidi2 were inputs 22 and 23 and outputs 23 and 24. An initial SSH-session OLED write returned success without visible labels. With the registered window focused and the outputs held open separately, the operator confirmed DELL-1 on strip 1 and DELL-16 on strip 16. The test changed both focus and output lifetime.

The operator confirmed Windows motor feedback on both ports. Physical fader 1 reached −20 dB and fader 16 reached −10 dB. Both returned to the bottom after the 15-second hold. The Dell then ran the shared bridge in read-only Main mode using a portable Node.js v24.24.0 runtime. Its log acknowledged labels, motors, Select, Mute, Solo and encoder rings on inputs 1–16 and connection to the dMix meter stream.

With the 16-strip read-only bridge running on the Dell, the operator confirmed the end labels and strip 16 Select light. The Windows bridge recorded the physical press as Mixer A input 16 and sent the strip 16 Select LED command.

On the Dell, physical strip 1 drove unpatched Mixer A input 64 from the floor to the test ceiling of −60 dB. Only its mix level changed among 320 sampled fields. On release the bridge requested motor position 656 for −60 dB, then sent position zero after the deliberate desk reset. All sampled fields returned to baseline.

On Windows, the full-travel test on physical strip 1 held Mixer A input 63 at −20.0 dB after release. The desk confirmed the final write in 2.37 ms. The bridge then sent motor position 6240, matching the calibrated −20 dB mark. Two independent readbacks showed the held value. Of the 320 sampled Mixer A fields, only input 63’s mix level changed.

The normal Windows launcher synchronized a live 16-strip Main bank for Mixer A inputs 49–64. It sent input 63 to physical strip 15 at MIDI position 6240 (−20 dB). All 320 sampled desk fields matched their pre-switch values. A separate simulated worker disconnect on the Dell passed the launcher recovery test while the physical bank stayed connected.

On this bank, the operator pulled physical strip 15 from −20 dB to the bottom. The desk reported input 63 at its floor. The other 319 sampled values held. After stopping the Windows bridge and relaunching it with no arguments, the launcher restored inputs 49–64 in live Main mode from its saved settings. The MIDI helper acknowledged all 16 channel labels and motor positions, and the meter connection reopened. All 320 sampled desk fields matched their values immediately before the restart. EuControl and the S3 stayed online throughout.

In the Windows S3 power-cycle test, the running bridge retained its dMix connection. After boot the Dell could ping the S3, but EuControl had no established TCP connection to it. The operator manually reconnected the surface in EuControl. The Dell then showed an established EuControl connection to the S3 at 192.168.1.207. The running bridge log showed no new bank initialization during that interval. After the manual reconnect, the existing bridge received strip 15 Select as Mixer A input 63 and sent its Select light command. The operator confirmed the A In63 OLED label and lit Select button.

The Dell logged one strip 14 Select as Mixer A input 62 and sent the corresponding Select lights. On a subsequent switch to Live dMix, the operator reported loss of surface control. EuControl still had a TCP connection to the S3 and the bridge still had a VSKP connection to the desk when checked. The earlier Select does not establish reliable routing with Studio in front. Ports 1–4 were assigned to the Port Check executable for this test.

The separate Windows page check observed the Live dMix tab as selected through UI Automation. Its matching controls did not identify the mixer destination during that capture.

With Studio registered on ports 1–4 and Live dMix in front, the bridge logged physical Select presses for inputs 62, 63, 62 and 64. A separate desk listener received each corresponding domain A selection. The operator confirmed that matching Live dMix’s Sync Domain to A resolved the missing selection in Studio.

For the reverse check the operator selected input 63 in Live dMix on the Dell. A separate listener saw domain A with i.62. The bridge switched the Select light from strip 16 to strip 15 without a physical Select event, and the operator confirmed the light moved to A In63.

The Windows page-label check captured 30 foreground Live dMix frames. The Windows OCR reader identified Main LR in frames 1–4, Aux 1 in frames 5–6, and Aux 3 in frames 7–30. Linked Aux 1/2 placed Aux 3 on the second visible row. The reader required the highlighted row label and destination footer to agree for Aux. It returned hold for a blank frame and for a composite with Aux 3 highlighted and Aux 1 in the footer. This was a read-only replay of the measured Dell layout.

During the first live Windows page-recognition trial, the operator visited Aux 3, Aux 4 and Main. The read-only reader reported Aux 3, hold and Main. It never identified Aux 4. The physical bank continued following Main during the trial.

On the Dell, OCR read the highlighted Aux 4 row but initially returned empty text for the destination footer. A binary-contrast retry recovered the footer label. Replaying both captures identified all 60 frames (6 Main, 2 Aux 1, 24 Aux 3, 28 Aux 4). Blank and mismatched Aux 3 row/Aux 4 footer images yielded hold. A read-only bridge preflight sent the Aux 4 and Main banks on inputs 49–64 to the MIDI helper, then entered Hold awaiting Studio.

With the foreground Windows reader driving the read-only S3 bank, the bridge followed Aux 4, Aux 3, Aux 4, then Main on inputs 49–64, and returned to Hold after the reader expired. The operator confirmed the alternating Aux 4 labels and steady channel names on Main. Windows send writes and automatic Windows page following for FX, Matrix and Gain still await hardware checks.

The Windows reader identified Gain, FX 1, FX 2, Matrix 1 and Main in the Dell capture. Across all three sessions it matched 90 of 90 samples. A synthetic frame combining the FX 1 footer with the FX 2 row was held. Replaying the newly captured sequence through the read-only Windows bridge sent Gain and both FX banks for inputs 49–64, mapped Matrix 1 to sources 1–12 with strips 13–16 cleared, then restored Main 49–64. All 320 sampled Mixer A fields matched across replay. Live visual confirmation of the expanded reader remains pending.

With Live dMix in front on the Dell, the operator recalled Matrix 1 and Main twice. The running bridge mapped Matrix 1 to sources 1–12 and restored Mixer A inputs 49–64 on Main both times. The operator confirmed the far-right OLED changed from a dash on Matrix 1 to A In64 on Main.

In the Dell hardware send test, physical strip 15 raised unpatched Mixer A input 63’s Aux 4 send to the −40 dB test ceiling. A separate desk client saw only that send change among the six continuously monitored levels. When the operator pulled it to the floor in Live dMix, the bridge sent strip 15 motor position zero and the operator confirmed the return. All 1,861 sampled fields matched baseline after the test.

A separate Windows replay used the production worker, an isolated simulated strip, and the same unpatched desk input. It held a touch on Aux 4 at −60 dB while switching to Main, then sent a duplicate touch, move, and release. The Main level stayed at the floor. A new touch after switching back to Aux 4 controlled the send and restored it to the floor. All 1,856 sampled Main and Aux fields matched baseline.

On the Dell desktop, Start Studio Follow.cmd recognized Aux 4 and then Main for Mixer A inputs 49–64. The launcher sent the Main bank to both S3 ports. More than three minutes after the switch to Main, the same Studio reader, bank worker and MIDI helper were running. The log showed no return to Hold or reader timeout, and the dMix and EuControl connections were still established. The session ran in read-only mode.

The Windows live launcher was exercised on the Dell with a simulated S3, a simulated page reader and the physical dMix. A held fader on unpatched input 63 raised Aux 4 to −60 dB. After switching to Main, a repeated touch and move left Main at the floor. A fresh touch then raised Main to −60 dB. Pulling Main and Aux 4 back down over an independent desk connection produced the corresponding motor commands. A gesture during Hold left both levels unchanged. All 1,856 sampled fields matched the starting snapshot.

The live reader matched all 90 archived Dell frames. A replay with the wrong desk address returned Hold. Composite Main captures with a visible View Group badge, an obscured Mixer A selector, or a blank connection indicator also returned Hold. The physical Windows custom View recall still needs a separate check.

With **Start Studio Live.cmd** running on the Dell, the operator confirmed that physical strip 15 raised input 63 on Main and its send on Aux 4. Lowering each level in Live dMix returned the S3 motor to the floor. The live log independently identified Main and Aux 4 on inputs 49–64 and recorded strip 15 motor position zero after each return.

During the Dell View check, Studio displayed “VIEW GROUP IS EMPTY” on recall. The final capture showed Main LR, the standard input order and no highlighted View. The live log ended with Hold on all 16 strips and a console interrupt. The launcher, page reader and MIDI helper were absent while EuControl and Studio were still running. The surface retained the last Hold labels. This run did not establish the channel order of a populated Dell View.

For the Windows custom View test the Dell operator populated View 1 with eight strips. Its Studio preference store contained the current proxy origin and an earlier one. Only the current origin had View 1 selected. Its ordered members were i.0, i.1, i.2, i.3, r.0, r.2, r.3 and r.6. Independent desk readback still gave an empty vg.0. The operator confirmed inputs 1–4 and FX returns 1–4 on the two S3 ports and empty strips 9–16. Leaving View 1 restored the standard bank beginning at input 49; recalling it restored the eight-strip layout.

An isolated Windows live launcher test used simulated MIDI and a reordered custom Aux 4 layout. A touch on strip 2 changed unpatched input 63’s send. Holding that fader through the switch to standard Main and sending a duplicate touch and move left the newly assigned Main input unchanged. Independent desk changes produced motor returns on strip 2 in the custom View and strip 15 in the standard bank. All 1,856 sampled Main and Aux fields returned to baseline.

The Windows settings helper passed a six-slot regression on the Dell using a separate test profile. Each numbered slot returned its ordered input and FX return for the current Studio proxy. Requesting the adjacent slot produced Hold. The fixture also contained a conflicting assignment for an older proxy origin.

The normal Dell live launcher confirmed Mixer A View 1. The operator raised physical strip 4 and pulled input 4 down in Live dMix. Of the eight View member levels and standard-bank input 52, the independent listener saw only i.3.mix change. It peaked at −30.43 dB and returned to −200 (floor). The MIDI helper acknowledged strip 4 position zero and restored the A In4 label. The operator confirmed both directions on the physical S3.

On the Dell, the operator removed the four FX returns from View 1. The original running bridge continued to show eight strips after the edit. When Live dMix regained focus after a preference check, the running bridge sent A In1 through A In4, cleared strips 5–16 and matched the operator’s display. This establishes the final layout but does not identify when Studio first persisted the edit.

The updated Windows settings reader checks the contents of open journals. It passed a Dell test that changed a selected View repeatedly with its settings database and reader both held open. A separate read-only replay through the Windows launcher kept Main and View 1 selected while a simulated S3 received an FX return on strip 5, a cleared strip 5, input 5 on strip 5, then input 5 on strip 1 after a reorder.

During the live retest the updated bridge initially sent a blank strip 5 for the four-input View. After editing, it recognized Main View 1 again at 22:21:01.632 UTC and sent A In5 at 22:21:02.307 UTC in the same bridge session. The 675 ms interval is measured from page recognition, not from the operator’s save action.

The same live session then followed removal. It recognized View 1 again at 22:21:15.578 UTC and cleared strip 5 at 22:21:18.573 UTC. The operator confirmed that strip 5 updated on the physical S3 for both addition and removal. For each edit the MIDI helper reported sending the new strip 5 label 3 ms after the worker reported the updated layout. These logs do not separate Studio’s save time from the reader’s detection time.

During the Dell bridge startup test, the operator added input 5 to View 1 while the bridge was closed. With View 1 still selected, the reopened bridge sent A In1 through A In5 and cleared strip 6. The log went from Hold at 22:26:39.686 UTC to A In5 at 22:26:40.423 UTC. The operator confirmed the physical result without recalling View 1.

The operator’s Dell screenshot showed Channel Detail for input 1 with the Main LR master visible and the Home button inactive. The updated Windows reader identified Main from that screenshot and returned Hold when the channel tab, active Detail button, mixer selector or matching desk address was absent. All 30 previously captured Gain, FX, Matrix and Main page results matched the previous reader. The macOS reader identified Main in live Studio on Home, Channel Detail and the individual channel’s FX sends page. Opening Studio settings produced Hold. The Dell retained ownership of the S3 during the Mac test.

In the Dell Channel Detail retest the operator reported success. The live bridge selected Main on inputs 49–64, sent strip 16 level readouts through −∞, sent motor position zero and restored the A In64 label. The independent desk listener covered input 63, so this run has no independent trace for input 64. The Mac live reader also changed from Aux 1 to Main on opening Detail.

On restarting dMix Studio on the Dell, its process changed and its active local web address moved from port 64170 to port 53654. The bridge followed the standard bank on inputs 49–64 after reconnect. The operator reported that previously populated Views appeared empty. The pre-restart preference report identifies the port in each saved View’s storage key.
