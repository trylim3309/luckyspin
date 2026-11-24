from PIL import Image, ImageDraw, ImageFilter
from collections import deque
import re, json

src = Image.open("/Users/lim/Desktop/gold.png").convert("RGBA")
SW, SH = src.size
spx0 = src.load()
CARD_L, CARD_T, CARD_R, CARD_B = 204, 180, 1286, 959
CARD_RADIUS = 92
CZX0, CZX1 = 535, 960          # crown zone: x span; y above the card top
CZY = CARD_T
ZW = CZX1 - CZX0

# ---- crown pre-pass: flood the glow from the zone borders; whatever the
# flood cannot reach (crown silhouette) becomes opaque ----
def crown_block(p):
    # crown art pixels block the flood: saturated gold or dark gold outline
    r, g, b = p[:3]
    if (r - g) > 56 and b < 90:
        return True
    if g < 115 and (r - g) > 35 and b < 45:
        return True
    return False

seen = bytearray(ZW * CZY)
q = deque()
for ix in range(ZW):
    if not crown_block(spx0[CZX0 + ix, 0]):
        seen[ix] = 1
        q.append((ix, 0))
for iy in range(CZY):
    for bx in (0, ZW - 1):
        i = iy * ZW + bx
        if not seen[i] and not crown_block(spx0[CZX0 + bx, iy]):
            seen[i] = 1
            q.append((bx, iy))
while q:
    ix, iy = q.popleft()
    for nx, ny in ((ix + 1, iy), (ix - 1, iy), (ix, iy + 1), (ix, iy - 1)):
        if 0 <= nx < ZW and 0 <= ny < CZY:
            i = ny * ZW + nx
            if not seen[i] and not crown_block(spx0[CZX0 + nx, ny]):
                seen[i] = 1
                q.append((nx, ny))
kept = bytearray(ZW * CZY)
for iy in range(CZY):
    for ix in range(ZW):
        if not seen[iy * ZW + ix]:
            kept[iy * ZW + ix] = 1
# classify kept islands: drop islands with no strong gold and no white shine
# (they are the crown's soft halo remnants, not crown art)
lab = [0] * (ZW * CZY)
cid = 0
live = []
for i0 in range(ZW * CZY):
    if not kept[i0] or lab[i0]:
        continue
    cid += 1
    q = deque([i0])
    lab[i0] = cid
    has_strong = False
    has_white = False
    while q:
        i = q.popleft()
        ix, iy = i % ZW, i // ZW
        r, g, b, a = spx0[CZX0 + ix, iy]
        if (r - g) >= 58:
            has_strong = True
        if min(r, g, b) > 200:
            has_white = True
        for nx, ny in ((ix + 1, iy), (ix - 1, iy), (ix, iy + 1), (ix, iy - 1)):
            if 0 <= nx < ZW and 0 <= ny < CZY:
                j = ny * ZW + nx
                if kept[j] and not lab[j]:
                    lab[j] = cid
                    q.append(j)
    live.append((cid, has_strong, has_white))
for i0 in range(ZW * CZY):
    if not kept[i0]:
        continue
    for c, hs, hw in live:
        if c == lab[i0]:
            if not (hs or hw):
                kept[i0] = 0
            break

# prune with a hand-traced crown silhouette polygon (source coords)
CROWN_POLY = [
    (656, 177), (654, 175), (652, 164), (651, 152), (649, 142), (646, 130),
    (643, 122), (639, 114), (634, 106), (628, 98), (621, 94), (614, 91),
    (607, 87), (594, 76), (597, 60), (604, 50), (614, 45), (626, 44),
    (637, 51), (645, 60), (648, 74), (644, 90),
    (648, 74), (644, 90),
    (652, 106), (664, 118), (684, 122),
    (697, 93),
    (722, 128),
    (731, 110), (739, 82), (744, 60), (743, 30), (751, 12), (767, 2),
    (783, 10), (793, 28), (790, 46), (787, 70), (800, 118), (814, 121),
    (839, 94),
    (856, 129),
    (875, 110), (893, 90),
    (884, 72), (894, 53), (910, 46), (926, 57), (933, 72), (934, 88),
    (930, 92), (918, 96), (908, 100), (906, 106), (904, 112), (903, 118),
    (901, 124), (898, 130), (897, 136), (895, 142), (893, 148), (891, 154),
    (890, 160), (890, 166), (897, 171), (903, 176), (908, 177),
]
POLY = Image.new("L", (SW, SH), 0)
pd = ImageDraw.Draw(POLY)
pd.polygon(CROWN_POLY, fill=255)
POLY = POLY.filter(ImageFilter.MaxFilter(7))  # 3px outward pad
pq = POLY.load()
for iy in range(CZY):
    for ix in range(ZW):
        if kept[iy * ZW + ix] and pq[CZX0 + ix, iy] == 0:
            kept[iy * ZW + ix] = 0

crown_alpha = Image.new("L", (SW, SH), 0)
caq = crown_alpha.load()
for iy in range(CZY):
    for ix in range(ZW):
        if kept[iy * ZW + ix]:
            caq[CZX0 + ix, iy] = 255
crown_alpha = crown_alpha.filter(ImageFilter.GaussianBlur(0.6))


