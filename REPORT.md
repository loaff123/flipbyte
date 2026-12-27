# Measuring GIF patches under a restore limit

## Why measure bytes

Consider two binary rows, 10101101 followed by 11101100. Writing both in full takes 87 bytes. Cropping to the changes takes 88. Cutting pixels can change the LZW phrase sequence and its code widths. A transparent mask can help on a noisy background and break a repeated run elsewhere.

The [ImageMagick animation guide](https://usage.imagemagick.org/anim_opt/) describes cases where optimising transparency increases size. The [gifsicle manual](https://www.mankier.com/1/gifsicle) describes several optimisation levels and the possibility of growth. [GIF89a](https://techheap.packetizer.com/compression/graphics/gif89a.html) defines the graphic control extension, transparency, previous-image disposal, data sub-blocks and variable-width coding. This project asks a narrower question. For pixel artists already working with opaque, indexed frames, what is the smallest encoding among a fixed set of choices at each limit on restore area? The need for such a slider is a design hypothesis. We did not run an artist usability study.

## Encoding contract

All target frames are opaque. They use one ordered palette and equal dimensions. Every target has one image descriptor and an explicit delay, including identical consecutive frames. A full opaque first image makes subsequent loop starts independent of the previous cycle. The last image is retained. The stream uses the Netscape infinite-loop extension. We model disposal 1 (keep) and 3 (restore previous). A player may implement disposal 3 with a full canvas copy. The limit applies only to the area of the largest descriptor with disposal 3, in pixels. Setting zero excludes that method entirely.

Given a base and target, find the smallest axis-aligned box containing all differences. Use a one-pixel origin box if nothing changed. Compare five recipes.

| Mode | Descriptor | Pixels skipped with transparency |
|---|---|---|
| full | Whole target | None |
| crop | Difference box | None |
| mask | Difference box | All unchanged pixels |
| span | Difference box | Pixels outside the first and last changes on each row, including wholly unchanged rows |
| wide | Whole target | All unchanged pixels |

The first image always uses full. A duplicated wide recipe is omitted when the box covers the canvas. Every changed pixel is written. Transparency leaves the base untouched. A frame's display therefore equals the target. After its delay, keeping leaves that target available. Restoring the patch recovers the earlier base because the rest never changed.

### Compact palettes

For C colours the reserved table uses the smallest power of two at least C+1, with a minimum of four entries. A second pass tries the smallest power of two at least C, with a minimum of two entries. These passes coincide for many colour counts. The GIF LZW minimum code size is the larger of two and log2(table entries). The table is fixed for a whole clip.

A virtual skip symbol is distinct from every input index. If the active table is full, a transparent patch borrows the lowest index unused in its opaque writes. If every index is written and a skip is needed, this candidate is infeasible. When no pixel is skipped the transparency flag stays off. Replacing the virtual symbol by an unused index is a one-to-one relabelling of the symbols that occur. It leaves the longest-prefix matches and code counts unchanged. The writer substitutes the actual index before emitting codes. The independent counter uses the substituted bytes directly.

The distinction matters for sparse changes to a binary image. Erase two bright dots and an unused index can describe the pixels between them. If the same patch must both add and erase dots, there may be no spare index. The larger table can then win despite its overhead. Both cases are explicit fixtures in reference.py.

### Counting and selecting

The preamble and trailer cost 33 + 3 × table entries bytes. A frame with B packed LZW bytes costs 20 + B + ceil(B/255), including the control extension, image descriptor, minimum code size, sub-block lengths and terminator. The writer begins with Clear, grows codes up to 12 bits, clears on a miss at capacity, and finishes with the last phrase and End. The decoder trails dictionary insertion by one code. The implementation advances width after emitting the code that closes this gap. It counts without keeping all encoded candidates, then emits only selected ones into a preallocated array. The writer verifies the length of every frame and the complete stream.

At a fixed restore limit, a state after frame i holds the index j of the most recent retained target. Its value is the lexicographically smallest (total bytes, peak area) for that base. From j, a keep transition to i+1 uses the cheapest legal patch. A restore transition back to j requires the patch area to fit. There are only two rectangle sizes per pair. Equal costs prefer smaller rectangles. For the same base, future options are identical. Adding identical costs and taking the maximum with the next restore area preserve dominance. Induction therefore permits discarding every inferior prefix. A backpointer at each keep records the preceding base. All intervening frames must restore that base.

Compare the best terminal paths across both table sizes. If the winner has peak A and size S, it is feasible down to limit A, and no smaller file can appear by tightening the constraint. Resolve at A−1 until reaching zero. Reversing the resulting list gives the complete nondominated frontier. No enumeration of arbitrary transparent subsets, disposal 2, extra helper frames, palette permutations, local tables or alternative dictionary reset schedules is claimed.

For N frames of P pixels, candidate measurement takes O(N²P) expected work with a bounded dictionary. Each subsequent path search takes O(N²). With K frontier points the work is O(N²(P+K)). Working storage includes O(NP) source pixels, O(N²) candidate records and one patch at a time, plus the exported stream and browser copies. Full frames are measured once per target and table. The web worker retains the costs while the user adjusts timing or selects another area.

## Reproduction and checks

Run the [commands](README.md) in a clean checkout. Node uses no third-party runtime packages. The [version record](runtime.lock) identifies the tested tools. Source and static archives use explicit allowlists. Only first-party artwork, code and the MIT licence are served. No analytics or remote dependencies are used. The browser decodes PNG through its canvas. Colour profiles can affect that step. File contents stay on the device.

| Check | Gate and observation |
|---|---|
| Independent optimiser | Minimum 150 exhaustive cases. Python matched all 247 small frontiers over 11,344 table and disposal combinations. Its separate LZW parser stores byte strings and counts bit widths. |
| Playback | Minimum 200 clips. Pillow checked every RGB and RGBA pixel, loop and delay over 250 clips, 1,499 frames and 1,180,021 pixels. Three stress clips skipped exhaustive path enumeration. |
| Edge cases | One-frame clips, repeated frames, two-colour slot reuse, all indices needed, 255 colours, dictionary clears, 254/255/256-byte sub-block boundaries, delay 2 and 65,535. Observed 176 borrowed transparent slots. |
| Negative controls | [A one-bit palette change](evidence/rejected.json) preserves length but fails CLI replay. Invalid indices, oversized inputs, duplicate keys, excess colours and alpha are rejected. |
| User workflow | Chromium at 320, 390, 768 and 1366 CSS pixels. Both languages, keyboard, frame views, area slider, timing, PNG and JSON import, failure recovery, downloads and refresh. Pillow checks exported GIFs, and Chromium ImageDecoder independently decodes selected desktop downloads. |
| Product review | Fixed lost edits when switching examples and a lost restore cap on project reload. Updated bar scaling for crops larger than full frames. Tested both unchanged and constrained project round trips. |

[Oracle counters](evidence/reference.json) · [Browser log](evidence/browser.txt) · [Lighthouse trace](evidence/bay.json)

## Paired benchmarks

The generator in benchcase.mjs uses seed 91485 plus case index for 48 development clips. Families include transient blocks, accumulating edits, sparse moving dots and fresh noise. Each has 8–18 frames. After freezing the encoder we ran 20 additional deterministic clips, indices 100–119, with tiled backgrounds, moving circles, wipes, travelling stripes and accumulating bars. These are synthetic samples. The three original art examples are kept separate.

ImageMagick receives a verified full-frame GIF of exactly the same targets and delays. After coalescing we tried three independent presets. The first uses layers Optimize. The second uses OptimizeFrame followed by OptimizeTransparency. The third adds a supplied palette map with dithering off. For each clip take the smallest result that preserves dimensions, every RGBA pixel, frame count, loop and delays. All clips had at least one valid preset. On the lighthouse the first and third presets changed pixels. Including only the first preset would understate the comparator on many clips. No claim is made about other command combinations or gifsicle performance.

| Input set | Full | Tight crop | Best keep | Reserved table only | FlipByte | Best valid ImageMagick |
|---|---:|---:|---:|---:|---:|---:|
| 48 development clips | 692,073 | 324,236 | 312,594 | 302,323 | 301,038 | 320,705 |
| 20 held-out clips | 274,602 | 111,682 | 91,612 | 91,511 | 91,396 | 95,197 |
| Signal Bay | 69,646 | 12,099 | 9,979 | 9,403 | 9,403 | 11,619 |
| Orbit scan | 33,770 | 7,264 | 6,101 | 6,101 | 6,101 | 6,036 |
| Starbursts | 24,226 | 5,212 | 4,185 | 3,221 | 3,221 | 3,962 |

Values are bytes. The keep baseline optimises masking and table size without restoring. The reserved ablation allows restore but disables the compact table. The initial reserved approach lost to ImageMagick on 12 development cases. Trying compact tables reduced 24 development files and two held-out files. The final method won 34 and tied 14 in development. On the held-out clips it won 15 and tied five, saving 3,801 aggregate bytes. Only three held-out clips benefited from restore, a small 216-byte aggregate improvement over keep. Orbit scan remained 65 bytes larger than ImageMagick.

Linux on an AMD EPYC 9V74, pinned to one logical CPU, V8 old-space limit 256 MiB. The timeout per invocation was 5 s for ordinary clips and 15 s for each stress input. All passed. Maximum measured in-process planning and emission was 338 ms rounded across ordinary clips including the art samples. The three boundary tests covered 512 × 512 × 9 frames with 255 colours, 40 × 40 × 120 and 160 × 150 × 31. The largest observed encoder time was 2.331 s rounded up. Peak Node process RSS reached 257,104 KiB including benchmark bookkeeping. Old-space and process RSS differ. The noise test gave no improvement over full frames.

[Raw data](evidence/benchmark.json) retain individual presets including failures. The Node timer excludes input creation and baseline exports. The separate harness time includes process startup and exports. Each ImageMagick invocation includes process startup, decode and re-encoding. Every candidate had the same time ceiling. Do not infer comparative speed from those different timing boundaries. Exact scores should reproduce with the recorded versions. Timing and memory will vary. Tests used Chromium viewport emulation, without physical phones or a screen-reader study.

Test-only dependencies include Pillow (HPND), Playwright (Apache-2.0), greenlet (MIT and PSF), typing_extensions (PSF), pyee (MIT), ImageMagick and system Chromium under their respective licences. None is bundled in either archive.
