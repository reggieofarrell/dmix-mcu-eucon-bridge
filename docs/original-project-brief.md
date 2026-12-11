# dMix Surface Bridge — Project Handoff

## 1. Project objective

Build a cross-platform software bridge that allows an Avid S3 control surface to operate a Violet Audio dMix 128 digital mixing console using Avid's existing EUCON-to-Mackie Control (MCU) translation layer.

I physically own both devices and have them available for interactive development and hardware testing.

The immediate objective is to establish a working proof of concept. The long-term objective is a reliable, fully bidirectional control surface integration suitable for professional live sound applications.

Do not attempt to reverse-engineer EUCON or pursue the native EUCON SDK at this stage. We specifically want to explore the Mackie Control approach first.

## 2. Available hardware and environment

- Avid S3 Ethernet control surface
- Violet Audio dMix 128 digital mixing console
- Apple Silicon MacBook Pro M4 Max with 128 GB RAM
- Mac Studio
- Dell OptiPlex 5270 touchscreen all-in-one PC running Windows 11
- Ethernet networking
- Ableton Live
- Pro Tools

Initial development will preferably take place on macOS, with eventual deployment to the Windows 11 machine at front of house.

The Dell computer also runs the dMix browser-based mixing interface. The bridge must eventually coexist with that interface without requiring constant application switching.

## 3. Proposed architecture

```text
Avid S3
    ↕
Ethernet / EUCON
    ↕
Avid EuControl
    ↕
EuCon MIDI Driver
    ↕
Mackie Control + Mackie Control XT
    ↕
dMix Surface Bridge
    ↕
WebSocket / OSC / REST
    ↕
Violet Audio dMix 128
```

The bridge should function as a Mackie Control host application from EuControl's perspective and as a remote control client from the dMix's perspective.

No audio should pass through the bridge.

The dMix must continue processing audio independently if the bridge crashes, disconnects, or is terminated.

## 4. Known technical information

### Avid EuControl

Avid provides built-in translation between EUCON hardware and Mackie Control through its EuCon MIDI Driver.

The November 2026 EUCON Application Setup Guide documents:

- Registration of third-party Mackie Control applications.
- Generic Mackie Control Appsets for applications without dedicated Appsets.
- Bidirectional virtual MIDI ports.
- Eight physical faders per MIDI port.
- Two MIDI ports required for the Avid S3's 16 faders.
- Mackie Control for the first eight faders.
- Mackie Control XT for the second eight faders.

Example port configuration:

| Port | Protocol | S3 faders |
|---|---|---|
| Euphonix EuMidi1 | Mackie Control | 1–8 |
| Euphonix EuMidi2 | Mackie Control XT | 9–16 |

Actual port names and assignments should be discovered dynamically.

Recent EuControl versions expose configuration through:

EuControl menu → MIDI Setup → Select Mackie Application

Older releases may use a separate EUCON Control Panel.

The S3 must be operating in Studio Mode.

A potentially important issue is how EuControl identifies the active application. We may need to package our bridge as a proper macOS application bundle or Windows executable for EuControl to recognize it.

Investigate EuControl's application locking capabilities so the S3 can continue controlling the bridge while the dMix web interface is in the foreground.

Do not assume this works until tested.

### Violet Audio dMix 128

Violet Audio publicly advertises the following control interfaces:

- REST API
- WebSocket
- OSC
- MIDI
- Integration examples in Python, C++, and Go

The manufacturer states that third-party controllers can access all mixer parameters.

However, we do not yet have a verified complete protocol specification, including endpoint addresses, message formats, authentication, parameter identifiers, and subscription mechanisms.

Prefer a documented, bidirectional, event-driven interface that exposes the complete mixer state.

WebSocket is the initial preference, but evaluate OSC and the console's native MIDI capabilities before making a final decision.

Investigate whether the dMix already implements MCU or another suitable control surface protocol that could simplify the bridge.

If official API documentation is insufficient:

1. Inspect the console's locally hosted web application.
2. Examine browser developer tools and network traffic.
3. Identify how the official mixer interface retrieves state and changes parameters.
4. Capture and document relevant WebSocket messages or HTTP requests.
5. Reproduce a minimal read-only request.
6. Perform a controlled write to a designated test channel.

Only interact with my locally owned hardware.

Do not invent API endpoints or message formats.

## 5. Reference documentation

### Avid

EUCON Application Setup Guide, November 2026:

https://resources.avid.com/SupportFiles/ProMixing/EUCON_Application_Setup_v2026.11.pdf

Pay particular attention to pages 13 and 25–26.

Avid S3 Guide:

https://resources.avid.com/SupportFiles/ProMixing/Avid_S3_Guide_v2026.11.pdf

EUCON Compatibility:

https://kb.avid.com/pkb/articles/en_US/Knowledge/EUCON-Compatibility

### Violet Audio

Manufacturer website:

https://violetaudio.com/

Documentation and FAQ:

https://violetaudio.com/documentation/pages/faq.html

### Mackie Control protocol

Community protocol reference:

https://github.com/NicoG60/TouchMCU/blob/main/doc/mackie_control_protocol.md

Ardour Mackie Control implementation:

https://github.com/Ardour/ardour/tree/master/libs/surfaces/mackie

Ardour documentation:

https://manual.ardour.org/using-control-surfaces/devices-using-mackielogic-control-protocol/

Research existing MCU implementations before implementing the protocol from scratch. Review licenses before incorporating third-party code.

## 6. Development philosophy

- Validate actual hardware behavior before committing to an architecture.
- Do not mistake standard MCU capabilities for confirmed EuControl capabilities.
- Distinguish documented behavior, observed behavior, and assumptions.
- Keep the initial implementation small.
- Avoid premature UI development and unnecessary abstractions.
- Prefer real hardware tests over speculation.
- Document protocol discoveries as they happen.
- Make the bridge extensible to other control surfaces in the future.
- Work incrementally with me, requesting physical hardware interaction when necessary.

## 7. Phase 0 — Environment discovery

Before building anything substantial:

- Identify the host operating system.
- Identify the installed EuControl version.
- Confirm the S3 is recognized by EuControl.
- Determine the dMix IP address and firmware version.
- Inspect available MIDI input and output ports.
- Determine whether EuControl's virtual MIDI ports are already present.
- Identify available development runtimes.
- Research whether EuControl requires a packaged application to recognize our bridge.
- Establish a safe console channel for testing.

If useful, establish a known-good baseline using Ableton Live configured in Mackie Control mode rather than native MIDI mapping.

Do not change existing DAW or EuControl configurations without explaining the changes and preserving a way to restore them.

## 8. Phase 1 — Mackie Control diagnostic application

Build a minimal utility capable of:

- Enumerating MIDI input and output devices.
- Opening explicitly selected bidirectional EuCon MIDI ports.
- Capturing raw MIDI messages.
- Displaying timestamps and hexadecimal message data.
- Decoding known MCU message types.
- Sending controlled MIDI test messages.
- Sending and receiving SysEx.
- Distinguishing the primary MCU port from the XT port.

Investigate and implement any initialization or handshake behavior required by EuControl.

### Physical hardware tests

Have me interact with the S3 and capture:

- Fader movement on all 16 channels
- Fader touch and release
- Mute buttons
- Solo buttons
- Select buttons
- Lower encoder rotation
- Lower encoder presses
- Upper encoder rotation
- Upper encoder presses
- Bank navigation
- Channel navigation
- Soft keys
- Function buttons
- Other available controls

Determine which controls are exposed through MCU translation and which are not.

### Outbound tests

Attempt to control:

- Individual motorized fader positions
- Mute LEDs
- Solo LEDs
- Select LEDs
- OLED channel names
- OLED parameter values
- Encoder LED indicators, if accessible
- Channel meters

Initially test the S3 independently of the dMix.

### Expected standard MCU messages

These are starting hypotheses based on conventional MCU implementations, not confirmed EuControl behavior:

| Function | Expected message |
|---|---|
| Fader position | 14-bit MIDI pitch bend |
| Fader touch | MIDI note messages |
| Channel buttons | MIDI note messages |
| Rotary encoders | Relative MIDI CC |
| Button LEDs | MIDI note messages |
| Channel display | SysEx |
| Metering | Channel pressure |

Verify device-specific SysEx headers, LCD offsets, initialization messages, encoder modes, and feedback behavior experimentally.

### Phase 1 deliverable

Create a hardware capability matrix identifying:

- Control or display
- Direction of communication
- MIDI port
- Observed message format
- Test procedure
- Confirmed working, unsupported, or untested status

Save representative raw MIDI captures for regression testing.

## 9. Phase 2 — dMix control protocol discovery

Develop a separate diagnostic client for the dMix.

Initially establish the ability to:

1. Connect to the console.
2. Retrieve mixer state.
3. Enumerate input channels.
4. Retrieve stable channel identifiers.
5. Retrieve channel names.
6. Retrieve channel fader values.
7. Subscribe to parameter changes, if supported.
8. Change a single explicitly selected test channel's fader value.
9. Observe changes made through the official dMix browser interface.

Investigate the representation of:

- Channel fader levels
- Negative infinity
- Unity gain
- Maximum gain
- Mute and solo states
- Pan
- Channel names
- Input gain
- Phantom power
- Channel meters
- Bus assignments
- Send levels
- DCAs or equivalent control groups
- Channel processing
- Mixer instances
- Scenes and snapshots

