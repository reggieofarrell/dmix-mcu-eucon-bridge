# Native MCU bench captures

All captures here are from the Mac S3 investigation on December 10, 2026. The [native journal](../../native-mcu.md) records the gesture, page, physical observation and routing for each run. The custom bridge’s earlier evidence lives in [test fixtures](../../../tests/fixtures/).

| Measurement | Files |
|---|---|
| Main CH 63 feedback and physical input | [Desk](desk.log), [XT output](xt.log), [S3 gestures](s3-gesture.log) |
| Main CH 50, mute and channel selection | [CH 50 levels](ch50.log), [CH 50 and 63 mute](mute50-63.log), [selection broadcasts](native-select.log) |
| Pan feedback | [Desk pan](pan50-63.log), [XT output](pan-xt.log) |
| Aux sends | [Desk CH 50](ch50-aux1.log), [primary MIDI output](send-primary.log) |
| FX 1 sends | [Desk CH 50](ch50-fx1.log), [primary MIDI output](fx-primary.log) |
| Matrix 1 source 2 | [Initial read](mtx1-source2.log), [controlled Studio move on desk](mtx-studio-desk.log), [primary MIDI output](mtx-primary.log) |

Strip numbers are physical. Desk parameter indices are zero-based. For example, `i.49` denotes input 50, and `xi.1.mtx.0.value` is Matrix source 2 feeding Matrix 1. The desk uses −200 dB for the fader floor. The Matrix initial capture ended before the operator’s observation could be correlated. The later paired traces show the Studio edit and the motor update on destination recall.

The MIDI receivers recorded selected message types for the trial. Silence in one of these files should be interpreted against the receiver used and a known positive event such as bank recall. Operator-confirmed observations such as the physical strip-15 meter response are recorded in the journal.
