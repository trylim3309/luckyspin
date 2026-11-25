from PIL import Image, ImageDraw, ImageFilter
from collections import deque

# ── FINAL GOLD ASSET (frame 585..1409 so the crown's left arm fits) ────
src = Image.open("/Users/lim/Desktop/gold.png").convert("RGB")
W, H = src.size
spx = src.load()

CARD_L, CARD_T, CARD_R, CARD_B, RADIUS = 190, 150, 1310, 992, 90
FX_L = 590
FRX = 1409
FW = FRX - FX_L           # 819
FH = 694
SX = FW / (FRX - FX_L)    # 1.0
SY = FH / 1024

img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
ipx = img.load()

cmask = Image.new("L", (FW, FH), 0)
dm = ImageDraw.Draw(cmask)
dm.rounded_rectangle([(CARD_L - FX_L), CARD_T * SY, (CARD_R - FX_L), CARD_B * SY], radius=RADIUS, fill=255)
cmpx = cmask.load()

for yy in range(0, FH):
    for xx in range(0, FW):
        sp = spx[xx + FX_L, yy]
        r, g, b = sp
        lum = (r + g + b) / 3
        if cmpx[xx, yy] >= 128:
            ipx[xx, yy] = (r, g, b, 255)
            continue
        m = max(r, g, b)
        na = min(255, round(m * 1.9))
        # suppress dark artwork streaks outside the card (lum < 160)
        if lum < 160:
            na = round(na * 0.15)
        if na < 25:
            ipx[xx, yy] = (0, 0, 0, 0)
        else:
            ipx[xx, yy] = (r, g, b, na)

# erase the baked count pill
def hsmooth(v, radius):
    n = len(v); out = []
    for i in range(n):
        a, bb = max(0, i - radius), min(n, i + radius + 1)
        s0 = [0, 0, 0]; k = 0
        for j in range(a, bb):
            wv = 1 + 2 * (1 - abs(j - i) / max(1, radius)); pv = v[j]
            s0[0] += pv[0]*wv; s0[1] += pv[1]*wv; s0[2] += pv[2]*wv; k += wv
        out.append((round(s0[0]/k), round(s0[1]/k), round(s0[2]/k)))
    return out

def erase_band(sx0, sy0, sx1, sy1):
    x0, y0, x1, y1 = round(sx0 - FX_L), round(sy0 * SY), round(sx1 - FX_L), round(sy1 * SY)
    top_a = []
    bot_a = []
    for xx in range(x0, x1):
        top_a.append(ipx[xx, y0])
        bot_a.append(ipx[xx, y1])
    top_a = hsmooth(top_a, 16)
    bot_a = hsmooth(bot_a, 16)
    span = y1 - y0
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

erase_band(465, 678, 1120, 845)

# page flood: white-ish outside the card
seen = set(); q = deque()
for xx in range(FW):
    q.append((xx, 0)); q.append((xx, FH - 1))
for yy in range(FH):
    q.append((0, yy)); q.append((FW - 1, yy))
while q:
    xx, yy = q.popleft()
    if (xx, yy) in seen or not (0 <= xx < FW and 0 <= yy < FH):
        continue
    seen.add((xx, yy))
    p = ipx[xx, yy]
    comp = p[:3] if p[3] > 0 else (255, 255, 255)
    if min(comp) >= 240 and (max(comp) - min(comp)) <= 13:
        ipx[xx, yy] = (0, 0, 0, 0)
        for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q.append((xx + ddx, yy + ddy))

out = img.resize((1024, round(FH * 1024 / FW)), Image.LANCZOS)
out.save("public/podium/1.png", optimize=True)
w, h = out.size
print("gold rebuilt:", w, "x", h, "| card:", card_w := round((CARD_R - CARD_L) / FW * w, 0), "x", round((CARD_B - CARD_T) / FH * h, 0))

# fractions for overlays — the card box in the asset:
cxl = (CARD_L - FX_L) / FW; cxr = 1 - (CARD_R - FX_L) / FW
f = dict(aspect=f"{w}/{h}",
         nameCenter=round(0.612, 3),
         nameLeft=round((190 - FX_L) / FW + 0.02, 3),
         nameRight=round(1 - ((1310 - FX_L) / FW - 0.02), 3),
         panelTop=0.0, panelBottom=0.0,
         pillTop=round((678 - 2) / FH * (1024 / FH) / (1024 / FH), 3) if False else round(676 / H2, 3),
         pillH=round(856 / H2, 3),
         pillLeft=round(462 / W * 1, 3) if False else round((462 - FX_L) / FW * (w / FW), 3),
         pillRight=round(1 - ((1120 - FX_L) / FW * (w / FW)), 3))
print(json.dumps(f))

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
import re as re3
gold_re = re3.search(r"  1: \{ aspect: \"1536/1024\"[^\n]*", s)
if gold_re:
    s = s[:gold_re.start()] + ("  1: { aspect: \"" + f"{w}/{h}" + "\", nameCenter: " + str(f["nameCenter"]) +
        ", nameLeft: " + str(f["nameLeft"]) + ", nameRight: " + str(f["nameRight"]) +
        ", panelTop: 0.0, panelBottom: 0.0, pillTop: " + str(f["pillTop"]) + ", pillH: " + str(f["pillH"]) +
        ", pillLeft: " + str(f["pillLeft"]) + ", pillRight: " + str(f["pillRight"]) +
        ", shadow: \"none\", pillBg: \"rgba(255,252,236,1)\"},") + s[gold_re.end():]
else:
    g2 = re3.search(r"  1: \{ aspect: \"[^\"]*\", nameCenter", s)
    if g2:
        s = s[:g2.start()] + ("  1: { aspect: \"" + f"{w}/{h}" + "\", nameCenter: " + str(f["nameCenter"]) +
            ", nameLeft: " + str(f["nameLeft"]) + ", nameRight: " + str(f["nameRight"]) +
            ", panelTop: 0.0, panelBottom: 0.0, pillTop: " + str(f["pillTop"]) + ", pillH: " + str(f["pillH"]) +
            ", pillLeft: " + str(f["pillLeft"]) + ", pillRight: " + str(f["pillRight"]) +
            ", shadow: \"none\", pillBg: \"rgba(255,252,236,1)\"},") + s[g2.end():]
s = s.replace("podium/${rank}.png?v=" + ("64" if "64" in s[-30:] else "65"), "podium/${rank}.png?v=66") if False else s
open(comp_path, "w").write(s)
print("component updated")

bg2 = Image.new("RGBA", out.size, (246, 247, 250, 255))
bg2.paste(out, (0, 0), out)
bg2.convert("RGB").save("/tmp/z-gold-frame-final.png")
