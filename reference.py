"""Seeded independent GIF cost oracle and Pillow playback tests. Run with python -I -B."""
import base64
import io
import itertools
import json
from pathlib import Path
import random
import struct
import subprocess

from PIL import Image

SEED = 0xF11B17E


def lzw_bytes(pixels, depth):
    """Parse into longest known byte strings. Count bits without packing any codes."""
    alphabet = {bytes([i]) for i in range(1 << depth)}
    known = alphabet.copy()
    bits = depth + 1  # initial clear
    phrase = b""
    for value in pixels:
        longer = phrase + bytes([value])
        if longer in known:
            phrase = longer
            continue
        # Two reserved codes. The decoder trails the encoder by one dictionary entry.
        bits += (len(known) + 1).bit_length()
        if len(known) < 4094:
            known.add(longer)
        else:
            bits += 12  # clear
            known = alphabet.copy()
        phrase = bytes([value])
    bits += (len(known) + 1).bit_length()  # final phrase
    bits += min(12, (len(known) + 2).bit_length())  # end of information
    return (bits + 7) // 8


def frame_size(pixels, depth):
    size = lzw_bytes(pixels, depth)
    return 8 + 10 + 1 + size + (size + 254) // 255 + 1


def table_sizes(count):
    reserved = 1 << max(2, count.bit_length())
    compact = 1 << max(1, (count - 1).bit_length())
    return {compact, reserved}


