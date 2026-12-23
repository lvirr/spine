"""10s 9:16 Christmas-fashion reel for @atlassvance. Local only.
Frames via PIL, synth audio via numpy (original, no licensed track), muxed with imageio-ffmpeg."""
import math, os, random, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import imageio_ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = "/Users/lucianvirtic/Downloads/atlas_vance_profile.png"
OUT = f"{HERE}/atlas_vance_xmas_reel_9x16.mp4"
W, H, FPS, DUR = 720, 1280, 30, 10
FONT_B = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
FONT_R = "/System/Library/Fonts/Supplemental/Arial.ttf"
GOLD = (233, 196, 106); CREAM = (250, 244, 232)

def font(path, size):
    try: return ImageFont.truetype(path, size)
    except OSError: return ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", size)

# --- figure: crop transparent PNG to its bbox
fig = Image.open(SRC).convert("RGBA")
fig = fig.crop(fig.getbbox())
fh = 800
fig = fig.resize((int(fig.width * fh / fig.height), fh), Image.LANCZOS)

# --- background: vertical green->red gradient
def make_bg():
    bg = np.zeros((H, W, 3), np.float32)
    top = np.array([10, 46, 31], np.float32); bot = np.array([78, 12, 18], np.float32)
    for y in range(H):
        bg[y, :] = top + (bot - top) * (y / H)
    img = Image.fromarray(bg.astype(np.uint8))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(glow)
    d.ellipse((W*0.1, H*0.28, W*0.9, H*0.88), fill=(233, 196, 106, 70))
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    img = Image.alpha_composite(img.convert("RGBA"), glow)
    return img

BG = make_bg()
rnd = random.Random(7)
flakes = [(rnd.random()*W, rnd.random()*H, 1.5+rnd.random()*3.5, 40+rnd.random()*60, rnd.random()) for _ in range(90)]

TEXT = [  # (start, end, line1, line2, y)
    (0.3, 3.0, "CHRISTMAS", "STYLE", 230),
    (3.2, 5.6, "NAVY · SAND", "· SUEDE", 230),
    (5.8, 8.4, "LAYER IT.", "KEEP IT SHARP.", 230),
]
F_BIG = font(FONT_B, 92); F_SUB = font(FONT_R, 44); F_NAME = font(FONT_B, 58)

def ease(x): x = min(max(x, 0), 1); return 1 - (1 - x) ** 3

def frame(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    # snow
    for x, y, r, sp, ph in flakes:
        yy = (y + t * sp) % H
        xx = (x + 14 * math.sin(t * 1.3 + ph * 6)) % W
        d.ellipse((xx-r, yy-r, xx+r, yy+r), fill=(255, 255, 255, 200))
    # figure with fade-in, zoom, bob
    a = ease(t / 0.6)
    zoom = 1.0 + 0.05 * (t / DUR)
    f = fig.resize((int(fig.width*zoom), int(fig.height*zoom)), Image.LANCZOS)
    alpha = f.getchannel("A").point(lambda v: int(v * a))
    f.putalpha(alpha)
    bob = int(6 * math.sin(t * 2 * math.pi / 2.5))
    x = (W - f.width) // 2
    y = H - f.height - 30 + bob
    img.alpha_composite(f, (max(x, 0), max(y, 0)))
    # text
    for s, e, l1, l2, ty in TEXT:
        if s <= t <= e:
            k = ease((t - s) / 0.4) * ease((e - t) / 0.4)
            ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            od = ImageDraw.Draw(ov)
            c1 = tuple(int(v) for v in CREAM) + (int(255*k),)
            c2 = GOLD + (int(255*k),)
            w1 = od.textlength(l1, font=F_BIG)
            od.text(((W - w1)/2, ty + (1-k)*20), l1, font=F_BIG, fill=c1)
            w2 = od.textlength(l2, font=F_SUB)
            od.text(((W - w2)/2, ty + 115 + (1-k)*20), l2, font=F_SUB, fill=c2)
            img.alpha_composite(ov)
    # brand tag, visible from 8.6s
    if t >= 8.6:
        k = ease((t - 8.6) / 0.5)
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        n = "Atlas Vance"; h = "@atlassvance"
        wn = od.textlength(n, font=F_NAME); wh = od.textlength(h, font=F_SUB)
        od.text(((W-wn)/2, 60), n, font=F_NAME, fill=CREAM + (int(255*k),))
        od.text(((W-wh)/2, 135), h, font=F_SUB, fill=GOLD + (int(255*k),))
        img.alpha_composite(ov)
    return img.convert("RGB")

# --- audio: original synth pad + soft beat, 10s, 44.1kHz mono
SR = 44100
t = np.arange(int(SR * DUR)) / SR
chords = [(220.00, 261.63, 329.63), (174.61, 220.00, 261.63), (261.63, 329.63, 392.00), (196.00, 246.94, 293.66)]
audio = np.zeros_like(t)
seg = DUR / len(chords)
for i, ch in enumerate(chords):
    m = (t >= i*seg) & (t < (i+1)*seg)
    tt = t[m] - i*seg
    env = np.minimum(tt/0.3, 1) * np.minimum((seg - tt)/0.3, 1)
    for fq in ch:
        audio[m] += 0.12 * np.sin(2*np.pi*fq*tt) * env
bpm = 96; beat = 60 / bpm
for b in np.arange(0, DUR, beat):
    i0 = int(b * SR); L = int(0.12 * SR)
    if i0 + L > len(t): break
    tt = np.arange(L) / SR
    thump = np.sin(2*np.pi*(90 - 50*tt/0.12)*tt) * np.exp(-tt*28)
    audio[i0:i0+L] += 0.35 * thump
fade = np.minimum(t/0.5, 1) * np.minimum((DUR - t)/0.8, 1)
audio = np.tanh(audio * fade) * 0.8
pcm = (audio * 32767).astype(np.int16)
wav = f"{HERE}/_audio.wav"
with wave.open(wav, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

# --- video via ffmpeg pipe
ff = imageio_ffmpeg.get_ffmpeg_exe()
n = FPS * DUR
cmd = [ff, "-y", "-loglevel", "error",
       "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
       "-i", wav, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "20",
       "-c:a", "aac", "-b:a", "160k", "-t", str(DUR), "-movflags", "+faststart", OUT]
p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
for i in range(n):
    p.stdin.write(frame(i / FPS).tobytes())
p.stdin.close(); p.wait()
print("wrote", OUT, "rc", p.returncode)
