"""Render VAMO's dotted processing globe as PNG frames for a looping H.264 video.

Fixed screen-space dot grid (like the reference globe.mp4); the Earth turns underneath it.
The frame is the airplane-window card's full area, on the app canvas colour, so the video
fills the window edge to edge (no seam between video and UI colour).
Land: Natural Earth 1:110m (public domain). Colours from mobile/constants/theme.ts.
usage: python render_globe_video.py <land.geojson> <frames dir>
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

LAND_PATH, OUT_DIR = sys.argv[1], sys.argv[2]
os.makedirs(OUT_DIR, exist_ok=True)

W, H = 440, 540        # window aspect (shown at 176 x 216 pt -> 2.5x)
SS = 3                 # supersampling for anti-aliased dots
R = W * 0.43           # globe radius
PITCH = (2 * R) / 46   # ~46 dots across, like the reference
FPS = 30
FRAMES = 12 * FPS      # 12 s per rotation, seamless loop
LAT0 = math.radians(18)  # look slightly north: most land is in the northern hemisphere

CANVAS = (8, 18, 24)           # Colors.canvas #081218
IVORY = np.array([251, 244, 227], float)
ICY = np.array([166, 220, 248], float)
BG = np.array(CANVAS, float)

# --- land mask (equirectangular), lightly blurred so dots grow/shrink smoothly at coastlines ---
MW, MH = 2048, 1024
mask = Image.new('L', (MW, MH), 0)
draw = ImageDraw.Draw(mask)
geo = json.load(open(LAND_PATH, encoding='utf-8'))


def ring_px(ring):
    return [((lon + 180) / 360 * MW, (90 - lat) / 180 * MH) for lon, lat in ring]


for feat in geo['features']:
    g = feat['geometry']
    for poly in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']):
        draw.polygon(ring_px(poly[0]), fill=255)
        for hole in poly[1:]:
            draw.polygon(ring_px(hole), fill=0)
land = np.asarray(mask.filter(ImageFilter.GaussianBlur(3)), float) / 255.0

# --- fixed dot grid inside the disc -------------------------------------------------------------
cx, cy = W / 2, H / 2
n = int(R / PITCH)
pts = np.array([(i * PITCH, j * PITCH) for j in range(-n, n + 1) for i in range(-n, n + 1)
                if (i * PITCH) ** 2 + (j * PITCH) ** 2 <= (R - PITCH * 0.3) ** 2])
u, v = pts[:, 0] / R, -pts[:, 1] / R
rho = np.sqrt(u * u + v * v)
z = np.sqrt(np.clip(1 - rho * rho, 0, 1))
cang = np.arcsin(np.clip(rho, 0, 1))
safe = np.where(rho == 0, 1, rho)
lat = np.arcsin(np.clip(np.cos(cang) * math.sin(LAT0) + v * np.sin(cang) * math.cos(LAT0) / safe, -1, 1))
dlon = np.arctan2(u * np.sin(cang), safe * math.cos(LAT0) * np.cos(cang) - v * math.sin(LAT0) * np.sin(cang))
lat = np.where(rho == 0, LAT0, lat)
dlon = np.where(rho == 0, 0, dlon)
shade = 0.3 + 0.7 * z ** 0.55   # limb darkening for depth


def sample(lon_rad):
    fx = ((np.degrees(lon_rad) + 180) % 360) / 360 * MW - 0.5
    fy = (90 - np.degrees(lat)) / 180 * MH - 0.5
    x0, y0 = np.floor(fx).astype(int), np.clip(np.floor(fy).astype(int), 0, MH - 2)
    tx, ty = fx - x0, np.clip(fy - y0, 0, 1)
    x0 %= MW
    x1 = (x0 + 1) % MW
    a = land[y0, x0] * (1 - tx) + land[y0, x1] * tx
    b = land[y0 + 1, x0] * (1 - tx) + land[y0 + 1, x1] * tx
    return a * (1 - ty) + b * ty


for k in range(FRAMES):
    lon0 = math.radians(20) - 2 * math.pi * k / FRAMES   # surface drifts west -> east, like Earth
    cov = np.clip(sample(lon0 + dlon) * 1.5 - 0.25, 0, 1)
    img = Image.new('RGB', (W * SS, H * SS), CANVAS)
    d = ImageDraw.Draw(img)
    for (x, y), cv, sh in zip(pts, cov, shade):
        rad = (0.15 + (0.36 - 0.15) * cv) * PITCH * (0.72 + 0.28 * sh)
        alpha = (0.46 + (0.96 - 0.46) * cv) * sh
        col = (ICY * (1 - cv) + IVORY * cv) * alpha + BG * (1 - alpha)   # pre-blended on the canvas
        px, py, rr = (cx + x) * SS, (cy + y) * SS, rad * SS
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=tuple(col.astype(int)))
    img.resize((W, H), Image.LANCZOS).save(os.path.join(OUT_DIR, f'f{k:04d}.png'))
print('dots', len(pts), 'frames', FRAMES)
