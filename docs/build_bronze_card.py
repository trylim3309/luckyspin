from PIL import Image, ImageDraw, ImageFilter
from collections import deque
import re, json

src = Image.open("/Users/lim/Desktop/bronze.png").convert("RGBA")
SW, SH = src.size
spx0 = src.load()
CARD_L, CARD_T, CARD_R, CARD_B = 87, 115, 1443, 974
CARD_RADIUS = 123
WZX0, WZX1, WZT = 400, 1110, 22   # wreath zone above the card top

WZY = CARD_T
ZW = WZX1 - WZX0

def si(ix, iy):
    return iy * ZW + ix

# ---- wreath-above-card pass (bronze palette):
# blockers: bright copper/white or very dark outline; the mid warm glow floods.
# The flood's eaten thin bands get re-solidified by a morphological close.
def block_w(p):
    v = min(p[0], p[1], p[2])
    return v > 170 or v < 45

seen = bytearray(ZW * WZY)
q = deque()
for ix in range(ZW):
    if not block_w(spx0[WZX0 + ix, WZT]):
        seen[si(ix, WZT)] = 1
        q.append((ix, WZT))
for iy in range(WZT, WZY):
    for bx in (0, ZW - 1):
        i = si(bx, iy)
        if not seen[i] and not block_w(spx0[WZX0 + bx, iy]):
            seen[i] = 1
            q.append((bx, iy))
while q:
    ix, iy = q.popleft()
    for nx, ny in ((ix + 1, iy), (ix - 1, iy), (ix, iy + 1), (ix, iy - 1)):
        if 0 <= nx < ZW and WZT <= ny < WZY:
            i = si(nx, ny)
            if not seen[i] and not block_w(spx0[WZX0 + nx, ny]):
                seen[i] = 1
                q.append((nx, ny))
kept = bytearray(ZW * WZY)
for iy in range(WZT, WZY):
    for ix in range(ZW):
        if not seen[si(ix, iy)]:
            kept[si(ix, iy)] = 1

# close (9): bridge the thin eaten bands between leaf parts
def close9(m):
    d = bytearray(m)
    for iy in range(WZT, WZY):
        for ix in range(ZW):
            i = si(ix, iy)
            if d[i]:
                continue
            hit = False
            for dy in (-4, -3, -2, -1, 0, 1, 2, 3, 4):
                yy = iy + dy
                if yy < WZT or yy >= WZY:
                    continue
                for dx in (-4, -3, -2, -1, 0, 1, 2, 3, 4):
                    xx = ix + dx
                    if 0 <= xx < ZW and m[si(xx, yy)]:
                        d[i] = 1
                        hit = True
                        break
                if hit:
                    break
    return d

kept = close9(kept)

# classify islands: drop islands without bright or dark art pixels
lab = [0] * (ZW * WZY)
cid = 0
live = []
for i0 in range(ZW * WZT, ZW * WZY):
    if not kept[i0] or lab[i0]:
        continue
    cid += 1
    q = deque([i0])
    lab[i0] = cid
    has_bright = False
    has_dark = False
    while q:
        i = q.popleft()
        ix, iy = i % ZW, i // ZW
        v = min(spx0[WZX0 + ix, iy][:3])
        if v > 170:
            has_bright = True
        if v < 45:
            has_dark = True
        for nx, ny in ((ix + 1, iy), (ix - 1, iy), (ix, iy + 1), (ix, iy - 1)):
            if 0 <= nx < ZW and WZT <= ny < WZY:
                j = si(nx, ny)
                if kept[j] and not lab[j]:
                    lab[j] = cid
                    q.append(j)
    live.append((cid, has_bright, has_dark))
for i0 in range(ZW * WZT, ZW * WZY):
    if not kept[i0]:
        continue
    for c, hb, hd in live:
        if c == lab[i0]:
            if not hb:
                kept[i0] = 0
            break

leaf_alpha = Image.new("L", (SW, SH), 0)
laq = leaf_alpha.load()
for iy in range(WZT, WZY):
    for ix in range(ZW):
        if kept[si(ix, iy)]:
            laq[WZX0 + ix, iy] = 255
