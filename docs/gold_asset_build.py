from PIL import Image, ImageDraw, ImageFilter
from collections import deque
import json
import math

# ── FINAL GOLD ASSET BUILD ─────────────────────────────────────────────
# source: /Users/lim/Desktop/gold.png (1536×1024, artwork on black)
# the artwork is bright-gold premultiplied over black, so:
#   - exterior alpha = max(rgb) (unmultiply-from-black): crown, glow, outline
#     reconstruct naturally; pure black → transparent
#   - card interior: opaque
#   - baked pill erased; crown bbox pixel-preserved; page-flood strict
src_path = "/Users/lim/Desktop/gold.png"
src = Image.open(src_path).convert("RGB")
W, H = src.size
CARD_L, CARD_T, CARD_R, CARD_B, RADIUS = 190, 150, 1310, 992, 90
CROWN = (695, 15, 910, 185)
PILL = (790, 494, 1250, 610)
PILL_CORNER = (1245, 455, 1335, 640)

ms = 2
card_mask = Image.new("L", (W * ms, H * ms), 0)
ImageDraw.Draw(card_mask).rounded_rectangle(
    [CARD_L * ms, CARD_T * ms, CARD_R * ms, CARD_B * ms], radius=RADIUS * ms, fill=255)
card_mask = card_mask.resize((W, H), Image.LANCZOS)
cmpx = card_mask.load()

out = src.convert("RGBA")
opx = out.load()

# pass 1: exterior unmultiply-from-black + dark far-glow suppression
for yy in range(0, H):
    for xx in range(0, W):
        if cmpx[xx, yy] >= 128:
            continue
        r, g, b = opx[xx, yy][:3]
        m = max(r, g, b)
        na = min(255, round(m * 1.9))
        na = max(0, round((na - 110) * 2.2))
        if na < 28:
            opx[xx, yy] = (0, 0, 0, 0)
        else:
            opx[xx, yy] = (r, g, b, na)

# pass 2: card interior opaque
for yy in range(0, H):
    for xx in range(0, W):
        if cmpx[xx, yy] >= 128:
            r, g, b, a = opx[xx, yy]
            opx[xx, yy] = (r, g, b, 255)

# pass 3: crown bbox preserved exactly
cl, ct = round(CROWN[0]), round(CROWN[1])
cr, cb = round(CROWN[2]), round(CROWN[3])
region = src.crop((cl, ct, cr, cb)).convert("RGB")
rpx = region.load()
apx = out.load()
for yy in range(0, region.height):
    for xx in range(0, region.width):
        sp = rpx[xx, yy]
        apx[cl + xx, ct + yy] = (sp[0], sp[1], sp[2], 255)

# pass 4: erase the baked count pill (name + pill rendered live)
def erase_band(sx0, sy0, sx1, sy1):
    x0, y0, x1, y1 = sx0, sy0, sx1, sy1
    xx0, yy0 = round(sx0), round(sy0)
    xx1, yy1 = round(sx1), round(sy1)
    xx0 = max(0, xx0); xx1 = min(W - 1, xx1)
    yy0 = max(0, yy0); yy1 = min(H - 1, yy1)
    top_a = []
    bot_a = []
    for xx in range(xx0, xx1):
        top_a.append(opx[xx, yy0])
        bot_a.append(opx[xx, yy1])
    # simple horizontal smoothing
    def smooth(v, r):
        n = len(v); o = []
        for i in range(n):
            a, b2 = max(0, i - r), min(n, i + r + 1)
            pts = v[a:b2]
            s = [0, 0, 0]
            for p in pts:
                s[0] += p[0]; s[1] += p[1]; s[2] += p[2]
            kk = b2 - a
            o.append((s[0] // kk, s[1] // kk, s[2] // kk))
        return o
    top_a = smooth(top_a, 16)
    bot_a = smooth(bot_a, 16)
    span = y1 - y0
    for xx in range(xx0, xx1):
        i = xx - xx0
        for yy in range(yy0, yy1 + 1):
            t = (yy - yy0) / max(1, span)
            opx[xx, yy] = (round(top_a[i][0] + (bot_a[i][0] - top_a[i][0]) * t),
                           round(top_a[i][1] + (bot_a[i][1] - top_a[i][1]) * t),
                           round(top_a[i][2] + (bot_a[i][2] - top_a[i][2]) * t), 255)
    blurred = out.filter(ImageFilter.GaussianBlur(10))
    mk = Image.new("L", out.size, 0)
    ImageDraw.Draw(mk).rounded_rectangle([x0 + 4, y0 + 4, x1 - 4, y1 - 4], radius=56, fill=255)
    mk = mk.filter(ImageFilter.GaussianBlur(16))
    out.paste(blurred, (0, 0), mk)

erase_band(PILL[0], PILL[1], PILL[2], PILL[3])
erase_band(PILL_CORNER[0], PILL_CORNER[1], PILL_CORNER[2], PILL_CORNER[3])

# pass 5: page flood (white-ish connected from the frame edges; threshold high
# enough to protect the crown's whites)
seen = set(); q = deque()
for xx in range(W):
    q.append((xx, 0)); q.append((xx, H - 1))
for yy in range(H):
    q.append((0, yy)); q.append((W - 1, yy))
while q:
    xx, yy = q.popleft()
    if (xx, yy) in seen or not (0 <= xx < W and 0 <= yy < H):
        continue
    seen.add((xx, yy))
    p = opx[xx, yy]
    comp = p[:3] if p[3] > 0 else (255, 255, 255)
    if min(comp) >= 245 and (max(comp) - min(comp)) <= 14:
        opx[xx, yy] = (0, 0, 0, 0)
        for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q.append((xx + ddx, yy + ddy))

# resize + tight crop
out = out.resize((1024, round(H * 1024 / W)), Image.LANCZOS)
bbox = out.getbbox()
out = out.crop(bbox)
out.save("public/podium/1.png", optimize=True)
w, h = out.size
print("gold asset rebuilt:", w, "x", h, "| bbox:", bbox)

# fractions for the overlays (source coords → asset coords)
sx_map = lambda x: (x - 0) * (1024 / W)
sy_map = lambda y: (y - 0) * (round(H * 1024 / W) / H)
pill_l_f = round((815 - 0) * (1024 / W) / w, 3)
pill_r_f = round(1 - (1245) * (1024 / W) / w, 3)
pill_t_f = round((500 - 0) * (683 / 1024) / h, 3)
pill_h_f = round((608 - 500) * (683 / 1024) / h, 3)
name_center = round((400 + 476) / 2 * (683 / 1024) / h, 3)
print(json.dumps(dict(aspect=f"{w}/{h}", nameCenter=name_center,
                      pillTop=pill_t_f, pillH=pill_h_f,
                      pillLeft=pill_l_f, pillRight=pill_r_f,
                      panelTop=0.0, panelBottom=0.0)))

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
import re
m = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m.group(0), f"podium/${{rank}}.png?v={int(m.group(1)) + 1}")
open(comp_path, "w").write(s)
print("busted to v" + str(int(m.group(1)) + 1))

bg2 = Image.new("RGBA", out.size, (246, 247, 250, 255))
bg2.paste(out, (0, 0), out)
bg2.convert("RGB").save("/tmp/z-gold-build-final.png")
