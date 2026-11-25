from PIL import Image, ImageDraw, ImageFilter
import json

# FINAL: gold.png → ONLY the card, tight crop, thin glow ring, nothing else
src = Image.open("/Users/lim/Desktop/gold.png").convert("RGB")
W, H = src.size
CARD_L, CARD_T, CARD_R, CARD_B, RADIUS = 190, 150, 1310, 992, 90

img = src.convert("RGBA")

# alpha: opaque inside the card box (rounded rect), thin soft glow outside
ms = 2
mask = Image.new("L", (W*ms, H*ms), 0)
ImageDraw.Draw(mask).rounded_rectangle(
    [(CARD_L)*ms, (CARD_T)*ms, (CARD_R)*ms, (CARD_B)*ms], radius=90*ms, fill=255)
mask = mask.resize((W, H), Image.LANCZOS)
mask = mask.filter(ImageFilter.GaussianBlur(6))
mpx = mask.load()
ipx = img.load()
for yy in range(0, H):
    for xx in range(0, W):
        m = mpx[xx, yy]
        if m >= 250:
            continue
        r, g, b = ipx[xx, yy][:3]
        # thin glow: alpha proportional to brightness, capped low
        a = min(255, int(m * 1.15))
        a = max(0, min(255, int((a - 100) * 1.4)))
        if a < 25:
            ipx[xx, yy] = (0, 0, 0, 0)
        else:
            ipx[xx, yy] = (r, g, b, a)

# tight crop to the card box + 12px margin
crop = (CARD_L - 12, CARD_T - 24, CARD_R + 12, CARD_B + 12)
img = img.crop(crop)
img = img.resize((700, round(img.height * 700 / img.width)), Image.LANCZOS)
img.save("public/podium/1.png", optimize=True)
w, h = img.size
print("gold asset: only the card", w, "x", h)

# fractions for overlays (fractions of the CROPPED asset)
bx0, by0 = crop[0], crop[1]
bw, bh = w, h
name_cy = round((575 - by0) / bh, 3)
pill_l = round((465 - bx0) / bw, 3)
pill_r = round(1 - (1105 - bx0) / bw, 3)
pill_t = round((690 - by0) / bh, 3)
pill_h = round((830 - 690) / bh, 3)
print(json.dumps(dict(aspect=f"{w}/{h}", nameCenter=name_cy,
                      pillTop=pill_t, pillH=pill_h, pillLeft=pill_l, pillRight=pill_r)))

comp_path = "src/features/admin/dashboard/PodiumCard.tsx"
s = open(comp_path).read()
import re
m = re.search(r"podium/\$\{rank\}\.png\?v=(\d+)", s)
s = s.replace(m.group(0), f"podium/${{rank}}.png?v={int(m.group(1)) + 1}")
# gold LAYOUT: the measured fractions; no shadow; opaque pill
import re as re2
line = re.search(r"  1: \{[^\n]*", s)
new_line = ('  1: { aspect: "' + f"{w}/{h}" + '", nameCenter: ' + str(name_cy) +
            ', nameLeft: 0.06, nameRight: 0.06, panelTop: 0.0, panelBottom: 0.0, pillTop: ' + str(pill_t) +
            ', pillH: ' + str(pill_h) + ', pillLeft: ' + str(pill_l) + ', pillRight: ' + str(pill_r) +
            ', shadow: "none", pillBg: "rgba(255,252,236,1)" },')
s = s[:line.start()] + new_line + s[line.end():]
open(comp_path, "w").write(s)
print("busted to v" + str(int(m.group(1)) + 1))

bg2 = Image.new("RGBA", img.size, (246, 247, 250, 255))
bg2.paste(img, (0, 0), img)
bg2.convert("RGB").save("/tmp/z-gold-onlycard.png")
