from PIL import Image, ImageDraw

# FINAL careful trim of the gold asset:
# - measure the card face and the medal overhang with a strict gold predicate
# - restore the crown + medal overhang regions from the desktop gold.png source
# - alpha: opaque inside card face / crown / medal zones, transparent elsewhere
src = Image.open("/Users/lim/Desktop/gold.png").convert("RGB")
SW, SH = src.size
spx = src.load()

img = Image.open("public/podium/1.png").convert("RGBA")
w, h = img.size
px = img.load()
scale_x = 1536 / w
scale_y = 1024 / h

# measure the card face (gold run ≥ 4px)
FL, FT, FR, FB = 9999, 9999, -1, -1
for yy in range(0, h):
    run = 0
    for xx in range(0, w):
        r, g, b, a = px[xx, yy]
        if a > 240 and r > 225 and g > 145 and (r - b) > 40 and b < 215:
            run += 1
            if run >= 4:
                FL = min(FL, xx - 3); FT = min(FT, yy - 3)
                FR = max(FR, xx); FB = max(FB, yy)
        else:
            run = 0
print("card face:", FL, FT, FR, FB)

# measure the medal overhang (gold pixels left of the card's left edge)
ML, MT, MR, MB = 9999, 9999, -1, -1
for yy in range(FT, min(h, FT + 400)):
    for xx in range(0, FL):
        r, g, b, a = px[xx, yy]
        if a > 150 and r > 205 and g > 135 and (r - b) > 35 and b < 215:
            ML = min(ML, xx); MT = min(MT, yy)
            MR = max(MR, xx); MB = max(MB, yy)
print("medal overhang:", ML, MT, MR, MB)

ipx = img.load()

# restore the crown region from the source (above the card's top edge,
# mapped by the card's own geometry: the card's left edge in the source ≈ 781)
card_left_src = round(FL * scale_x)
top_src = 175
crown_l_src, crown_t_src = 595, 0
crown_r_src, crown_b_src = 955, 200
crown_l_local = round((crown_l_src - card_left_src) / scale_x) + FL
crown_t_local = round(crown_t_src * (1 / scale_y)) if False else round(crown_t_src / (1024 / h)) if False else round(crown_t_src * h / 1024)
crown_r_local = round((crown_r_src - card_left_src) / scale_x) + FL
crown_b_local = round(crown_b_src * h / 1024)
print("crown local:", crown_l_local, crown_t_local, crown_r_local, crown_b_local)

for yy in range(max(0, crown_t_local), min(h, crown_b_local)):
    for xx in range(max(0, crown_l_local), min(w, crown_r_local)):
        srcx = round(xx * scale_x)
        srcy = round(yy * scale_y)
        sp = spx[srcx, srcy]
        ipx[xx, yy] = (sp[0], sp[1], sp[2], 255)

# restore the medal overhang from the source
for yy in range(max(0, MT - 6), min(h, MB + 6)):
    for xx in range(max(0, ML - 6), min(w, MR + 6)):
        srcx = round(xx * scale_x)
        srcy = round(yy * scale_y)
        sp = spx[srcx, srcy]
        if sp[0] > 205 and (sp[0] - sp[2]) > 30:
            ipx[xx, yy] = (sp[0], sp[1], sp[2], 255)

# alpha: opaque inside (card face ∪ crown ∪ medal overhang) with 1px feather
alpha = Image.new("L", (w, h), 0)
apx = alpha.load()
FE = 1
for yy in range(0, h):
    for xx in range(0, w):
        inside = (FL + FE <= xx <= FR - FE) and (FT + FE <= yy <= FB - FE)
        if inside:
            apx[xx, yy] = 255
            continue
        in_crown = (crown_l_local - 2 <= xx <= crown_r_local + 2) and (crown_t_local - 2 <= yy <= crown_b_local + 2)
        in_medal = (ML - 3 <= xx <= MR + 3) and (MT - 3 <= yy <= MB + 3) and (80 <= xx <= 300)
        if (in_crown or in_medal) and px[xx, yy][3] > 40:
            apx[xx, yy] = 255
img.putalpha(alpha)
img.save("public/podium/1.png", optimize=True)
print("trim complete")

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
import re
m = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m.group(0), f"podium/${{rank}}.png?v={int(m.group(1)) + 1}")
open(comp_path, "w").write(s)
print("busted to v" + str(int(m.group(1)) + 1))

bg2 = Image.new("RGBA", img.size, (246, 247, 250, 255))
bg2.paste(img, (0, 0), img)
bg2.convert("RGB").save("/tmp/z-gold-trim-v3-out.png")