# ---- main pass ----
img = src
px = img.load()
BAND = 48
kill = Image.new("L", (SW, SH), 0)
kq = kill.load()

for y in range(SH):
    for x in range(SW):
        r, g, b, a = px[x, y]
        in_card = CARD_L <= x <= CARD_R and CARD_T <= y <= CARD_B
        if in_card:
            dxl = x - CARD_L
            dyt = y - CARD_T
            near = dxl < BAND or dyt < BAND or (CARD_R - x) < BAND or (CARD_B - y) < BAND
            near18 = dxl < 40 or dyt < 40 or (CARD_R - x) < 40 or (CARD_B - y) < 40
            # corner arc band: outside the rim arc within the corner squares
            R2 = CARD_RADIUS
            arc_out = False
            for ccx, ccy in ((CARD_L + R2, CARD_T + R2), (CARD_R - R2, CARD_T + R2),
                             (CARD_L + R2, CARD_B - R2), (CARD_R - R2, CARD_B - R2)):
                dx, dy = x - ccx, y - ccy
                if -12 <= dx <= R2 + 14 and -12 <= dy <= R2 + 14 and (dx >= -8 or dy >= -8):
                    dd = (dx * dx + dy * dy) ** 0.5
                    if dd > R2 - 4:
                        arc_out = True
                        break
            if (near18 and (r - g) < 55 and r < 245 and min(r, g, b) < 220) or \
               (arc_out and near and (r - g) < 55 and r < 245 and min(r, g, b) < 220):
                kq[x, y] = 255
                px[x, y] = (0, 0, 0, 0)
            else:
                px[x, y] = (r, g, b, 255)
        elif crown_alpha.getpixel((x, y)) > 0 and y < CZY:
            ca_al = crown_alpha.getpixel((x, y))
            mn = min(r, g, b)
            if (r - g) < 35 and 90 < mn < 190:
                # tan pocket enclosed inside the crown -> goldify
                px[x, y] = (r, max(0, g - 40), max(0, round(b * 0.3)), ca_al)
            else:
                px[x, y] = (r, g, b, ca_al)
        else:
            px[x, y] = (0, 0, 0, 0)

# alpha: card rect + soft outward fade, minus killed khaki rim
m = Image.new("L", (SW, SH), 0)
ImageDraw.Draw(m).rounded_rectangle([CARD_L, CARD_T, CARD_R, CARD_B], radius=CARD_RADIUS, fill=255)
soft = m.filter(ImageFilter.GaussianBlur(1))   # 1px antialias only, no glow
outA = Image.new("L", (SW, SH), 0)
oq, rq, sq = outA.load(), m.load(), soft.load()
ca = crown_alpha.load()
for y in range(SH):
    for x in range(SW):
        if kq[x, y]:
            oq[x, y] = 0
            continue
        v = max(rq[x, y], sq[x, y], ca[x, y])
        oq[x, y] = 0 if v < 70 else v
img.putalpha(outA)

bbox = img.getbbox()
out = img.crop((bbox[0] - 4, bbox[1] - 4, bbox[2] + 4, bbox[3] + 4))
ow, oh = out.size
out = out.resize((1024, round(oh * 1024 / ow)), Image.LANCZOS)
W2, H2 = out.size
out.save("public/podium/1.png", optimize=True)
print("gold rebuilt:", W2, "x", H2, "crop:", bbox)

rx0, ry0 = 761.3, 398.8        # ring center in gold.png source coords
rd = 431.5                      # ring outer diameter (source px)
cw0, ch0 = (bbox[2] + 4) - (bbox[0] - 4), (bbox[3] + 4) - (bbox[1] - 4)
rx0, ry0 = rx0 - (bbox[0] - 4), ry0 - (bbox[1] - 4)
rw = rd / cw0
rh = (rd * ch0 / cw0) / ch0
RX, RY = round(rx0 / cw0 - rw / 2, 4), round(ry0 / ch0 - rh / 2, 4)
RW, RH = round(rw, 4), round(rh, 4)
print("ring:", RX, RY, RW, RH)

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
m2 = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m2.group(0), f"podium/${{rank}}.png?v={int(m2.group(1)) + 1}")
gl = re.search(r"  1: \{[^\n]*", s)
s = s[:gl.start()] + ("  1: { aspect: \"" + f"{W2}/{H2}" + "\", nameCenter: 0.70, nameLeft: 0.06, nameRight: 0.06, panelTop: 0.0, panelBottom: 0.0, pillTop: 0.765, pillH: 0.11, pillLeft: 0.135, pillRight: 0.135, shadow: \"none\", pillBg: \"rgba(255,255,255,1)\", ring: { x: " + str(RX) + ", y: " + str(RY) + ", w: " + str(RW) + ", h: " + str(RH) + " } },") + s[gl.end():]
open(comp_path, "w").write(s)
print("component updated, ?v ->", int(m2.group(1)) + 1)

for name, bgc in (("light", (246, 247, 250, 255)), ("dark", (18, 20, 26, 255))):
    bg = Image.new("RGBA", out.size, bgc)
    bg.paste(out, (0, 0), out)
    bg.convert("RGB").save(f"/tmp/z-gold-clean-{name}.png")
# crown zoom
z = out.crop((330, 0, 710, 170)).resize((760, 340))
z.save("/tmp/z-mine-crown.png")
