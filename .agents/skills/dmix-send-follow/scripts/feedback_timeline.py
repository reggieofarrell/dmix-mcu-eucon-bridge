"""Compare an existing desk subscription with one native MCU output capture."""
import argparse
from decimal import Decimal
from pathlib import Path
import re
import sys


def matching_events(path, pattern, source):
    events = []
    with path.open(encoding="utf-8") as capture:
        for line in capture:
            match = pattern.fullmatch(line.rstrip("\r\n"))
            if match:
                timestamp, message = match.groups()
                events.append((Decimal(timestamp), source, message))
    return events


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("desk", type=Path, help="timestamped desk key=value log")
    parser.add_argument("midi", type=Path, help="motor output log from the same run and clock")
    parser.add_argument("key", help="exact desk parameter, e.g. xi.1.mtx.0.value")
    parser.add_argument("strip", type=int, choices=range(1, 9), help="strip within this MIDI port")
    args = parser.parse_args()

    stamp = r"(\d+(?:\.\d+)?)\s+"
    desk_pattern = re.compile(stamp + "(" + re.escape(args.key) + r"=.*)")
    status = f"E{args.strip - 1:X}"
    midi_pattern = re.compile(stamp + rf"({status} [0-9A-F]{{2}} [0-9A-F]{{2}} position \d+)", re.I)
    try:
        desk = matching_events(args.desk, desk_pattern, "desk")
        midi = matching_events(args.midi, midi_pattern, "MIDI")
    except (OSError, UnicodeError) as exc:
        parser.exit(2, f"Cannot read capture: {exc}\n")

    for timestamp, source, message in sorted(desk + midi, key=lambda event: event[0]):
        print(f"{timestamp}  {source}  {message}")
    print(f"Matched {len(desk)} desk samples and {len(midi)} motor commands.", file=sys.stderr)
    if not desk or not midi:
        print("Incomplete comparison. Check the key, local strip, receiver and recording window.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
