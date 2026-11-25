from PIL import Image, ImageDraw

img = Image.open("public/podium/1.png").convert("RGBA")
w, h = img.size
px = img.load()

# 1) card face bbox (solid gold runs ≥4px)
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
print("card face:", mnx, mny, mxx, mxy)

# 2) medal overhang bbox (left of the card's left edge)
me_l, me_t, me_r, me_b = 9999, 9999, -1, -1
for yy in range(mny, min(h, mny + 300)):
    for xx in range(0, mnx):
        r, g, b, a = px[xx, yy]
        if a > 60:
            me_l, me_t = min(me_l, xx), min(me_t, yy)
            me_r, me_b = max(me_r, xx), max(me_b, yy)
print("medal overhang:", me_l, me_t, me_r, me_b)

src = Image.open("/Users/lim/Desktop/gold.png").convert("RGB")
spx = src.load()

# 3) restore the crown region above the card's top edge: fully opaque from the
# source (the crown + its own white halo), so the alpha mask holds it intact
cr_l, cr_t = 605, 0
cr_r, cr_b = 955, 195
ipx = img.load()
for yy in range(cr_t, min(h, cr_b)):
    for xx in range(cr_l, min(w, cr_r)):
        sp = spx[round(xx * 1536 / w), round(yy * 1024 / h)]
        ipx[xx, yy] = (sp[0], sp[1], sp[2], 255)

# 4) alpha: opaque inside card face ∪ crown region ∪ medal overhang; else 0
alpha = Image.new("L", (w, h), 0)
npx = alpha.load()
FE = 2
for yy in range(0, h):
    for xx in range(0, w):
        inside = (mnx + FE <= xx <= mxx - FE) and (mny + FE <= yy <= mxy - FE)
        if inside:
            npx[xx, yy] = 255
            continue
        in_crown = (cr_l <= xx <= cr_r) and (cr_t <= yy <= cr_b)
        in_medal = (me_l - 2 <= xx <= me_r + 2) and (me_t - 4 <= yy <= me_b + 2)
        if (in_crown or in_medal) and px[xx, yy][3] > 0:
            npx[xx, yy] = 255
img.putalpha(npx)
img.save("public/podium/1.png", optimize=True)
print("trim done: crown+medal zones opaque, exterior transparent")

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
import re
m = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m.group(0), f"podium/${{rank}}.png?v={int(m.group(1)) + 1}")
open(comp_path, "w").write(s)
print("busted to v" + str(int(m.group(1)) + 1))

bg2 = Image.new("RGBA", img.size, (246, 247, 250, 255))
bg2.paste(img, (0, 0), img)
bg2.convert("RGB").save("/tmp/z-gold-trim-v2.png")
