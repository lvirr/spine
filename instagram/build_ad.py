"""Build 9:16 IG reel ad from 16:9 source: crop, big texts, scrolling ticker, CTA button.
Usage: instagram/.venv/bin/python instagram/build_ad.py   (run from spine root)
Reads: instagram/coach_launch.mp4  Writes: instagram/soul_creatine_ad_9x16.avi (MJPG, no audio)
"""
import cv2
import numpy as np

SRC = "instagram/coach_launch.mp4"
OUT = "instagram/soul_creatine_ad_9x16.avi"
W, H, FPS = 720, 1280, 24

YELLOW = (0, 215, 255)
WHITE = (255, 255, 255)
GREEN = (30, 200, 30)
BLACK = (0, 0, 0)
RED = (30, 30, 255)


def text(img, s, org, scale, color, thick=3, bg=True):
    (tw, th), _ = cv2.getTextSize(s, cv2.FONT_HERSHEY_DUPLEX, scale, thick)
    x, y = org
    if bg:
        cv2.rectangle(img, (x - 12, y - th - 14), (x + tw + 12, y + 12), BLACK, -1)
    cv2.putText(img, s, (x, y), cv2.FONT_HERSHEY_DUPLEX, scale, color, thick, cv2.LINE_AA)


def centered(img, s, y, scale, color, thick=3):
    (tw, _), _ = cv2.getTextSize(s, cv2.FONT_HERSHEY_DUPLEX, scale, thick)
    text(img, s, ((W - tw) // 2, y), scale, color, thick)


cap = cv2.VideoCapture(SRC)
sw = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
sh = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
print(f"src {sw}x{sh} {total}fr")

fourcc = cv2.VideoWriter_fourcc(*"MJPG")
out = cv2.VideoWriter(OUT, fourcc, FPS, (W, H))
assert out.isOpened(), "writer failed to open"
crop_w = int(sh * 9 / 16)
x0 = (sw - crop_w) // 2

ticker = "100% NATURAL  *  ORGANIC ONLY  *  CREATINE + ASHWAGANDHA  *  NO CHEMICALS  *  "
for i in range(total):
    ok, frame = cap.read()
    if not ok:
        break
    t = i / FPS
    crop = frame[:, x0:x0 + crop_w]
    img = cv2.resize(crop, (W, H), interpolation=cv2.INTER_LINEAR)

    # scrolling ticker top (phrase tiled seamlessly)
    phrase = "100% NATURAL  *  ORGANIC ONLY  *  CREATINE + ASHWAGANDHA  *  "
    (pw, _), _ = cv2.getTextSize(phrase, cv2.FONT_HERSHEY_DUPLEX, 1.0, 2)
    off = int((t * 220) % pw)
    cv2.rectangle(img, (0, 0), (W, 64), BLACK, -1)
    x = -off
    while x < W:
        cv2.putText(img, phrase, (x, 44), cv2.FONT_HERSHEY_DUPLEX, 1.0, YELLOW, 2, cv2.LINE_AA)
        x += pw

    if t < 2.2:  # HOOK
        pulse = 1 + 0.06 * np.sin(t * 12)
        s = "STOP! 15 PILLS?"
        sc = 1.7 * pulse
        (tw, _), _ = cv2.getTextSize(s, cv2.FONT_HERSHEY_DUPLEX, sc, 4)
        text(img, s, ((W - tw) // 2, 560), sc, RED, 4)
        centered(img, "YOU NEED 2.", 660, 1.7, WHITE, 4)
    elif t < 5.2:  # PRODUCT
        centered(img, "2 NATURAL", 480, 1.8, YELLOW, 4)
        centered(img, "INGREDIENTS:", 560, 1.8, YELLOW, 4)
        centered(img, "CREATINE 5g", 700, 1.5, WHITE, 4)
        centered(img, "+ ASHWAGANDHA", 780, 1.5, WHITE, 4)
    else:  # BENEFITS
        centered(img, "+STRENGTH", 500, 1.8, YELLOW, 4)
        centered(img, "+RECOVERY", 590, 1.8, YELLOW, 4)
        centered(img, "-STRESS", 680, 1.8, WHITE, 4)

    if t >= 6.5:  # CTA button (pulsing)
        pulse = 1 + 0.08 * np.sin(t * 10)
        bw, bh = int(460 * pulse), int(110 * pulse)
        bx, by = (W - bw) // 2, 950
        cv2.rectangle(img, (bx, by), (bx + bw, by + bh), GREEN, -1)
        cv2.rectangle(img, (bx, by), (bx + bw, by + bh), WHITE, 4)
        s = "I WANT THIS"
        (tw, th), _ = cv2.getTextSize(s, cv2.FONT_HERSHEY_DUPLEX, 1.6, 4)
        cv2.putText(img, s, (bx + (bw - tw) // 2, by + (bh + th) // 2),
                    cv2.FONT_HERSHEY_DUPLEX, 1.6, WHITE, 4, cv2.LINE_AA)
        centered(img, "allibuild.com/dpstore", 1120, 1.2, YELLOW, 3)

    out.write(img)

cap.release()
out.release()
print("wrote", OUT)
