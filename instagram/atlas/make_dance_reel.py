"""v2: procedural dance + red knit scarf overlay on the Atlas Vance cutout. Local only.
Upper body / legs split at belt, rotated/shifted in counter-phase to a 96 BPM groove."""
import math, os, random, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import imageio_ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = "/Users/lucianvirtic/Downloads/atlas_vance_profile.png"
OUT = f"{HERE}/atlas_vance_dance_reel_9x16.mp4"
W, H, FPS, DUR = 720, 1280, 30, 10
BPM = 96; SWAY_HZ = BPM / 120  # one full sway every 2 beats
FONT_B = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
FONT_R = "/System/Library/Fonts/Supplemental/Arial.ttf"
GOLD = (233, 196, 106); CREAM = (250, 244, 232)
def font(p, s):
    try: return ImageFont.truetype(p, s)
    except OSError: return ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", s)

# figure
fig = Image.open(SRC).convert("RGBA")
fig = fig.crop(fig.getbbox())
FH = 800
fig = fig.resize((int(fig.width * FH / fig.height), FH), Image.LANCZOS)
FW = fig.width
NECK_Y = int(0.165 * FH)
BELT_Y = int(0.385 * FH)

# red knit scarf: wrapped at neck, drawn onto the figure (moves with the upper body)
sc = fig.copy()
d = ImageDraw.Draw(sc, "RGBA")
cx = FW // 2
band = [(cx - 0.055*FW, NECK_Y - 4), (cx + 0.055*FW, NECK_Y - 4),
        (cx + 0.07*FW, NECK_Y + 22), (cx - 0.07*FW, NECK_Y + 22)]
d.polygon(band, fill=(168, 22, 32, 255))
for k in range(-3, 4):  # knit rib lines
    y = NECK_Y + 2 + k*0 + (k+3)*4
    d.line([(cx - 0.065*FW, y), (cx + 0.065*FW, y)], fill=(120, 12, 22, 255), width=2)
# tail hanging down the chest, slightly off-centre
tail = [(cx + 0.02*FW, NECK_Y + 16), (cx + 0.09*FW, NECK_Y + 16),
        (cx + 0.10*FW, NECK_Y + 130), (cx + 0.03*FW, NECK_Y + 140)]
d.polygon(tail, fill=(168, 22, 32, 255))
fig = sc
upper = fig.crop((0, 0, FW, BELT_Y + 6))
lower = fig.crop((0, BELT_Y, FW, FH))

def make_bg():
    bg = np.zeros((H, W, 3), np.float32)
    top = np.array([10, 46, 31], np.float32); bot = np.array([78, 12, 18], np.float32)
    for y in range(H): bg[y, :] = top + (bot - top) * (y / H)
    img = Image.fromarray(bg.astype(np.uint8)).convert("RGBA")
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((W*0.1, H*0.4, W*0.9, H*0.95), fill=(233, 196, 106, 70))
    return Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(120)))
BG = make_bg()
rnd = random.Random(7)
flakes = [(rnd.random()*W, rnd.random()*H, 1.5+rnd.random()*3.5, 40+rnd.random()*60, rnd.random()) for _ in range(90)]
TEXT = [(0.3, 3.0, "CHRISTMAS", "STYLE", 230), (3.2, 5.6, "NAVY · SAND", "· SUEDE", 230),
        (5.8, 8.4, "LAYER IT.", "RED SCARF. KEEP IT SHARP.", 230)]
F_BIG = font(FONT_B, 92); F_SUB = font(FONT_R, 44); F_NAME = font(FONT_B, 58)
def ease(x): x = min(max(x, 0), 1); return 1 - (1 - x) ** 3

