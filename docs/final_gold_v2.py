from PIL import Image, ImageDraw, ImageFilter
from collections import deque
import re
import json

src = Image.open("/Users/lim/Desktop/gold.png").convert("RGB")
spx = src.load()
SW, SH = src.size

CROP_LEFT = 700
CROP_TOP = 10
CROP_W = 1409 - 700      # 709
CROP_H = 694 - 10        # 684

CARD_L, CARD_T, CARD_R, CARD_B = 781, 190, 1361, 992
PILL_BAND = (820, 690, 1332, 845)

img = src.crop((700, CROP_TOP, 1409, 694))
w, h = img.size
ipx = img.load()

SX = w / CROP_W
SY = h / CROP_H

def to_src_x_local(xx): return round(xx / SX + CROP_LEFT)
def to_src_y_local(yy): return round(yy / SY + CROP_TOP)

box_l = round((CARD_L - 700) * SX)
box_r = round((CARD_R - 700) * SX)
box_t = round((CARD_T - CROP_TOP) * SY)
box_b = round((CARD_B - CROP_TOP) * SY)

# 1) exterior: premultiply-from-black with suppression
card_mask = Image.new("L", (w, h), 0)
cd2 = ImageDraw.Draw(card_mask)
cd2.rounded_rectangle([box_l - 3, box_t - 3, box_r + 3, box_b + 3], radius=90, fill=255)

for yy in range(0, h):
    for xx in range(0, w):
        srcx = to_src_x_local(xx); srcy = to_src_y_local(yy)
        sp = spx[srcx, srcy] if srcx < SW and srcy < SH else (0, 0, 0)
        r, g, b = sp
        m = max(r, g, b)
        na = min(255, round(m * 1.9))
        na = max(0, round((na - 120) * 2.6))
        if na < 30:
            ipx[xx, yy] = (0, 0, 0, 0)
        else:
            ipx[xx, yy] = (r, g, b, na)

# 2) card interior: opaque
for yy in range(max(0, box_t), min(h, box_b)):
    for xx in range(max(0, box_l), min(w, box_r)):
        srcx = to_src_x_local(xx); srcy = to_src_y_local(yy)
        if srcx < SW and srcy < SH:
            sp = spx[srcx, srcy]
            ipx[xx, yy] = (sp[0], sp[1], sp[2], 255)

# 3) crown region above the card: opaque (its own pixels + white halo)
crown_t_local = round((15 - CROP_TOP) * SY)
crown_b_local = round((142 - CROP_TOP) * SY)
crown_l_local = round((610 - 700) * SX)
crown_r_local = round((940 - 700) * SX)
for yy in range(0, crown_b_local):
    for xx in range(crown_l_local, crown_r_local):
        srcx = to_src_x_local(xx); srcy = to_src_y_local(yy)
        if srcx < SW and srcy < SH:
            sp = spx[srcx, srcy]
            ipx[xx, yy] = (sp[0], sp[1], sp[2], 255)

