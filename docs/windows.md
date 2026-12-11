# S3 bridge on Windows 11 x64

## First hardware check

Extract the entire kit on the Dell. In EuControl Settings on the Dell, confirm that **My Surfaces** contains the S3. From the EuControl system tray menu, open **MIDI Setup**. Use **Select Mackie Application** on an available port group and browse to the extracted `.build\midi-pipe.exe`. Note the group's port range, then use **Apply and Restart** if you changed the assignment. Open **Check S3 Ports.cmd** after EuControl reconnects. [Avid EUCON Application Setup Guide, Mackie Control](https://resources.avid.com/SupportFiles/ProMixing/EUCON_Application_Setup_v2026.11.pdf#page=25) This diagnostic uses the Windows multimedia MIDI API. It reads surface gestures and works without Node.js or a dMix connection.

1. The current diagnostic prints `dMix S3 Port Check v3` before it lists the ports. Choose the IN number for the primary MCU port, then the IN number for its extender (XT). Both must be from the EuControl group assigned to the S3.
2. After the terminal prints `ready`, click **dMix S3 Port Check** to give the registered executable focus. Press Select on physical strip 1, then strip 16. The expected lines are `select 1` and `select 16`.
3. Touch, move and release strip 16. Look for `down 16`, `position 16` with changing values, and `up 16`. Close the port check window to finish.

The port check window counts incoming MIDI channel messages separately for each port. The terminal also prints raw bytes before decoding them. If counts stay at zero, check the claimed workstation, Mackie application assignment and selected inputs. If counts rise without a Select line, keep the raw bytes from a single Select press and release.

If the EuControl ports do not appear, keep the port list for diagnosis. You can also list endpoints with `.build\midi-pipe.exe --list`.

## Manual bank connection

The kit includes the bridge code for a manual 16-strip bank. This part uses Node.js 24 with built-in TypeScript support. From PowerShell in the extracted folder, set the two variables to the exact names from the port list. When input and output names differ, use `input name|output name` for that pair.

```powershell
$primary = 'Primary port name'
$extender = 'Extender port name'
$desk = '192.168.1.170'
$setup = Invoke-RestMethod "http://$desk/api/setup"
node run-bank.ts $desk $setup.allocIdentity 1 $primary $extender 14080 follow off main
```

This follows Mixer A inputs 1–16 and sends their motor positions, labels and lights to the S3. Close the standalone input diagnostic first. Use Ctrl+C to stop. The normal launcher saves its configuration under the Windows user's AppData folder.

The Windows executable was cross-compiled on macOS. The shared MCU messages were replayed on two virtual ports. The Dell passed physical Select, OLED and motor checks on both ports and a live fader write to the desk. The Windows reader can follow foreground mixer pages. The physical S3 also recalled the Dell’s eight-strip View 1 and restored the standard bank when the operator left it.

## Channel selection with Live dMix in front

On the Dell, assign **dMix Studio.exe** to ports **1–4** under **EuControl → MIDI Setup → Select Mackie Application** and apply the change. In Studio’s **Live dMix** tab, open **Settings → UI → Sync Domain** and select **A**. Use the matching domain in the bridge configuration. For the live Main bank in the example above, the last three arguments are `live A main`. Live mode enables surface writes, including fader moves.

With Studio in front and the bank on inputs 49–64, pressing Select under **A In64** selected input 64 in Studio. If the S3 label and Select light respond but Studio’s selected channel stays put, check Sync Domain in the Dell’s Live dMix tab.

## Continuous Windows page following

Run **Build Studio Reader.cmd** once in the extracted kit. On the same Windows desktop as Studio, use the manual bank command above with the last three arguments changed to `follow A studio`. In this mode the S3 displays the desk state while Live dMix is in front. The reader stays open until the launcher exits. Switching to another application or an unrecognized page puts the bank on Hold. A recognized page restores it.

The reader has been measured with a 1920 × 1037 Studio client area on the Dell. It follows Main, Gain, Aux, FX and Matrix pages using the selected Mixer A input bank or the 12 matrix sources. For two-way control, use the same command with `live A studio`. On the configured Dell, close the **S3 Studio Follow** console and open **Start Studio Live.cmd** in the dMix Surface Bridge folder on TM30. Bring **Live dMix** to the front. The live launcher starts on inputs 49–64. Wait for the strip labels to show the destination before moving a fader. On Main it controls the input level. On Aux it controls that input’s send. Moving the on-screen fader updates the S3 motor. If you change pages while touching a fader, release it and touch it again to control the new destination.

Live page recognition requires the configured desk’s IPv4 address in the connection header, the measured Mixer A selector, and the standard channel order. An unrecognized header or page puts the bank on Hold. Each dMix Studio instance has its own six custom Views. The configured Dell live launcher also follows numbered Views with the settings reader described below. The original **Start Studio Follow.cmd** remains available for read-only operation.

If all strips keep showing **Hold** after you return to Main, check that the **S3 Studio Live** console is still open. The S3 can keep displaying its last labels after the bridge exits. If the console closed, reopen **Start Studio Live.cmd**, leave it running, and bring the **Live dMix** tab to the front. The separate **Check View Labels.exe** utility only records labels.

## After an S3 power cycle

On the Dell, the bridge stayed connected to dMix when the S3 powered off. When the S3 returned, the operator reconnected it in EuControl. If the S3 appears as available under **EuControl Settings → Surfaces → All Surfaces**, select it and click **Add**. Return focus to the registered application (Port Check during diagnostics or dMix Studio for mixing). The existing bridge received Select and the operator confirmed the channel label and Select light. If EuControl cannot discover the S3, Avid documents **Restart EUCON Applications** in the tray menu. [Avid S3 Guide, power-up and recovery](https://resources.avid.com/SupportFiles/ProMixing/Avid_S3_Guide_v2026.11.pdf#page=28)

## Custom Views on the Dell

With **Channel Detail** open in Live dMix, the S3 follows the Main levels for its current bank or custom View. This also applies while editing a single channel’s processing or sends. Opening a mixer-wide sends-on-faders page follows that bus instead.

On the Dell desktop, **Start Studio Live.cmd** follows the active layout in two-way mode. **Start Studio Views.cmd** runs the same mapping as a read-only surface check. Run one S3 launcher at a time. Bring Live dMix to the front, select Mixer A and recall a numbered View. The reader matches the highlighted button to that Studio session’s saved channel IDs and includes linked partners in strip order. Edits to the selected View also update the S3. After finishing Assign, allow the OLED labels to update before using a reassigned strip. On the Dell, adding and removing input 5 updated strip 5 automatically within about three seconds of returning to the mixer. Leaving the View restores the standard bank. An unconfirmed View puts the surface on Hold.

From an extracted kit, use the normal Studio launcher arguments with `--studio-views` before the connection arguments and `live A studio` at the end for two-way operation, or `follow A studio` for read-only operation. The Windows reader supports the measured Dell layout with the right-hand View buttons visible. Its settings helper uses the current Windows user's dMix Studio profile.
