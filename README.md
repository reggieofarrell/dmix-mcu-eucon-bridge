# dMix MCU–EUCON Bridge

Control a Violet Audio dMix 128 from an Avid Ethernet surface through EuControl’s Mackie Control ports. The Mac Studio and Windows 11 Dell have been tested with an S3. An eight-fader Artist Mix is the next compact front-of-house candidate.

**Start with the [current project handoff](docs/HANDOFF.md).** It records the last working configuration, native feature results, the Matrix routing fault and the tests to run when hardware work resumes. The preferred path uses Violet Audio Fader Control. The custom bridge below is the earlier working implementation and a reference for features the native app does not cover.

| Looking for | Where to start |
|---|---|
| Native Mac and Dell investigation, in test order | [Native MCU journal](docs/native-mcu.md) and [retained captures](docs/evidence/native-mcu/) |
| Earlier custom bridge and physical S3 observations | [Hardware journal](docs/hardware-capabilities.md), [desk protocol and fader scale](docs/dmix.md), [test fixtures](tests/fixtures/) |
| Earlier Windows kit, Views and recovery | [Windows setup](docs/windows.md) and [custom bridge backlog](docs/roadmap.md) |
| Original project goals and proposed architecture | [December 8 project brief](docs/original-project-brief.md) |
| Offline build, tests and how to keep the handoff current | [Agent guide](AGENTS.md) |

## Original macOS diagnostic

A macOS CoreMIDI utility for testing EuControl’s Mackie Control translation on the Avid S3. The diagnostic opens explicitly selected Euphonix ports, captures raw packets and sends one operator-entered message at a time. The separate [single-fader prototype](docs/dmix.md) connects one S3 strip to a designated dMix input.

## Run on macOS

Run `./build.sh` with the Xcode command line tools installed. The script builds and ad-hoc signs `~/Applications/dMix Surface Diagnostic.app`. Swift, Node, npm and third-party MIDI libraries are optional. The Objective-C implementation uses the macOS SDK directly for this hardware test.

1. Open the app. To list every CoreMIDI input and output from the shell, run `"$HOME/Applications/dMix Surface Diagnostic.app/Contents/MacOS/dMix Surface Diagnostic" --list`.
2. In EuControl’s menu, open **MIDI Setup**. Record the current assignments. In an unused group, choose **Select Mackie Application**, select the app bundle and apply the change. EuControl may prompt for a restart. On this Mac, deferring the system restart and choosing **Restart EUCON Applications** started the Mackie helper.
3. If EuControl filters application focus, open **EuControl Settings → Applications**. Bring the diagnostic to the front, return to Settings and verify its name under **Last Focused Application**. Click **+** to add it. On the Mac Studio the previous list contained only Pro Tools. The Assign tab now lists the diagnostic as the application for the S3.
4. In the diagnostic, refresh the ports. Select the first port in the registered group for **Primary MCU**, and the next port for **MCU XT**. Click **Start capture** and keep the diagnostic in focus for the baseline test. To change ports, stop capture first.
5. Touch, move and release one fader at a time. **Show capture file** reveals the current log in Finder. Click the diagnostic again after using Finder. Each launch creates a new log under `~/Library/Logs/dMix Surface Diagnostic/`.
6. For a feedback test, choose the output role, enter one complete MIDI channel message or SysEx in space-separated hex and click **Send once**. Starting capture sends nothing. A zero return code records CoreMIDI accepting the message. Verify the physical response separately.

The log records host UTC time, input port, role, CoreMIDI packet timestamp, exact hex bytes and basic interpretations of complete channel messages. A driver can supply zero for its packet timestamp. Fragmented messages remain available as raw packets. After a driver restart, stop capture, refresh the ports and reopen them.

## Single-fader control

The bridge uses the dMix browser’s WebSocket path for immediate writes and a separate VSKP subscription for confirmation and S3 feedback. On the test input, live mode supports repeated gestures over the full fader range. See [setup, session modes and timing measurements](docs/dmix.md).

## Control a bank of 16 inputs