# 4) erase the baked count pill
def smooth(v, r):
    n = len(v); o = []
    for i in range(n):
        a, bb = max(0, i - r), min(n, i + r + 1)
        s = [0, 0, 0]
        for p in v[a:bb]:
            s[0] += p[0]; s[1] += p[1]; s[2] += p[2]
        kk = bb - a
        o.append((s[0] // kk, s[1] // kk, s[2] // kk))
    return o

def erase_band(band):
    x0, y0 = round((band[0] - 700) * SX), round((band[1] - CROP_TOP) * SY)
    x1, y1 = round((band[2] - 700) * SX), round((band[3] - CROP_TOP) * SY)
    x0 = max(0, x0); x1 = min(w - 1, x1); y0 = max(0, y0); y1 = min(h - 1, y1)
    if x1 <= x0 or y1 <= y0:
        return
    top_a = smooth([ipx[xx, y0] for xx in range(x0, x1)], 16)
    bot_a = smooth([ipx[xx, y1] for xx in range(x0, x1)], 16)
    span = y1 - y0
    for xx in range(x0, x1):
        i = xx - x0
        for yy in range(y0, y1 + 1):
            t = (yy - y0) / max(1, span)
            ipx[xx, yy] = (round(top_a[i][0] + (bot_a[i][0] - top_a[i][0]) * t),
                           round(top_a[i][1] + (bot_a[i][1] - top_a[i][1]) * t),
                           round(top_a[i][2] + (bot_a[i][2] - top_a[i][2]) * t), 255)
    blurred = img.filter(ImageFilter.GaussianBlur(10))
    mk6 = Image.new("L", img.size, 0)
    ImageDraw.Draw(mk6).rounded_rectangle([x0 + 4, y0 + 4, x1 - 4, y1 - 4], radius=48, fill=255)
    mk6 = mk6.filter(ImageFilter.GaussianBlur(15))
    img.paste(blurred, (0, 0), mk6)

erase_band(PILL_BAND)

# 5) page flood: blocked from the card + crown zone
clz = crown_l_local - 3
crz = crown_r_local + 3
ctz = 0
cbz = min(h, crown_b_local + 3)
blz = box_l - 3
brz = box_r + 3
btz = max(0, box_t - 3)
bbz = min(h, box_b + 3)
seen = set(); q = deque()
for xx in range(w):
    q.append((xx, 0)); q.append((xx, h - 1))
for yy in range(h):
    q.append((0, yy)); q.append((w - 1, yy))
while q:
    xx, yy = q.popleft()
    if (xx, yy) in seen or not (0 <= xx < w and 0 <= yy < h):
        continue
    if (blz <= xx <= brz and btz <= yy <= bbz) or (clz <= xx <= crz and ctz <= yy <= cbz):
        continue
    seen.add((xx, yy))
    p = ipx[xx, yy]
    comp = p[:3] if p[3] > 0 else (255, 255, 255)
    if min(comp) >= 242 and (max(comp) - min(comp)) <= 13:
        ipx[xx, yy] = (0, 0, 0, 0)
        for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q.append((xx + ddx, yy + ddy))

img.save("public/podium/1.png", optimize=True)
W2, H2 = img.size
print("gold rebuilt with full crown:", W2, "x", H2)

# fractions for the component
pill_tl = round((820 - 700) / w, 3)
pill_tr = round(1 - (1332 - 700) / w, 3)
pill_tt = round((690 - CROP_TOP) / H2, 3)
pill_th = round(((845 - CROP_TOP) - (690 - CROP_TOP)) / H2, 3)
name_ct = round(((600 + 670) / 2 * (1024 / 1024) - CROP_TOP) / H2, 3)
fr = dict(aspect=f"{W2}/{H2}", nameCenter=name_ct,
          panelTop=0.0, panelBottom=0.0,
          pillTop=pill_tt, pillH=pill_th,
          pillLeft=pill_tl, pillRight=pill_tr)
print(json.dumps(fr))

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
m = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m.group(0), f"podium/${{rank}}.png?v={int(m.group(1)) + 1}")
gl = re.search(r"  1: \{[^\n]*", s)
s = s[:gl.start()] + ("  1: { aspect: \"" + f"{W2}/{H2}" + "\", nameCenter: " + str(fr["nameCenter"]) +
    ", nameLeft: 0.06, nameRight: 0.06, panelTop: 0.0, panelBottom: 0.0, pillTop: " + str(fr["pillTop"]) +
    ", pillH: " + str(fr["pillH"]) + ", pillLeft: " + str(fr["pillLeft"]) + ", pillRight: " + str(fr["pillRight"]) +
    ", shadow: \"none\", pillBg: \"rgba(255,252,236,1)\"},") + s[gl.end():]
open(comp_path, "w").write(s)
print("component updated")

bg2 = Image.new("RGBA", img.size, (246, 247, 250, 255))
bg2.paste(img, (0, 0), img)
bg2.convert("RGB").save("/tmp/z-gold-final-v67.png")
