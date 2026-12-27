# FlipByte

[Open FlipByte](https://loaff123.github.io/flipbyte/) · [简体中文](#简体中文)

The 25-frame lighthouse loop takes 69,646 bytes as full frames. Cropping reduces it to 12,099. Choosing which pixels to skip takes it to 9,979. Allow the player to restore a rectangle of up to 3,128 pixels and the file falls to **9,403 bytes**, with the same decoded colours and delays.

FlipByte turns a grid of opaque pixel art into a looping GIF. Inspect the patch behind each frame, see which canvas it uses and choose how much of the image the player may have to restore. All computation stays on your device. The CLI and the web app use the same encoder without runtime packages.

## Try it

Run **`node cli.mjs demo`** with Node 24 in a fresh copy. It writes `bay.gif` in the current directory and prints the [encoding plan](evidence/bay.json). Existing files are protected. To run the web app locally, use `python3 -m http.server 8046 --bind 127.0.0.1` here and open http://127.0.0.1:8046/ in a modern browser. The module worker needs HTTP.

1. Play **Signal Bay**. Pause and use the timeline or its arrow keys. **Before** shows the canvas available to the encoder. **Patch** shows the pixels written on top. The checkerboard marks pixels left alone.
2. Switch from **No restore** to **Smallest file**. The slider lists the points where allowing a larger restore rectangle actually saves bytes. Area measures pixels in a single rectangle. Players may reserve more memory.
3. Import an opaque PNG grid or open a saved project. Set the column and row counts. Equal cells are read across each row from the top left. One delay unit is 10 ms. Use **Set frame** or **Set all** to commit edits.
4. Download the GIF. **Project JSON** saves pixels, timing and the area limit. **Plan JSON** records the encoding choices and byte counts. A new import replaces the previous custom clip. Reload clears the session.

### Inputs and limits

- 1–120 frames, 1–512 pixels per side. Frame width × frame height × frame count squared must be at most 24,000,000. Delays are 2–65,535 centiseconds. Playback scheduling depends on the viewer.
- Up to 255 distinct opaque RGB colours across the entire animation. No dithering or quantisation. The browser preserves its decoded 8-bit canvas values. Colour profiles and image orientation can affect decoding. Use indexed project JSON for exact numeric RGB control.
- Static PNG only for sheet import, up to 8 bits per channel and 8,192 pixels per sheet side. Files up to 12 MiB. No margins, empty grid slots, transparent backgrounds, GIF input or sound.
- Optimisation covers two global table sizes, five patch recipes and two disposal methods. Other encoders can win. See the [technical report](REPORT.md) for the proof and counterexamples.

## CLI and evidence

```sh
node cli.mjs encode examples/blink.json blink.gif
node cli.mjs verify examples/blink.json blink.gif
node cli.mjs sample bay > lighthouse.json
node cli.mjs encode lighthouse.json small.gif 3128 > plan.json
node cli.mjs verify lighthouse.json small.gif 3128
node cli.mjs encode lighthouse.json keep.gif 0
```

The [blink input](examples/blink.json) produces 111 bytes. The optional last argument sets the maximum restore area in pixels and overrides the saved cap. Zero always keeps the displayed image. The default allows the whole canvas. Verification re-encodes and compares bytes. The project keys are `w`, `h`, `colors` (unique #RRGGBB strings), `frames` (one flat row-major array of zero-based indices per frame), `delays`, and optional `cap`. Use literal keys and integers. Frame and base indices in the report start at zero. Base −1 is the initial canvas.

On 20 held-out generated animations FlipByte was smaller in 15 and tied in five against the smallest pixel- and timing-verified result from three ImageMagick presets. ImageMagick beat FlipByte by 65 bytes on the separate radar example. [Raw measurements](evidence/benchmark.json) include unsuccessful presets.

```sh
node --test test.mjs
python3 -B release.py --site site.zip
python3 -B release.py source.zip
# Additional checks with Python 3.12, ImageMagick 7 (magick) and Chromium (chromium)
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -B reference.py
.venv/bin/python -B benchmark.py > measurements.json
.venv/bin/python -B browser.py shots
```

Use new paths for archives and screenshots. In the extracted source package verify `sha256sum -c MANIFEST.sha256` before starting. See [versions](runtime.lock) and [MIT licence](LICENSE).

## 简体中文

灯塔动画共 25 帧。完整编码需要 69,646 字节，逐帧裁剪后为 12,099 字节，优化透明区域后为 9,979 字节。允许还原最多 3,128 个像素的矩形后，文件为 **9,403 字节**。解码后的颜色、帧数和时长均保持一致。

使用 Node 24 在新目录执行 `node cli.mjs demo`，即可离线生成 bay.gif 和编码报告。网页可通过 `python3 -m http.server 8046 --bind 127.0.0.1` 启动，打开 http://127.0.0.1:8046/ 后切换简体中文。

1. 播放“星湾灯塔”，聚焦时间轴后用方向键逐帧查看。“写入前”显示起始画布，“写入区域”显示实际覆盖的像素。棋盘格处保留原有画面。
2. 移动滑块，查看不同还原限制下能达到的最小文件。还原面积按单个矩形计算，实际内存由播放器决定。
3. 导入不透明静态 PNG 精灵图，填写列数和行数。无边距等分，按行从左到右、从上到下读取。帧时长单位为百分之一秒，编辑后点“应用到此帧”或“全部应用”。
4. 下载 GIF，保存工程 JSON 以保留像素、时长和还原限制。方案 JSON 用于复核。导入会替换之前的自定义动画，刷新会清空会话。

支持 1 至 120 帧，每帧最大 512 × 512 像素，单帧面积乘帧数平方不超过 2400 万。整段最多 255 种不透明颜色。限制为 12 MiB，PNG 每通道最多 8 位，整图每边最多 8192 像素。颜色以浏览器解码值为准，精确控制 RGB 可使用[工程样例](examples/blink.json)。

最优性限于两种调色板容量、五种像素写入方式及两种帧处理方式。20 组留出动画中，和三种 ImageMagick 配置里最小的合格文件相比，15 组更小，5 组持平。独立雷达样例仍大 65 字节。上方命令可复现测试，详见[技术报告](REPORT.md)。采用 MIT 许可。