def frame(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    for x, y, r, sp, ph in flakes:
        yy = (y + t * sp) % H; xx = (x + 14*math.sin(t*1.3 + ph*6)) % W
        d.ellipse((xx-r, yy-r, xx+r, yy+r), fill=(255, 255, 255, 200))
    ph = 2*math.pi*SWAY_HZ*t
    a = ease(t / 0.6)
    # body: upper sways one way, legs counter-step; bob on the beat
    up_rot = 7 * math.sin(ph)
    up_dx = 14 * math.sin(ph)
    lo_dx = -18 * math.sin(ph)
    lo_rot = -4 * math.sin(ph)
    bob = int(10 * abs(math.sin(ph)))  # bounce on each half-sway
    up = upper.rotate(up_rot, resample=Image.BICUBIC, expand=True,
                     center=(FW/2, BELT_Y))
    lo = lower.rotate(lo_rot, resample=Image.BICUBIC, expand=True, center=(FW/2, 0))
    comp = Image.new("RGBA", (FW + 80, FH + 20), (0, 0, 0, 0))
    comp.alpha_composite(lo, (40 + int(lo_dx) + (FW - lo.width)//2, BELT_Y - 2))
    comp.alpha_composite(up, (40 + int(up_dx) + (FW - up.width)//2, BELT_Y - up.height + BELT_Y + 2 - 2 + 0))
    # upper placed so its belt edge meets lower top; recompute via bottom alignment
    comp = Image.new("RGBA", (FW + 80, FH + 20), (0, 0, 0, 0))
    comp.alpha_composite(up, (40 + int(up_dx) + (FW - up.width)//2, 0))
    comp.alpha_composite(lo, (40 + int(lo_dx) + (FW - lo.width)//2, BELT_Y))
    alpha = comp.getchannel("A").point(lambda v: int(v * a))
    comp.putalpha(alpha)
    x = (W - comp.width)//2
    y = H - comp.height - 20 - bob
    img.alpha_composite(comp, (x, y))
    for s, e, l1, l2, ty in TEXT:
        if s <= t <= e:
            k = ease((t-s)/0.4) * ease((e-t)/0.4)
            ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
            w1 = od.textlength(l1, font=F_BIG); od.text(((W-w1)/2, ty + (1-k)*20), l1, font=F_BIG, fill=CREAM + (int(255*k),))
            w2 = od.textlength(l2, font=F_SUB); od.text(((W-w2)/2, ty + 115 + (1-k)*20), l2, font=F_SUB, fill=GOLD + (int(255*k),))
            img.alpha_composite(ov)
    if t >= 8.6:
        k = ease((t-8.6)/0.5)
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
        n = "Atlas Vance"; h = "@atlassvance"
        od.text(((W-od.textlength(n, font=F_NAME))/2, 60), n, font=F_NAME, fill=CREAM + (int(255*k),))
        od.text(((W-od.textlength(h, font=F_SUB))/2, 135), h, font=F_SUB, fill=GOLD + (int(255*k),))
        img.alpha_composite(ov)
    return img.convert("RGB")

# audio: same original synth loop, plus a kick on every beat
SR = 44100
t = np.arange(int(SR*DUR)) / SR
chords = [(220.00, 261.63, 329.63), (174.61, 220.00, 261.63), (261.63, 329.63, 392.00), (196.00, 246.94, 293.66)]
audio = np.zeros_like(t); seg = DUR/len(chords)
for i, ch in enumerate(chords):
    m = (t >= i*seg) & (t < (i+1)*seg); tt = t[m] - i*seg
    env = np.minimum(tt/0.3, 1) * np.minimum((seg-tt)/0.3, 1)
    for fq in ch: audio[m] += 0.12 * np.sin(2*np.pi*fq*tt) * env
beat = 60/BPM
for b in np.arange(0, DUR, beat):
    i0 = int(b*SR); L = int(0.12*SR)
    if i0+L > len(t): break
    tt = np.arange(L)/SR
    audio[i0:i0+L] += 0.35 * np.sin(2*np.pi*(90 - 50*tt/0.12)*tt) * np.exp(-tt*28)
fade = np.minimum(t/0.5, 1) * np.minimum((DUR-t)/0.8, 1)
audio = np.tanh(audio*fade)*0.8
wav = f"{HERE}/_audio2.wav"
with wave.open(wav, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((audio*32767).astype(np.int16).tobytes())

ff = imageio_ffmpeg.get_ffmpeg_exe()
cmd = [ff, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
       "-i", "-", "-i", wav, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "20",
       "-c:a", "aac", "-b:a", "160k", "-t", str(DUR), "-movflags", "+faststart", OUT]
p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
for i in range(FPS*DUR): p.stdin.write(frame(i/FPS).tobytes())
p.stdin.close(); p.wait()
print("wrote", OUT, "rc", p.returncode)