The Mac bank and single-fader bridges reserve each selected MIDI port for the lifetime of the session, including reconnect attempts. If a second launch in the same macOS account overlaps either port, it exits and names the busy port. Stop the current bridge before switching between these modes. macOS releases the reservation when the last process using it exits. Keep the registered diagnostic app available to EuControl. The listener reads the levels and names of 16 consecutive Mixer A inputs, then drives strip positions and OLEDs through the primary and XT ports. Touch suspends motor feedback on that strip until release. Main uses seven-character strip names. Short names keep their spelling. Long names use studio abbreviations, retain stereo sides and numbers where space permits, and share space among the words. For example, **Guitar Left** becomes **Gtr L**, and **Floor Tom 12** becomes **FlTom12**. When labels would otherwise match, the bridge uses an input-number suffix to distinguish them across Mixer A banks. The full names stay in dMix. An empty input name uses its mixer and input number as the label.

On the verified Mac Studio setup, this command selects Mixer A inputs 1–16:

```sh
./run-follow-bank.sh 192.168.1.170 \
  "${DMIX_ALLOCATION_ID:?set this from the target desk /api/setup}" \
  1 "Euphonix MIDI Euphonix Port 1" "Euphonix MIDI Euphonix Port 2" 14080
```

Bank Right and Bank Left move 16 inputs within Mixer A. Nudge moves one input. Select marks one Mixer A channel on the surface. Its light follows the channel when the window moves. Release any touched faders or held Mute and Solo buttons before banking. The default mode follows the desk. Append `live` to the command to enable two-way, full-range control on all 16 strips. Each touched fader controls its corresponding Mixer A input. The lower encoder pans that input by 1% of the full stereo range per encoder step. Press the lower encoder on Main to see the current pan for 1.5 seconds. The press only requests a readout. When the desk reports a pan change, the strip shows the pan value on the channel-name line for 1.5 seconds after the last change. Mute and Solo each toggle the corresponding input setting. Each of the 32 physical Mute and Solo buttons responds immediately and filters repeat presses within 25 ms of its own release. Their button lights follow the state reported by the desk, including browser changes. The bridge waits for confirmation independently on each input and sends the final position on release. After a minute with no input from either half of the S3, the bridge discards any unfinished fader gesture. Release and touch the fader again to resume control. Startup loads the current desk levels before accepting gestures. Stop the current process with Ctrl-C before switching modes. All strips use the fader scale measured on strip 1. The printed marks from the bottom through unity are calibrated. The S3 reports the same maximum MIDI position at +6 and +10, which the bridge maps to dMix +10 dB.

On Main, Aux, FX and Matrix, touching a fader shows the desk-confirmed level on that strip’s channel-name line. A change from Live dMix shows the new value there too. The readout stays up while the fader is held and for 1.5 seconds after release or the latest level change. A send fader shows the level sent to the active bus. The bottom of the fader reads `-inf dB`. Each strip resumes its normal labels independently.

The macOS and Windows MIDI adapters share MCU message handling. The Windows x64 kit includes the WinMM port check, manual banks and Studio page and View following. Build it with `./build-windows-midi.sh` using MinGW-w64, Python 3 and Go 1.20 or later. The Dell’s Windows reader follows its own Studio instance’s saved strip order. [Windows setup and hardware check](docs/windows.md)

### Follow Studio’s six custom Views

On the Mac Studio, use `node run-bank.ts --studio-views on` to remember View following for future launches of the saved Studio configuration. Use `off` to clear the preference. Either command can run while the bridge is live. Start the bridge with `./run-follow-bank.sh`. For a single session use `./run-follow-bank.sh --studio-views`. Approve the macOS prompt and recall a View in Studio. With the Studio observer connected, a replacement mixer worker receives the confirmed layout and its last confirmed bank offset. After a full launch or a new Studio connection, Main, Gain, Aux and FX wait for a fresh View event. macOS can request authorization again. Matrix can resume as soon as Studio confirms the Matrix destination.

Each recall uses Studio’s current order. Bank and Nudge move within longer Views. Turning the View off restores the standard input bank. Main supports inputs and common mixer strips with level, mute, solo and pan data, including the FX returns. Gain uses input strips, Aux and FX use available send addresses, and Matrix uses its own source order. An unavailable channel occupies an inactive slot. Select uses the assigned strip address on the configured sync domain, including FX returns. The surface shows pre-fader meters for inputs, FX sends and returns, subgroups, Aux, Main and Matrix on supported strips. Each stereo meter shows the higher of left and right. Matrix uses dedicated source meters. A DCA has no direct meter feed in the current mapping.

