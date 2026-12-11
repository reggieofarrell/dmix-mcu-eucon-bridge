---
name: dmix-send-follow
description: Diagnose dMix sends-on-faders destination mismatches and stale motor feedback between Live dMix Studio, Fader Control and an Avid surface. Use for Aux, FX or Matrix routing, or when evaluating a coordinate-independent handoff.
---

## Establish what failed

Use the [native results](../../../docs/HANDOFF.md) to distinguish three questions. Which destination did Studio select? Which destination did Fader Control assign? Did a changed desk value produce a new motor message? Each has a separate test.

1. **Page following, no fader movement.** Record the paired Studio instance, mixer, bank, Sync Domain and Follow Me. In Studio visit two independent destinations, then Main. On the tested rig Aux 1/2 are linked, so use Aux 3 and FX 1 (Reverb). Read Fader Control’s assigned destination after each change. Seeing the same input name on both screens is insufficient. If destinations differ, stop the physical write test there. Record the mismatch and return both apps to the agreed starting assignment.
2. **Write targeting.** Once the assignments agree and a live test is in scope, use one known idle channel with its baseline recorded. Observe the actual desk parameter and a plausible unintended target such as the same channel’s Main level. A Studio input number is one-based, the desk index zero-based, and FX slots depend on allocation. See [send-route.ts](../../../send-route.ts). **On Fader Control 2.0.1 the Matrix input handler has already produced an ordinary Main input write offline.** Use Studio or an offline recorder for that case. Repeating the gesture on a live channel could change the mix.
3. **Motor refresh.** Make one measured edit from Studio, keeping fingers off the surface. Record the native readout and outgoing MIDI during that edit. Then reselect the same destination via another page and observe again. A position only on recall establishes that the value reached Fader Control and the output can carry the position. Record the delayed refresh separately from the original change. Restore the measured baseline and any temporary MIDI routing.
4. **Transition testing.** Once a candidate fix passes offline, verify Aux 3 → Reverb → Main in an authorized session. Include a held fader crossing the page change. Look for a stale write to the prior or newly assigned destination before release and fresh touch. Treat a wrong-target write as a reason to end that live run.

## Read a saved run offline

From the repo root, run this one-line example with Python 3. On Windows the interpreter can be invoked as `py -3`.

```sh
python3 .agents/skills/dmix-send-follow/scripts/feedback_timeline.py docs/evidence/native-mcu/mtx-studio-desk.log docs/evidence/native-mcu/mtx-primary.log xi.1.mtx.0.value 2
```

The helper interleaves recorded desk samples for the exact key and outgoing motor commands for a **port-local strip 1–8**. Supply two logs from the same run and clock. On S3, physical strip 15 is local strip 7 on XT. For the Matrix sample, find the desk rise to about −32.34 dB and the later MIDI position 5037. The [test journal](../../../docs/native-mcu.md) identifies the intervening page recall. Time separation alone cannot identify its cause. Missing samples leave a question open. Check which messages the receiver records in the [capture index](../../../docs/evidence/native-mcu/README.md).

## Evaluate a proposed fix

A helper needs two demonstrated interfaces: a way to read the paired Studio instance’s exact destination, and a way to assign that destination in Fader Control. Try documented commands, app settings and observable structured events first. Channel selection, numbered View membership, and send destination are three different states. A MIDI-only proxy needs evidence it can observe the missing state or message. Fixed screen coordinates would reintroduce the zoom failure. Document which interface is proven on each OS before committing to an architecture.
