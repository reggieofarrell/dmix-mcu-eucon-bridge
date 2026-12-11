# dMix protocol on the Mac Studio network

On December 8, 2026, the dMix returned firmware 2.0.4, 128 input name keys and 128 input level keys. Its web setup reports a split allocation with 64 inputs on Mixer A and 64 on Mixer B.

The bridge subscribes to the console’s authoritative state through Violet Simple Key Protocol (VSKP) on TCP port 1703. For writes it opens the same Socket.IO transport as the mixer browser, using a normal session for the configured PIN-free mixer profile. The startup INIT reply verifies firmware, split allocation and target input. Firmware 2.0.4 returns the fader in native dB. The conversion matches the console UI’s fader law and the measured VSKP values below.

## Test input

The target is input index 63 (Mixer A input 64). The live desk returned an empty name and source, an empty link, linkedLR=0, and −200 dB (normalized 0). The mixer metadata reports a native fader range of −200 to +10 dB. The diagnostic label for an empty channel name is “A In64.”

| Operation | VSKP line | Observed result |
|---|---|---|
| Read firmware | `?version.fw` | `version.fw=2.0.4` |
| Read level | `?i.63.mix` | `i.63.mix=-200` at baseline |
| Subscribe to position | `+%i.63.mix` | Immediate current normalized position |
| Set test level | `i.63.mix=-60` | Native subscription reported −60, normalized query returned 0.0588235294 |
| Restore baseline | `i.63.mix=-200` | Native subscription and independent query returned −200 |

Channel indices are allocation-dependent. The prototype checks the desk allocation identity and the test input’s patch/link state. Its default-name display uses the physical input assignment when the desk name is empty. Persistent identity across reallocation and scene recalls requires separate testing.

## Launch the prototype

Keep the registered diagnostic running as EuControl’s Mackie application. Run `./run-one-fader.sh HOST ALLOCATION_ID "Euphonix MIDI Euphonix Port 1" S3_UNITY follow` from the project directory. Use the allocation identity from the desk’s web setup and the captured MIDI position at the printed unity mark. Requires macOS, Xcode command-line tools and Node with TypeScript type stripping (tested on Node 24).

To reproduce the read-only session on the tested allocation:

```sh
./run-one-fader.sh 192.168.1.170 \
  "${DMIX_ALLOCATION_ID:?set this from the target desk /api/setup}" \
  "Euphonix MIDI Euphonix Port 1" 14080 follow
```

**follow** drives the S3 from the console. **one-gesture** enables one physical gesture, then resumes following. **live** accepts repeated gestures on the test input. Live mode covers the full −200 to +10 dB range on this explicitly selected unpatched input. One-gesture mode retains its −60 dB ceiling. To run either, replace the final argument in the example. Closing the process ends the session. A fresh process reads the desk again.

Each physical position goes straight to the WebSocket when the previous write has been confirmed through VSKP. While waiting, the bridge keeps only the latest position. The final target survives release. Motor feedback pauses during touch, then follows the authoritative level. A missing confirmation disarms the session. Set `DMIX_TIMING=1` before launch to record monotonic nanosecond timestamps for MIDI input, desk writes, independent desk notifications and successful CoreMIDI motor sends.

The Mac Studio calibration on December 8 measured S3 unity at **14304**. Starting the one-gesture bridge with that calibration produced a surface position of zero and the label “A In64.” A separate VSKP subscription was active before launch. It received only the initial −200 dB value, and a fresh query after launch also returned −200 dB.

The conversion uses the desk’s normalized fader law with linear interpolation between measured S3 travel points. The current Mac Studio profile uses the marked strip 1 pass below. The earlier 14304-unity profile retains its −20 dB point at 6160. All other unity calibrations use the endpoints and their supplied unity mark. `node --test tests/scale.test.ts` checks endpoints, unity, monotonicity and inversion.

| S3 marking | Captured MIDI position |
| --- | ---: |
| Bottom | 0 |
| −60 | 656 |
| −40 | 2656 |
| −30 | 3984 |
| −20 | 6240 |
| −10 | 10064 |
| −5 | 12080 |
| 0 | 14080 |
| +6 | 16368 |
| +10 | 16368 |

