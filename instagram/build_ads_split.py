"""Build 2 split 9:16 IG reel ads from 16:9 source (Soul identity preserved).
Post 1 ENERGY, Post 2 MUSCLE. Both CTA -> allibuild.com/dpstore.
Usage: instagram/.venv/bin/python instagram/build_ads_split.py
"""
import cv2
import numpy as np
import os

SRC = "instagram/coach_launch.mp4"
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


VARIANTS = {
    "energy": {
        "out": "instagram/soul_energy_ad_9x16.mp4",
        "ticker": "100% NATURAL  *  ENERGY BOOST  *  CREATINE + CORDYCEPS  *  NO COFFEE CRASH  *  ",
        "hook": ("3PM CRASH?", "STOP COFFEE!"),
        "product": ("2 NATURAL", "INGREDIENTS:", "CREATINE 5g", "+ CORDYCEPS"),
        "benefits": ("+ENERGY", "+FOCUS", "-JITTERS"),
        "cta": "I WANT ENERGY",
    },
    "muscle": {
        "out": "instagram/soul_muscle_ad_9x16.mp4",
        "ticker": "100% NATURAL  *  MUSCLE GROWTH  *  CREATINE + PROTEIN  *  NO CHEMICALS  *  ",
        "hook": ("NO PUMP?", "NO GROWTH."),
        "product": ("2 NATURAL", "INGREDIENTS:", "CREATINE 5g", "+ WHEY ISOLATE"),
        "benefits": ("+STRENGTH", "+RECOVERY", "+SLEEP"),
        "cta": "I WANT GROWTH",
    },
}

CAPTIONS = {
    "energy": """3PM crash? Stop coffee ☕❌

Soul energy stack: Creatine 5g + Cordyceps daily = steady energy, focus, no jitters.

I get mine here → allibuild.com/dpstore (link in bio)

Comment ENERGY and I'll send you my full morning routine.

#naturalenergy #creatine #cordyceps #gymover30 #soultraineragent""",
    "muscle": """No pump? No growth.

15 pills won't build muscle. Creatine 5g + Whey Isolate + sleep will.

I get mine here → allibuild.com/dpstore (link in bio)

Comment GROW and I'll send you my Tyson push-up + muscle plan.

#musclegrowth #creatinemonohydrate #wheyisolate #pushupchallenge #soultraineragent""",
}


def build_one(cfg):
    cap = cv2.VideoCapture(SRC)
    sw = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    sh = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    fourcc = cv2.VideoWriter_fourcc(*"avc1")
    out = cv2.VideoWriter(cfg["out"], fourcc, FPS, (W, H))
    assert out.isOpened(), f"writer failed for {cfg['out']}"
    crop_w = int(sh * 9 / 16)
    x0 = (sw - crop_w) // 2
    phrase = cfg["ticker"]
    (pw, _), _ = cv2.getTextSize(phrase, cv2.FONT_HERSHEY_DUPLEX, 1.0, 2)
    for i in range(total):
        ok, frame = cap.read()
        if not ok:
            break
        t = i / FPS
        crop = frame[:, x0:x0 + crop_w]
        img = cv2.resize(crop, (W, H), interpolation=cv2.INTER_LINEAR)
        off = int((t * 220) % pw)
        cv2.rectangle(img, (0, 0), (W, 64), BLACK, -1)
        x = -off
        while x < W:
            cv2.putText(img, phrase, (x, 44), cv2.FONT_HERSHEY_DUPLEX, 1.0, YELLOW, 2, cv2.LINE_AA)
            x += pw
        if t < 2.2:
            pulse = 1 + 0.06 * np.sin(t * 12)
            sc = 1.7 * pulse
            (tw, _), _ = cv2.getTextSize(cfg["hook"][0], cv2.FONT_HERSHEY_DUPLEX, sc, 4)
            text(img, cfg["hook"][0], ((W - tw) // 2, 560), sc, RED, 4)
            centered(img, cfg["hook"][1], 660, 1.7, WHITE, 4)
        elif t < 5.2:
            centered(img, cfg["product"][0], 480, 1.8, YELLOW, 4)
            centered(img, cfg["product"][1], 560, 1.8, YELLOW, 4)
            centered(img, cfg["product"][2], 700, 1.5, WHITE, 4)
            centered(img, cfg["product"][3], 780, 1.5, WHITE, 4)
        else:
            centered(img, cfg["benefits"][0], 500, 1.8, YELLOW, 4)
            centered(img, cfg["benefits"][1], 590, 1.8, YELLOW, 4)
            centered(img, cfg["benefits"][2], 680, 1.8, WHITE, 4)
        if t >= 6.5:
            pulse = 1 + 0.08 * np.sin(t * 10)
            bw, bh = int(460 * pulse), int(110 * pulse)
            bx, by = (W - bw) // 2, 950
            cv2.rectangle(img, (bx, by), (bx + bw, by + bh), GREEN, -1)
            cv2.rectangle(img, (bx, by), (bx + bw, by + bh), WHITE, 4)
            s = cfg["cta"]
            (tw, th), _ = cv2.getTextSize(s, cv2.FONT_HERSHEY_DUPLEX, 1.6, 4)
            cv2.putText(img, s, (bx + (bw - tw) // 2, by + (bh + th) // 2),
                        cv2.FONT_HERSHEY_DUPLEX, 1.6, WHITE, 4, cv2.LINE_AA)
            centered(img, "allibuild.com/dpstore", 1120, 1.2, YELLOW, 3)
        out.write(img)
    cap.release()
    out.release()
    print("wrote", cfg["out"])


if __name__ == "__main__":
    # paths are cwd-relative (instagram/...): always run from the project root
    os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    for key, cfg in VARIANTS.items():
        build_one(cfg)
        cap_path = f"instagram/soul_{key}_caption.txt"
        open(cap_path, "w").write(CAPTIONS[key])
        print("wrote", cap_path)