leaf_alpha = leaf_alpha.filter(ImageFilter.GaussianBlur(0.8))

# ---- main pass ----
img = src
px = img.load()

for y in range(SH):
    for x in range(SW):
        r, g, b, a = px[x, y]
        in_card = CARD_L <= x <= CARD_R and CARD_T <= y <= CARD_B
        if in_card:
            px[x, y] = (r, g, b, 255)
        elif leaf_alpha.getpixel((x, y)) > 0 and y < CARD_T:
            px[x, y] = (r, g, b, leaf_alpha.getpixel((x, y)))
        else:
            px[x, y] = (0, 0, 0, 0)

# alpha: rounded rect + 1px antialias + wreath; drop sub-threshold
m = Image.new("L", (SW, SH), 0)
ImageDraw.Draw(m).rounded_rectangle([CARD_L, CARD_T, CARD_R, CARD_B], radius=CARD_RADIUS, fill=255)
soft = m.filter(ImageFilter.GaussianBlur(1))
outA = Image.new("L", (SW, SH), 0)
oq, rq, sq = outA.load(), m.load(), soft.load()
la = leaf_alpha.load()
for y in range(SH):
    for x in range(SW):
        v = max(rq[x, y], sq[x, y], la[x, y])
        oq[x, y] = 0 if v < 70 else v
img.putalpha(outA)

bbox = img.getbbox()
out = img.crop((bbox[0] - 4, bbox[1] - 4, bbox[2] + 4, bbox[3] + 4))
ow, oh = out.size
out = out.resize((1024, round(oh * 1024 / ow)), Image.LANCZOS)
W2, H2 = out.size
out.save("public/podium/3.png", optimize=True)
print("bronze rebuilt:", W2, "x", H2, "crop:", bbox)

# avatar disc (source) -> fractions of final crop (circle-corrected)
cx0, cy0 = 760.5, 375
rd = 480.0
cw0, ch0 = (bbox[2] + 4) - (bbox[0] - 4), (bbox[3] + 4) - (bbox[1] - 4)
rx0, ry0 = cx0 - (bbox[0] - 4), cy0 - (bbox[1] - 4)
rw = rd / cw0
rh = rd / ch0
RX, RY = round(rx0 / cw0 - rw / 2, 4), round(ry0 / ch0 - rh / 2, 4)
RW, RH = round(rw, 4), round(rh, 4)
print(json.dumps(dict(aspect=f"{W2}/{H2}", ring=dict(x=RX, y=RY, w=RW, h=RH))))

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
m2 = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m2.group(0), f"podium/${{rank}}.png?v={int(m2.group(1)) + 1}")
gl = re.search(r"  3: \{[^\n]*", s)
old3 = gl.group(0)
assert ("panelTop: 0.52" in old3 or "aspect: \"1024/" in old3), "unexpected rank3 line: " + old3
new3 = ("  3: { aspect: \"" + f"{W2}/{H2}" + "\", nameCenter: 0.745, nameLeft: 0.06, nameRight: 0.06, panelTop: 0.0, panelBottom: 0.0, pillTop: 0.845, pillH: 0.1, pillLeft: 0.109, pillRight: 0.109, shadow: \"none\", pillBg: \"rgba(255,255,255,1)\"" +
    ", ring: { x: " + str(RX) + ", y: " + str(RY) + ", w: " + str(RW) + ", h: " + str(RH) + " } },")
s = s[:gl.start()] + new3 + s[gl.end():]
open(comp_path, "w").write(s)
print("component updated, ?v ->", int(m2.group(1)) + 1)

for name, bgc in (("light", (246, 247, 250, 255)), ("dark", (18, 20, 26, 255))):
    bg = Image.new("RGBA", out.size, bgc)
    bg.paste(out, (0, 0), out)
    bg.convert("RGB").save(f"/tmp/z-bronze-clean-{name}.png")
print("previews saved")