Determine whether channel identifiers remain stable through scene recalls and configuration changes.

Prefer event subscriptions over continuous polling.

Document everything discovered.

## 10. Phase 3 — First integrated proof of concept

Connect the two diagnostic implementations.

The first integrated milestone should demonstrate:

- Moving S3 fader 1 changes a designated dMix channel's volume.
- Changing that channel's volume in the dMix browser interface moves S3 fader 1.
- The channel's name appears on the S3 OLED.
- S3 fader movement does not create an uncontrolled feedback loop.
- Starting or restarting the bridge does not change the console's existing mix.

Once this is established, expand to all 16 physical faders.

Do not spend time developing advanced features until this basic bidirectional behavior has been demonstrated on the actual hardware.

## 11. Phase 4 — Minimum viable mixing surface

Implement:

- 16 bidirectional motorized faders
- Dynamic channel names
- Mute control and feedback
- Solo control and feedback
- Channel selection
- Pan control
- Bank left and right
- Individual channel navigation
- Fader touch awareness
- Channel metering, if available
- Automatic connection and reconnection
- Configuration persistence
- Connection status
- Diagnostic logging
- Safe startup and shutdown

Ensure that changes made by another dMix client are reflected on the S3.

The console must be the authoritative source of mixer state.

## 12. Phase 5 — Advanced live mixing functionality

Potential future functionality includes:

### Custom fader layers

Allow arbitrary assignments of dMix channels and parameters to the 16 physical faders.

Example layers:

- FOH inputs
- Drum channels
- Vocal channels
- Instruments
- Playback channels
- DCAs
- FX returns
- Monitor masters
- Output buses
- User-defined layouts

Allow channels to appear in multiple layers.

Support pinned channels, such as keeping the main LR master on fader 16 regardless of the selected layer.

### Sends on faders

Allow the physical faders to control sends to a selected destination:

- Individual IEM mixes
- Monitor wedges
- Reverb buses
- Delay buses
- Parallel processing buses

Clearly communicate the active layer and destination on the surface wherever possible.

### Channel processing

Explore encoder-based control of:

- Input gain
- High-pass filter
- Parametric EQ
- Compressor
- Gate
- Limiter
- Multiband compression
- FX parameters

The S3 has two rows of encoders. Determine how much of each row can actually be accessed through EuControl's MCU translation layer.

### FOH and monitor separation

The dMix may be configured with digitally split inputs and independent FOH and monitor processing paths.

The bridge must support explicit channel assignments that preserve this separation.

Avoid unintentionally modifying monitor channels when operating FOH layers.

### Touchscreen integration

Investigate whether selecting a channel on the S3 can select the corresponding channel in the official dMix web interface, and vice versa.

This is desirable but not required for the initial release.

### Additional functionality

- Scene recall with appropriate safeguards
- User-assignable function buttons
- Tap tempo
- FX mute groups
- Talkback
- Custom encoder mappings
- Multiple dMix devices
- Other Mackie-compatible control surfaces

## 13. Proposed software stack

My preference is TypeScript because it aligns with my existing development experience.

Evaluate:

- Node.js
- TypeScript
- RtMidi or suitable native MIDI bindings
- macOS CoreMIDI
- Windows MIDI compatibility
- Native WebSocket support
- OSC libraries
- Vitest
- Electron
- React
- Zustand

The diagnostic implementation may use Python, Rust, C++, or another language if that materially simplifies access to the EuCon MIDI driver.

Do not introduce Electron until we determine whether it is necessary for EuControl application recognition or for a configuration interface.

A minimal packaged application may be necessary earlier than expected to validate EuControl integration.

Prioritize predictable MIDI I/O and cross-platform driver compatibility over framework preferences.

## 14. Suggested architecture

Keep the control surface protocol, mixer protocol, and application state independent.

```text
src/
  core/
    mixer-state/
    parameter-mapping/
    synchronization/
    banking/
    layers/

  protocols/
    mcu/
    dmix/

  transports/
    midi/
    websocket/
    osc/

  diagnostics/

  configuration/

  app/

tests/
  unit/
  integration/
  fixtures/

docs/
  research/
  hardware-tests/
  protocols/
  architecture/
```

This structure is illustrative, not mandatory.

Design a mixer adapter interface so the MCU implementation does not depend directly on dMix-specific message formats.

Similarly, design a control surface adapter interface so the mixer implementation does not depend on Avid-specific behavior.

## 15. Fader mapping

Pay special attention to the mapping between physical fader position and dMix gain values.

Standard MCU provides a 14-bit position range from 0 to 16383.

Do not simply apply a linear conversion between the MIDI range and a decibel range.

We need to determine:

- The S3's actual physical fader response.
- How EuControl represents fader positions.
- How the dMix represents fader levels.
- The appropriate unity-gain position.
- Behavior near negative infinity.
- Maximum gain.
- Quantization and round-trip accuracy.

The physical unity-gain marking should correspond to 0 dB on the console.

Use a configurable, invertible mapping and verify it against the actual hardware.

Include unit tests covering endpoints, unity gain, monotonicity, and round-trip conversion.

## 16. Live sound reliability requirements

This software is intended for professional live sound, so predictable failure behavior matters more than feature count.

### State synchronization

- Treat dMix state as authoritative.
- Read console state before initializing surface feedback.
- Never overwrite console state with stale cached values.
- Prevent feedback loops.
- Suppress redundant updates.
- Handle concurrent changes from multiple control clients.
- Track touched faders.
- Avoid fighting the operator with motor updates during a gesture.
- Reconcile actual console state when the fader is released.
- Coalesce high-frequency updates where appropriate.

### Layer changes

- Prevent stale fader events from modifying newly assigned channels.
- Safely handle bank changes while faders are touched.
- Update labels, faders, and LEDs consistently.
- Prevent delayed messages from targeting incorrect channels.
- Reject writes when channel assignments are ambiguous.

### Connectivity

- Detect MIDI and network disconnections.
- Automatically reconnect where possible.
- Perform a full state refresh after reconnecting.
- Do not replay stale queued mixer commands.
- Never reset console levels on connection.
- Handle mixer restarts and scene recalls.
- Provide visible connection status.

### Safety

- Start in read-only or disarmed mode until synchronization is complete.
- Use a designated test channel during development.
- Do not change phantom power, preamp gain, output routing, or scenes during initial testing.
- Do not perform firmware updates automatically.
- Do not send bulk initialization commands that alter mixer settings.
- Ensure the console remains fully functional if the bridge stops running.

### Performance

- Prioritize fader and button responsiveness.
- Keep meter traffic separate from critical control traffic.
- Use bounded queues.
- Avoid excessive polling.
- Avoid blocking the application event loop.
- Measure control response latency.
- Record reconnect behavior and dropped messages.

The bridge must not introduce additional audio processing latency because it is outside the audio signal path.

## 17. Testing strategy

Implement automated tests for:

- MCU message encoding and decoding
- MIDI pitch bend conversion
- SysEx message construction
- Channel and bank mapping
- Fader scaling
- State synchronization
- Feedback suppression
- Fader touch handling
- Reconnection
- Stale message rejection
- Layer transitions
- Invalid mixer messages

Develop mock MIDI and mixer transports so most application logic can be tested without physical hardware.

Keep hardware-derived message fixtures.

Maintain a separate hardware integration checklist.

Never claim that a hardware feature works based solely on mock tests.

## 18. Project documentation

Maintain:

- `README.md` — project overview, setup, and usage
- `AGENTS.md` — development instructions and constraints
- `docs/architecture.md` — architectural decisions
- `docs/protocols/mcu.md` — observed Mackie Control behavior
- `docs/protocols/dmix.md` — verified dMix API behavior
- `docs/hardware-capabilities.md` — S3 compatibility matrix
- `docs/hardware-testing.md` — reproducible hardware test procedures
- `docs/roadmap.md` — implementation milestones

Keep documentation concise and update it as discoveries are made.

Record important architectural decisions and the evidence supporting them.

## 19. Initial acceptance criteria

The proof of concept is successful when the following are physically demonstrated:

- [ ] EuControl recognizes our application.
- [ ] Our application can receive MIDI from the S3.
- [ ] Our application can send MIDI back to the S3.
- [ ] Both eight-channel MIDI port groups are accessible.
- [ ] We can move an S3 motorized fader programmatically.
- [ ] We can display a custom channel name on the S3.
- [ ] We can read a dMix channel's current fader level.
- [ ] We can change a designated dMix channel's fader level.
- [ ] Physical S3 movement changes that dMix channel.
- [ ] Browser-based dMix changes move the S3 fader.
- [ ] Restarting the bridge does not alter the mix.
- [ ] The dMix continues processing audio when the bridge exits.

## 20. Instructions for the first Codex session

Begin with research and environment discovery.

Inspect the local machine for installed EuControl components, MIDI drivers, existing MIDI ports, available runtimes, and relevant development libraries.

Read the referenced Avid documentation and investigate how to register a custom Mackie Control application.

Then propose and implement the smallest practical diagnostic application that establishes communication with the S3.

Work with me interactively to test the hardware.

Once we have confirmed bidirectional S3 communication, proceed to dMix protocol discovery and the integrated single-fader proof of concept.

Do not scaffold the entire production application yet.

Do not make unsupported assumptions about either device.

Our immediate goal is to make one physical fader control one real dMix channel bidirectionally. Everything else builds on that.