The session observer reads outbound WebSocket frames from the Studio loopback connection to the configured desk. Only decoded View selections go to the launcher. The observer and its capture process stop when the launcher exits.

### Sync selection with Live dMix

In the Live dMix tab of dMix Studio, the mixer’s **Settings → UI → Sync Domain** chooses the group of clients sharing channel selection. Append the matching domain letter after the bridge mode (for example, `live A`). Omitting the letter disables selection sharing. In live mode, pressing a physical Select button broadcasts the Mixer A input. A matching selection from Studio lights its strip when visible. By default, the current bank stays in place. In follow mode the S3 receives shared selections. Startup restores the local selection without broadcasting it. Studio’s own Solo Follows Select option can affect solos during shared selection just as it does for a click in Studio.

To enable **Follow the selected input**, stop the bridge and relaunch the saved configuration with `./run-follow-bank.sh --follow-selection on`. The bridge remembers this choice on restart. Use `--follow-selection off` to return to selection lights only. A new selection from the matching Studio sync domain brings its Mixer A input onto the surface. For example, input 31 appears on strip 15 of inputs 17–32. A selection already visible in a nudged bank keeps its strip. While faders are touched, the bridge waits for the last release and the desk’s final fader confirmation, then follows the latest selection. Matrix keeps its twelve source strips. A selection received on Matrix or Hold takes effect on the next input view.

### Aux 1 sends on faders

On the configured Mac Studio S3, press **F1** for Main or **F2** for Aux 1. Release touched faders and held Mute or Solo buttons before switching. Both layers follow desk state continuously. Switching recalls the current bank’s labels and positions, and the launcher remembers the new layer after the surface refresh.

With the existing launcher stopped, run `./run-follow-bank.sh --layer aux1` to use the saved connection, bank, selection and mode for Mixer A’s Aux 1 sends. The assigned OLEDs alternate together between **Aux1** and their source input names every 500 ms. Press a lower encoder to recall the destination on that strip. The faders and motors follow the individual send levels. Banking, selection and pre-fader input metering continue to work. Mute toggles the input’s own Aux 1 send mute, and the light follows that send setting. Live dMix labels the inverse control **ON**. Main-mute and group-mute inheritance can also affect audibility. Solo and Pan are inactive in this layer. To return to main input faders, stop the launcher and run `./run-follow-bank.sh --layer main`. The full connection command also accepts `main` or `aux1` after the sync domain. A restart with no arguments resumes the saved layer.

### Follow the Live dMix window

On the configured Mac Studio, `./run-follow-bank.sh --layer studio` enables automatic view following. The saved configuration restores it on restart. The S3 follows the destination highlighted in Studio’s **Live dMix** tab. On the current Mixer A allocation, it supports Main, Gain, Aux 1–12, FX 1–7, and MTX 1–12. Aux and FX recall the current input bank. On entry or a bus change, the assigned OLEDs start with the destination. Every 500 ms they switch together between the destination and their source names, using the same seven-character channel labels as Main. An unnamed input shows its Mixer A input number. Press a lower encoder to recall the destination on that strip for 1.5 seconds. Banking and nudging update the source names directly. In Studio-follow mode, turning a lower encoder on a linked stereo Aux adjusts that input’s send pan. With **Follow Pan** enabled, the ring follows the main pan and turns leave it alone. Both sides of the linked Aux receive the same send pan, level and mute changes. Studio shows one row for the pair. F3 and F4 step through the visible Aux destinations. With Aux 1 and 2 linked, F4 from Aux 1 selects Aux 3. Matrix places its twelve send sources on strips 1–12 and clears strips 13–16. Matrix strips alternate between the destination and their patched sources. **None** means unpatched. A local Mixer A input uses its abbreviated channel name. Other local sources show the mixer and channel or bus, with L/R for stereo pairs. **Remote** identifies a source on another named unit, and **Other** indicates an unrecognized patch. Both the level and Mute control the individual send. Returning to Main recalls the input faders, pans, and solos.

With **Channel Detail** open in Live dMix, the S3 follows the Main levels for its current bank or custom View. This also applies while editing a single channel’s processing or sends. Opening a mixer-wide sends-on-faders page follows that bus instead.

