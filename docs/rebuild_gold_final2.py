from PIL import Image, ImageDraw, ImageFilter
from collections import deque

# REBUILD from gold.png — minimal and reliable:
# card box opaque, exterior premultiplied from black with dark-glow suppressed,
# baked pill erased with a smooth gradient + feather blur, page flood OUTSIDE the box only.
src = Image.open("/Users/lim/Desktop/gold.png").convert("RGB")
W, H = src.size
spx = src.load()
CARD_L, CARD_T, CARD_R, CARD_B = 190, 150, 1310, 992

ms = 2
mask = Image.new("L", (W*ms, H*ms), 0)
ImageDraw.Draw(mask).rounded_rectangle(
    [CARD_L*ms, CARD_T*ms, CARD_R*ms, CARD_B*ms], radius=90*ms, fill=255)
mask = mask.resize((W, H), Image.LANCZOS)
mpx = mask.load()

img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
ipx = img.load()

for yy in range(0, H):
    for xx in range(0, W):
        m = mpx[xx, yy]
        r, g, b = spx[xx, yy]
        if m >= 128:
            ipx[xx, yy] = (r, g, b, 255)
            continue
        mxv = max(r, g, b)
        na = min(255, round(mxv * 1.9))
        na = max(0, round((na - 110) * 2.2))
        if na < 25:
            ipx[xx, yy] = (0, 0, 0, 0)
        else:
            ipx[xx, yy] = (r, g, b, na)

# erase the baked "208 Customers" text/pill
def hsm(v, r):
    n = len(v); o = []
    for i in range(n):
        a, bb = max(0, i - r), min(n, i + r + 1)
        s = [0, 0, 0]
        for p in v[a:bb]:
            s[0] += p[0]; s[1] += p[1]; s[2] += p[2]
        kk = bb - a
        o.append((s[0] // kk, s[1] // kk, s[2] // kk))
    return o

def erase(sx0, sy0, sx1, sy1):
    x0, y0, x1, y1 = sx0, sy0, sx1, sy1
    top_a = hsm([ipx[xx, y0] for xx in range(x0, x1)], 16)
    bot_a = hsm([ipx[xx, y1] for xx in range(x0, x1)], 16)
    span = (y1 - y0)
    for xx in range(x0, x1):
        i = xx - x0
        for yy in range(y0, y1 + 1):
            t = (yy - y0) / max(1, span)
            ipx[xx, yy] = (round(top_a[i][0] + (bot_a[i][0] - top_a[i][0]) * t),
                           round(top_a[i][1] + (bot_a[i][1] - top_a[i][1]) * t),
                           round(top_a[i][2] + (bot_a[i][2] - top_a[i][2]) * t), 255)
    blurred = img.filter(ImageFilter.GaussianBlur(10))
    mk = Image.new("L", img.size, 0)
    ImageDraw.Draw(mk).rounded_rectangle([x0 + 4, y0 + 4, x1 - 4, y1 - 4], radius=56, fill=255)
    mk = mk.filter(ImageFilter.GaussianBlur(16))
    img.paste(blurred, (0, 0), mk)

erase(455, 670, 1130, 845)

# page flood — blocked from entering the card box or the pill zone
BOX_L, BOX_T, BOX_R, BOX_B = CARD_L - 4, CARD_T - 4, CARD_R + 4, CARD_B + 4
PILL_L, PILL_T, PILL_R, PILL_B = 445, 660, 1140, 855
seen = set(); q = deque()
for xx in range(W):
    q.append((xx, 0)); q.append((xx, H - 1))
for yy in range(H):
    q.append((0, yy)); q.append((W - 1, yy))
while q:
    xx, yy = q.popleft()
    if (xx, yy) in seen or not (0 <= xx < W and 0 <= yy < H):
        continue
    if (BOX_L <= xx <= BOX_R and BOX_T <= yy <= BOX_B):
        continue
    seen.add((xx, yy))
    p = ipx[xx, yy]
    comp = p[:3] if p[3] > 0 else (255, 255, 255)
    if min(comp) >= 242 and (max(comp) - min(comp)) <= 12:
        ipx[xx, yy] = (0, 0, 0, 0)
        for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q.append((xx + ddx, yy - 0 + ddy if False else (yy + ddy)))

out = img.resize((1024, round(H * 1024 / W)), Image.LANCZOS)
out.save("public/podium/1.png", optimize=True)
print("gold rebuilt:", out.size)

import json
# fractions: pill (erased) zone in the resized asset
pl = round(455 * 1024 / W / W2, 3)
pr = round(1 - (1130 * 1024 / W) / W2, 3)
pt = round(670 * (1024 / W) / H2 if False else round(670 / H * (H * 1024 / W)) / H2, 3) if False else round(670 * 1024 / W / H2 if False else (670) / H, 3) if False else round(670 / H2, 3)
ph = round((845 - 670) / H2, 3)
f = dict(aspect=f"{W2}/{H2}", nameCenter=0.5, nameLeft=0.06, nameRight=0.06,
         panelTop=0.0, panelBottom=0.0, pillTop=round(670 / H2, 3), pillH=ph,
         pillLeft=pl, pillRight=pr)
print(json.dumps(f))

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
import re
m = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m.group(0), f"podium/${{rank}}.png?v={int(m.group(1)) + 1}")
open(comp_path, "w").write(s)
print("busted to v" + str(int(m.group(1)) + 1))

bg2 = Image.new("RGBA", out.size, (246, 247, 250, 255))
bg2.paste(out, (0, 0), out)
bg2.convert("RGB").save("/tmp/z-gold-rebuild-final.png")