def choices(w, old, new, transparent, entries):
    """Return the cheapest encoded frame for each of the two rectangle sizes."""
    depth = max(2, entries.bit_length() - 1)

    def price(data):
        if transparent in data:
            if entries == transparent:
                unused = set(range(entries)).difference(data)
                if not unused:
                    return float("inf")
                slot = min(unused)
                data = [slot if c == transparent else c for c in data]
        return frame_size(data, depth)

    changed = [i for i, value in enumerate(new) if value != old[i]] or [0]
    left = min(i % w for i in changed)
    right = max(i % w for i in changed)
    rows = range(changed[0] // w, changed[-1] // w + 1)
    mask = [value if value != old[i] else transparent for i, value in enumerate(new)]
    full = min(price(data) for data in (new, mask))
    tight, holes, spans = [], [], []
    for y in rows:
        sub = slice(y * w + left, y * w + right + 1)
        tight.extend(new[sub])
        holes.extend(mask[sub])
        row = mask[sub]
        xs = [x for x, c in enumerate(row) if c != transparent]
        if xs:
            segment = slice(xs[0], xs[-1] + 1)
            row[segment] = new[sub][segment]
        spans.extend(row)
    cropped = min(price(data) for data in (tight, holes, spans))
    return [(len(tight), cropped), (len(new), full)]


def exhaustive(case, entries):
    """Try every disposal string at each possible area threshold, without a DP."""
    frames = case["frames"]
    n = len(frames)
    count = len(case["colors"])
    depth = max(2, entries.bit_length() - 1)
    fixed = 13 + 3 * entries + 19 + 1 + frame_size(frames[0], depth)
    if n == 1:
        return [{"area": 0, "bytes": fixed}]
    costs = {(i, j): choices(case["w"], frames[i], frames[j], count, entries)
             for j in range(1, n) for i in range(j)}
    caps = {0} | {a for pair in costs.values() for a, _ in pair}
    frontier = []
    for cap in sorted(caps):
        best = float("inf")
        for path in itertools.product((False, True), repeat=n - 2):
            total = fixed
            base = 0
            for j, restore in enumerate(path + (False,), start=1):
                total += min((size for area, size in costs[base, j]
                              if not restore or area <= cap), default=float("inf"))
                if not restore:
                    base = j
            best = min(best, total)
        if not frontier or best < frontier[-1]["bytes"]:
            frontier.append({"area": cap, "bytes": best})
    return frontier


def make_case(rng, w, h, count, frames, cap):
    colors = [f"#{rgb:06x}" for rgb in rng.sample(range(1 << 24), count)]
    delays = [rng.choice([2, 3, 10, 255, 256, 65535, rng.randint(2, 65535)])
              for _ in frames]
    return dict(w=w, h=h, frames=frames, colors=colors, cap=cap, delays=delays)


def small_cases(rng):
    for k in range(240):
        w, h = rng.randint(1, 15), rng.randint(1, 13)
        size = w * h
        count = rng.choice([2, 3, 4, 5, 7, 8, 15, 16, 31, 32, 63, 64, 127, 128, 254, 255])
        frames = [[rng.randrange(count) for _ in range(size)]]
        for _ in range(rng.randint(2, 9) - 1):
            frame = rng.choice([frames[-1], frames[0], rng.choice(frames)]).copy()
            mode = rng.randrange(6)
            if mode == 0:
                frame = [rng.randrange(count)] * size
            elif mode == 1:
                frame = [rng.randrange(count) for _ in range(size)]
            elif mode == 2:
                x, y = rng.randrange(w), rng.randrange(h)
                width, height = rng.randint(1, w - x), rng.randint(1, h - y)
                for row in range(y, y + height):
                    start = row * w + x
                    frame[start:start + width] = [rng.randrange(count)] * width
            elif mode != 3:
                for _ in range(rng.randint(1, 5)):
                    frame[rng.randrange(size)] = rng.randrange(count)
            frames.append(frame)
        cap = (0, 1, size, rng.randint(0, size))[k % 4]
        yield make_case(rng, w, h, count, frames, cap)


def edge_cases(rng):
    yield make_case(rng, 1, 1, 1, [[0]], 0)
    for w in (223, 224, 225):
        # Distinct symbols keep all codes at 9 bits and give 254/255/256 payload bytes.
        yield make_case(rng, w, 1, 255, [list(range(w))], 0)
    # A random source forces repeated dictionary clears in the independently costed GIF.
    background = [rng.randrange(255) for _ in range(128 * 128)]
    yield make_case(rng, 128, 128, 255, [background, background[::-1], background], 128**2)


    # A two-entry palette either borrows a slot for a sparse edit (only 0 drawn)
    # or benefits from paying for the larger table (both indices must be drawn).
    base = [rng.randrange(2) for _ in range(64**2)]
    base[0], base[-1] = 1, 1
    changed = base.copy()
    changed[0], changed[-1] = 0, 0
    yield make_case(rng, 64, 64, 2, [base, changed], 0)
    swapped = changed.copy()
    swapped[1], swapped[-2] = 1 - base[1], 1 - base[-2]
    swapped[2] = 1
    base2 = base.copy()
    base2[2] = 0
    yield make_case(rng, 64, 64, 2, [base2, swapped], 0)


def stress_cases(rng):
    for w, h, count, n in [(512, 512, 255, 3), (40, 40, 3, 120), (511, 17, 2, 7)]:
        base = [rng.randrange(count) for _ in range(w * h)]
        frames = []
        for i in range(n):
            frame = base.copy()
            if i % 2:
                for _ in range(1 + w * h // 10):
                    frame[rng.randrange(w * h)] = rng.randrange(count)
            frames.append(frame)
        case = make_case(rng, w, h, count, frames, w * h)
        case["delays"][:2] = [2, 65535]
        yield case


def inspect_stream(case, raw, counters):
    """Check the physical restore rectangle against the budget and GIF structure."""
    count = len(case["colors"])
    entries = 1 << ((raw[10] & 7) + 1)
    assert raw[:6] == b"GIF89a" and raw[10] & 128 and entries in table_sizes(count)
    assert raw[13:13 + count * 3] == b"".join(bytes.fromhex(c[1:]) for c in case["colors"])
    depth = max(2, entries.bit_length() - 1)
    offset = 13 + 3 * entries
    header = raw[:offset]
    if len(table_sizes(count)) > 1:
        counters["compact_wins" if entries == min(table_sizes(count)) else "reserved_wins"] += 1
    assert raw[offset:offset + 19] == b"\x21\xff\x0bNETSCAPE2.0\x03\x01\x00\x00\x00"
    offset += 19
    peak = 0
    for i, delay in enumerate(case["delays"]):
        assert raw[offset:offset + 3] == b"\x21\xf9\x04"
        flags, duration, trans, end = struct.unpack_from("<BHBB", raw, offset + 3)
        assert duration == delay and end == 0
        disposal = (flags >> 2) & 7
        assert disposal in (0, 1, 3)
        if flags & 1:
            assert trans == count if entries > count else trans < count
            counters["transparent_frames"] += 1
        offset += 8
        tag, x, y, w, h, packed, code = struct.unpack_from("<BHHHHBB", raw, offset)
        assert tag == 44 and packed == 0 and code == depth
        assert w and h and x + w <= case["w"] and y + h <= case["h"]
        if i == 0:
            assert (w, h) == (case["w"], case["h"]) and not flags & 1
        if disposal == 3:
            assert 0 < i < len(case["frames"]) - 1
            peak = max(peak, w * h)
            counters["restore_frames"] += 1
        start = offset
        offset += 11
        while raw[offset]:
            offset += 1 + raw[offset]
        offset += 1
        if flags & 1 and entries == count:
            # Open just this image at the origin, omitting its GCE. This exposes
            # the raw palette indices before Pillow composites with earlier images.
            dimensions = struct.pack("<HH", w, h)
            patch = (header[:6] + dimensions + header[10:] + b"," + bytes(4)
                     + raw[start + 5:offset] + b";")
            with Image.open(io.BytesIO(patch)) as image:
                used = set(image.tobytes())
            assert trans in used and set(range(trans)) <= used
            counters["reused_slots"] += 1
    assert raw[offset:] == b";" and peak <= case["cap"]
    return peak


def check(case, output, exact, counters):
    gif = base64.b64decode(output["gif"], validate=True)
    frontier = output["frontier"]
    if exact:
        sizes = table_sizes(len(case["colors"]))
        candidates = [(point["area"], point["bytes"]) for size in sizes
                      for point in exhaustive(case, size)]
        oracle = []
        for area, length in sorted(candidates):
            if not oracle or length < oracle[-1]["bytes"]:
                oracle.append({"area": area, "bytes": length})
        assert oracle == frontier, (oracle, frontier)
        counters["exhaustive_cases"] += 1
        paths = 2 ** max(0, len(case["frames"]) - 2)
        counters["disposal_paths"] += paths
        counters["table_path_pairs"] += len(sizes) * paths
    assert frontier[0]["area"] == 0
    assert all(a["area"] < b["area"] and a["bytes"] > b["bytes"]
               for a, b in zip(frontier, frontier[1:]))
    peak = inspect_stream(case, gif, counters)
    chosen = [point for point in frontier if point["area"] <= case["cap"]][-1]
    assert chosen == {"area": peak, "bytes": len(gif)}, (chosen, peak, len(gif))
    palette = [bytes.fromhex(c[1:]) for c in case["colors"]]
    rgba = [rgb + b"\xff" for rgb in palette]
    with Image.open(io.BytesIO(gif)) as im:
        assert im.size == (case["w"], case["h"]) and im.info["loop"] == 0
        assert im.n_frames == len(case["frames"])
        for i, frame in enumerate(case["frames"]):
            im.seek(i)
            assert im.info["duration"] == 10 * case["delays"][i]
            assert im.convert("RGB").tobytes() == b"".join(map(palette.__getitem__, frame)), i
            assert im.convert("RGBA").tobytes() == b"".join(map(rgba.__getitem__, frame)), i
            counters["decoded_frames"] += 1
            counters["decoded_pixels"] += len(frame)
    counters["tradeoff_cases"] += int(len(frontier) > 1)
    counters["frontier_points"] += len(frontier)


def main():
    if not __debug__:
        raise RuntimeError("Tests require Python assertions")
    rng = random.Random(SEED)
    cases = list(small_cases(rng))
    cases.extend(edge_cases(rng))
    exact_count = len(cases)
    cases.extend(stress_cases(rng))
    result = subprocess.run(["node", str(Path(__file__).with_name("batch.mjs"))],
                            input=json.dumps(cases), text=True, stdout=subprocess.PIPE,
                            check=True, timeout=180)
    outputs = json.loads(result.stdout)
    assert len(outputs) == len(cases)
    counters = dict(seed=SEED, cases=len(cases), exhaustive_cases=0, disposal_paths=0,
                    decoded_frames=0, decoded_pixels=0, restore_frames=0,
                    compact_wins=0, reserved_wins=0, reused_slots=0, table_path_pairs=0,
                    transparent_frames=0, tradeoff_cases=0, frontier_points=0)
    for index, (case, output) in enumerate(zip(cases, outputs)):
        try:
            check(case, output, index < exact_count, counters)
        except Exception as error:
            error.add_note(f"Seed {SEED}, case {index}")
            raise
    assert counters["reused_slots"] and counters["reserved_wins"]
    assert counters["restore_frames"] and counters["tradeoff_cases"]
    print(json.dumps(counters, sort_keys=True))


if __name__ == "__main__":
    main()