The operator reported further mechanical travel above +10. Movement after the +6 marker continued to report the maximum MCU position. The shared endpoint maps to the dMix maximum of +10 dB. Above unity the bridge interpolates to that endpoint. The capture cannot establish independent motor positions for the upper two marks.

## Full-travel latency on real hardware

The operator swept S3 fader 1 through unity and the desk confirmed +10 dB at full travel. The operator then moved Mixer A input 64 in the official browser and confirmed that both faders tracked as expected. An independent level query returned −200 dB at the end.

| Measurement on the wired Mac Studio | Updates | Median | 95th percentile | Maximum |
|---|---:|---:|---:|---:|
| Physical S3 gesture, from bridge MIDI input to independent dMix state confirmation | 477 | 2.12 ms | 3.34 ms | 40.30 ms |
| Separate timed client using the browser protocol, from send to successful S3 CoreMIDI motor command | 48 | 2.53 ms | 3.95 ms | 4.35 ms |

The reverse benchmark used consecutive distinct levels 16 ms apart. It measured the command path through the desk and back to the surface driver. Screen refresh and mechanical motor travel were assessed by the operator. The slowest forward sample spent 0.41 ms in the bridge before send and 39.90 ms waiting for desk readback. [Matched event timestamps](../tests/fixtures/fast-fader-latency.log).

## First physical gesture on the earlier VSKP writer

The operator moved S3 strip 1 with the one-gesture bridge armed. The bridge issued 14 coalesced writes over 408 ms. A separate dMix subscription reported the initial −200 dB level, 13 intermediate levels and the final −60 dB ceiling. Its final event reached the observer 1.90 seconds after the bridge issued its last write. This measures observed state delivery; audio response timing was not measured. At release the bridge queried current console state and issued a single motor update to position 1100. [Session capture](../tests/fixtures/s3-to-dmix-input64.log).

## Browser return and restart

The operator pulled the same input down in the official dMix browser. Ten motor position updates followed, ending at zero. The operator saw the S3 fader reach the bottom. A separate desk connection verified −200 dB. For the restart check the test input was briefly set to −60 dB and named BRG 64. Separate queries with the bridge stopped and again after it reconnected returned both settings intact. [Hardware capture](../tests/fixtures/dmix-to-s3-and-restart.log).

At the end of the session the test input was restored to its original empty name and −200 dB level. A separate query confirmed both after bridge shutdown. The restart test verified console parameter retention. Audio continuity through shutdown was not monitored.

## Input meter stream

On firmware 2.0.4, the browser requests metering with the Socket.IO message `vurta`. VU messages carry Base64 byte arrays in `data["in.pre"]` and `data["in.post"]`. Both had 128 entries on the tested split allocation. Mixer A input 1 uses index zero. The control connection requests `novurta`, while a separate worker reads the meter connection. The bridge takes the largest pre-fader byte in each 100 ms interval, maps it to an MCU meter segment and routes the current 16 channels to the two surface ports. The approximate level mapping awaits calibration with a known source. [MCU meter encoding](https://github.com/NicoG60/TouchMCU/blob/main/doc/mackie_control_protocol.md#metering).

## Mixer A aux send readback

The tested split allocation assigns 12 auxes to each mixer. Mixer A returned empty names for its 12 auxes. On Aux 1, individual VSKP queries returned send levels for all 64 Mixer A inputs. For Mixer A input 64, the desk returned `i.63.aux.0.value=-200`, `i.63.aux.0.mute=0` and `i.63.aux.0.post=0`. Subscribing to `+i.63.aux.0.value` immediately returned the current value. An isolated live bridge with simulated MIDI on inputs 49–64 changed only unpatched input 64’s Aux 1 send. Surface position 1100 produced −60.00299304 dB. An independent write of −48 dB returned motor position 2440 on strip 16. The send was restored to −200 dB. All 128 queried Aux 1 send values and all 320 monitored Mixer A fields matched their starting values.