In **Gain**, each strip follows the input’s current source patch. **Gain** drives a local analog preamp from 0 to 50 dB in 1 dB steps. **Trim** drives channel trim from −50 to +50 dB in 0.1 dB steps, including on unpatched inputs. **Trk** drives tracked channel trim on Studio’s 0–50 dB scale. Gain faders use linear travel. Turn the lower encoder clockwise to raise the value or counterclockwise to lower it. Each encoder turn message adjusts **Gain** or **Trk** by 1 dB, or **Trim** by 0.1 dB, even when EuControl sends an accelerated turn. Touching a fader takes priority over encoder turns for the same parameter. The strip-name row shows the input number and desk-confirmed dB value continuously (for example, **31 +20**). Touching the fader requests the full value (**+20.0dB**). The bridge also sends this value on the MCU value row. EuControl’s **Preferences → Show fader values** setting controls its own touch overlay across applications. A shared preamp updates every strip using it. Repatching or changing tracking ends the current gesture. Remote preamps display **Hold**. Channel Mute, Solo, Select, metering and banking remain active. Phantom power remains controlled in dMix.

The Mac helper reads the Studio window using ScreenCaptureKit. It matches the connected desk and mixer, the active page, the highlighted destination row and its master-strip label. The supplied profile fits the current 1920 × 1055 point window. Minimized windows, different layouts, an unrecognized destination label, and unsupported pages put the bridge on **Hold**. If an established view observer stops reporting for 0.9 seconds, the bridge goes on **Hold** and launches a fresh observer. Controls pause as soon as the view is unconfirmed. The strip displays keep their previous labels for up to 350 ms before showing **Hold**. The mixer connection stays open. A confirmed view restores control from current desk state. After changing views, release and touch a fader again to begin a new gesture.

On this S3, **F1** selects Main, **F2** opens Aux 1, and **F3** selects the previous destination and **F4** selects the next within the active Aux, FX or Matrix page. The keys stop at the first and last destinations. The existing EuControl soft-key labels are **Prev Aux** and **Next Aux**. These shortcuts act on Studio’s visible navigation controls. Keep those controls uncovered when using the shortcuts. The observer continues to follow its own window when another app has focus.

### Meters and recovery

The S3 shows pre-fader input meters for the current Mixer A window. The bridge reads the dMix VU stream over a separate WebSocket and sends the peak seen over each 100 ms interval. Meter updates yield to pending control feedback.

On macOS, the bank launcher adds a **dMix** item to the menu bar. **Live** means the current assignment is ready for two-way control. **Read-only** means the S3 follows the desk. Click the item to see the confirmed destination and bank. **Syncing** appears during setup, **Hold** while Studio has no confirmed supported view, and **Reconnecting** between connection attempts. The item closes with the launcher.

The launcher saves the connection arguments, mode, most recently synchronized window and selected input after synchronization. On the Mac Studio, run `./run-follow-bank.sh` with no arguments to reopen that configuration. The file is `~/Library/Application Support/dMix Surface Bridge/connection.json`.

When the bridge loses its desk connection, it sends an Offline label if the MIDI ports are available. It retries after 0.5 seconds and backs off to five seconds during an extended outage. A fresh session verifies the allocation and rereads the desk before accepting gestures. Explicit shutdown with Ctrl-C stops the launcher. A mismatched allocation or firmware ends the session and prints the reason.

## Restore EuControl

For the December 8 test on the Mac Studio, group 1–4 originally read **Not Used**, as did the other seven groups. To restore the focus list, select **dMix Surface Diagnostic** in **EuControl Settings → Applications** and click **−**. To restore the port setup, set group 1–4 back to **Not Used** in MIDI Setup and apply. Close the diagnostic when finished.

## References

- [Avid EUCON Application Setup Guide, pages 13 and 25–26](https://resources.avid.com/SupportFiles/ProMixing/EUCON_Application_Setup_v2026.11.pdf#page=25)
- [Avid S3 Guide, Studio Mode](https://resources.avid.com/SupportFiles/ProMixing/Avid_S3_Guide_v2026.11.pdf#page=14)
- [MCU message reference](https://github.com/NicoG60/TouchMCU/blob/main/doc/mackie_control_protocol.md)
- [Ardour’s Mackie device and extender setup](https://manual.ardour.org/using-control-surfaces/devices-using-mackielogic-control-protocol/)
- [Hardware observations and test matrix](docs/hardware-capabilities.md)
