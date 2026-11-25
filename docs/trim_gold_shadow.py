from PIL import Image, ImageDraw, ImageFilter
from collections import deque
import json

# CAREFUL PASS: hard-zero everything outside (card face ∪ crown bbox ∪ medal
# bbox), protecting the card face, the crown with its own white halo, and the
# medal's overhang. Nothing inside these zones is touched.
img = Image.open("public/podium/1.png").convert("RGBA")
w, h = img.size
px = img.load()

# measure the card face (runs of strong gold ≥4px)
mnx, mny, mxx, mxy = 9999, 9999, -1, -1
for yy in range(0, h):
    run = 0
    for xx in range(0, w):
        r, g, b, a = px[xx, yy]
        if a > 240 and r > 225 and g > 145 and (r - b) > 40 and b < 215:
            run += 1
            if run >= 4:
                mnx = min(mnx, xx - 3); mny = min(mny, yy - 3)
                mxx = max(mxx, xx); mxy = max(mxy, yy)
        else:
            run = 0
print("card face bbox:", mnx, mny, mxx, mxy)

# crown zone: warm/dark/bright-white pixels above the card's top edge
cn_l, cn_t, cn_r, cn_b = 9999, 9999, -1, -1
CT = mny  # card top
for yy in range(0, max(0, CT - 2)):
    for xx in range(max(0, mnx), min(w, mxx)):
        p = px[xx, yy]
        r, g, b, a = p
        if a > 40:
            cn_l, cn_t = min(cn_l, xx), min(cn_t, yy)
            cn_r, cn_b = max(cn_r, xx), max(cn_b, yy)
print("crown zone bbox:", cn_l, cn_t, cn_r, cn_b)

# medal zone: the medal's overhang left/below the card's left edge
me_l, me_t, me_r, me_b = 9999, 9999, -1, -1
CL = mnx
for yy in range(mny, min(h, mny + 260)):
    for xx in range(0, mnx):
        r, g, b, a = px[xx, yy]
        if a > 40 and r > 200 and g > 100 and (r - b) > 30 and b < 230:
            me_l, me_t = min(me_l, xx), min(me_t, yy)
            me_r, me_b = max(me_r, xx), max(me_b, yy)
print("medal overhang bbox:", me_l, me_t, me_r, me_b)

# hard-zero outside card face (with feathered edge) unless in crown/medal zones
# hard-zero outside card face (with feathered edge) unless in crown/medal zones
for yy in range(0, h):
    for xx in range(0, w):
        inside = (mnx + FEATHER <= xx <= mxx - FEATHER) and (mny + FEATHER <= yy <= mxy - FEATHER)
        if inside:
            r, g, b, a = px[xx, yy]
            if a < 255:
                px[xx, yy] = (r, g, b, 255)
            continue
        in_crown = (cn_l - 4 <= xx <= cn_r + 4) and (cn_t <= yy <= cn_b + 4) if (cn_r > 0) else False
        in_medal = (me_l - 4 <= xx <= me_r + 4) and (me_t - 4 <= yy <= me_b + 4) if (me_r > 0 and me_b > 0) else False
        if (in_crown or in_medal) and px[xx, yy][3] > 0:
            continue  # keep the artwork's own pixels (crown, medal overhangs)
        px[xx, yy] = (0, 0, 0, 0)

print("shadow trimmed; card, crown, medal protected")

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
import re
m = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m.group(0), f"podium/${{rank}}.png?v={int(m.group(1)) + 1}")
open(comp_path, "w").write(s)
print("busted to v" + str(int(m.group(1)) + 1))

bg2 = Image.new("RGBA", img.size, (246, 247, 250, 255))
bg2.paste(img, (0, 0), img)
bg2.convert("RGB").save("/tmp/z-gold-trimmed-final.png")
