"""Overlay Canva-style benefits text on Soul's board. Reads avatar/soul_board.png."""
import glob
from PIL import Image, ImageDraw, ImageFont

SRC = "avatar/soul_board.png"
OUT = "instagram/soul_board_post.png"


def font(size, bold=True):
    cands = [
        "/Library/Fonts/Arial Bold.ttf" if bold else "/Library/Fonts/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    for c in cands:
        try:
            return ImageFont.truetype(c, size)
        except Exception:
            pass
    return ImageFont.load_default()


PINK = (255, 20, 120)
BLACK = (15, 15, 15)

im = Image.open(SRC).convert("RGB")
d = ImageDraw.Draw(im)

d.text((80, 430), "WHAT", font=font(120), fill=BLACK)
d.text((80, 560), "YOU GAIN", font=font(120), fill=PINK)

bullets = ["CHEST + ARMS", "CORE OF STEEL", "EXPLOSIVE POWER", "ZERO EQUIPMENT"]
y = 800
for b in bullets:
    d.text((80, y), b, font=font(60), fill=BLACK)
    y += 140

d.text((80, 1430), "TYSON PUSH-UP ROUTINE", font=font(46), fill=BLACK)
d.text((80, 1500), "@soultraineragent", font=font(60), fill=PINK)

im.save(OUT)
im.resize((im.width // 2, im.height // 2)).save("avatar/soul_board_post_small.jpg")
print("wrote", OUT)
