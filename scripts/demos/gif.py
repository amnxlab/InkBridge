"""Turns a recording (scripts/demos/lib.mjs Recorder) into an optimised, looping GIF.

    python scripts/demos/gif.py <frames dir> <out.gif> [--width 960] [--fps 10] [--colors 128]
                                [--labels "iPad|Obsidian"] [--crop x,y,w,h]

What it does:
  - samples the recording at a fixed frame rate (frame times come from the recording's own clock);
  - side-by-side recordings (two screenshots per frame) are put next to each other, same height,
    with an optional label over each;
  - the caption track is drawn in a bar under the app, so it never covers what it explains;
  - frames in which nothing changed are merged (the screenshots are lossless PNGs);
  - one palette for the whole GIF (no colour shimmer), no dithering (crisp UI and ink);
  - Pillow stores each frame as the rectangle that changed.
"""
import argparse
import json
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("src")
ap.add_argument("out")
ap.add_argument("--width", type=int, default=960, help="width of the GIF")
ap.add_argument("--fps", type=float, default=10)
ap.add_argument("--colors", type=int, default=128)
ap.add_argument("--labels", default="", help='"left|right" labels over a side-by-side recording')
ap.add_argument("--crop", default="", help="x,y,w,h in CSS pixels of a one-page recording")
ap.add_argument("--scale", type=float, default=2.0, help="device pixels per CSS pixel in the screenshots")
ap.add_argument("--first", type=float, default=0, help="seconds of the recording to skip at the start")
args = ap.parse_args()

meta = json.load(open(os.path.join(args.src, "frames.json")))
frames = meta["frames"]
if not frames:
    sys.exit("no frames")
end = meta["end"]

BG = (15, 17, 23)
GOLD = (247, 213, 126)
INK = (236, 239, 244)
MUTED = (150, 158, 172)
FONT = "C:/Windows/Fonts/segoeuib.ttf"
FONT_R = "C:/Windows/Fonts/segoeui.ttf"
dual = bool(frames[0].get("file2"))
labels = args.labels.split("|") if args.labels else []
has_caps = any(f.get("cap") for f in frames)
U = args.width / 960  # layout unit: sizes below are for a 960 px wide GIF
GUTTER = round(14 * U) if dual else 0
LABEL_H = round(30 * U) if labels else 0
CAP_H = round(44 * U) if has_caps else 0
crop = [float(v) * args.scale for v in args.crop.split(",")] if args.crop else None


def font(size, bold=True):
    return ImageFont.truetype(FONT if bold else FONT_R, round(size * U))


def panel(name):
    im = Image.open(os.path.join(args.src, name)).convert("RGB")
    if crop:
        x, y, w, h = crop
        im = im.crop((round(x), round(y), round(x + w), round(y + h)))
    return im


# geometry from the first frame
a0 = panel(frames[0]["file"])
if dual:
    b0 = panel(frames[0]["file2"])
    # same height for both, total width = args.width
    ratio = a0.width / a0.height + b0.width / b0.height
    PH = round((args.width - GUTTER) / ratio)
    AW = round(a0.width * PH / a0.height)
    BW = args.width - GUTTER - AW
else:
    AW = args.width
    PH = round(a0.height * AW / a0.width)
    BW = 0
W, H = args.width, LABEL_H + PH + CAP_H


def caption_bar(draw, cap):
    y0 = LABEL_H + PH
    draw.rectangle((0, y0, W, H), fill=BG)
    draw.line((0, y0, W, y0), fill=(44, 48, 60), width=1)
    if not cap:
        return
    f = font(16)
    x = round(16 * U)
    cy = y0 + CAP_H / 2
    if cap.get("n"):
        r = round(12 * U)
        draw.ellipse((x, cy - r, x + 2 * r, cy + r), fill=GOLD)
        draw.text((x + r, cy), str(cap["n"]), font=font(13), fill=BG, anchor="mm")
        x += 2 * r + round(10 * U)
    draw.text((x, cy), cap["text"], font=f, fill=INK, anchor="lm")


def compose(fr):
    im = Image.new("RGB", (W, H), BG)
    a = panel(fr["file"]).resize((AW, PH), Image.LANCZOS)
    im.paste(a, (0, LABEL_H))
    if dual:
        b = panel(fr["file2"]).resize((BW, PH), Image.LANCZOS)
        im.paste(b, (AW + GUTTER, LABEL_H))
    d = ImageDraw.Draw(im)
    if labels:
        f = font(14)
        for i, text in enumerate(labels):
            cx = AW / 2 if i == 0 else AW + GUTTER + BW / 2
            d.text((cx, LABEL_H / 2), text, font=f, fill=MUTED, anchor="mm")
    if CAP_H:
        caption_bar(d, fr.get("cap"))
    return im


# 1. sample: for each GIF tick take the last recorded frame at or before it
step = 1 / args.fps
picks, i, t = [], 0, args.first
while t <= end + 1e-9:
    while i + 1 < len(frames) and frames[i + 1]["t"] <= t + 1e-9:
        i += 1
    picks.append(i)
    t += step
runs = []
for p in picks:
    if runs and runs[-1][0] == p:
        runs[-1][1] += 1
    else:
        runs.append([p, 1])

# 2. compose, merging frames where nothing visible changed
out, prev = [], None
for src, n in runs:
    im = compose(frames[src])
    if prev is not None and not ImageChops.difference(im, prev).getbbox():
        out[-1][1] += n
        continue
    out.append([im, n])
    prev = im

# 3. one palette for the whole GIF, from a sample of frames
sample_n = min(len(out), 24)
idx = [round(k * (len(out) - 1) / max(1, sample_n - 1)) for k in range(sample_n)]
sheet = Image.new("RGB", (W, H * sample_n))
for k, j in enumerate(idx):
    sheet.paste(out[j][0], (0, H * k))
if sample_n > 6:
    sheet = sheet.resize((W // 2, H * sample_n // 2), Image.BOX)
pal = sheet.quantize(colors=args.colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

ticks = 1000 / args.fps
qs = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im, _ in out]
durs = [max(20, round(n * ticks / 10) * 10) for _, n in out]
qs[0].save(args.out, save_all=True, append_images=qs[1:], duration=durs, loop=0, optimize=False, disposal=1)
size = os.path.getsize(args.out)
print(f"{args.out}: {len(qs)} frames, {sum(durs) / 1000:.1f} s, {W}x{H}, {size / 1024 / 1024:.2f} MB")
