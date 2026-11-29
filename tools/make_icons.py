"""Draw the Blackjack Trainer app icons: a cream spade on a gold chip ring over emerald felt.

Rendered at 4x and downsampled with LANCZOS so the ring and spade edges stay clean.
Outputs land in public/ and public/icons/.
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

EMERALD_TOP = (13, 115, 85)
EMERALD_BOTTOM = (4, 60, 44)
GOLD = (212, 175, 55)
GOLD_LIGHT = (236, 208, 126)
CREAM = (245, 239, 224)
FONT = '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf'
SPADE = '\u2660'
SS = 4  # supersample factor

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public')


def background(w):
    """Vertical felt gradient with a soft spotlight above centre."""
    t = (np.linspace(0.0, 1.0, w) ** 0.9)[:, None]
    arr = np.zeros((w, w, 3), dtype=np.float64)
    for i in range(3):
        arr[:, :, i] = EMERALD_TOP[i] + (EMERALD_BOTTOM[i] - EMERALD_TOP[i]) * t
    yy, xx = np.mgrid[0:w, 0:w]
    r = np.sqrt((xx - w * 0.5) ** 2 + (yy - w * 0.16) ** 2) / (w * 0.72)
    arr += (np.clip(1.0 - r, 0.0, 1.0) ** 2 * 26)[:, :, None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def spade_font(w, target_h):
    """A DejaVu Sans Bold spade sized so the glyph is target_h tall."""
    probe = 200
    font = ImageFont.truetype(FONT, probe)
    box = font.getbbox(SPADE)
    return ImageFont.truetype(FONT, max(1, round(probe * target_h / (box[3] - box[1]))))


def icon(size, scale=1.0, rounded=True, alpha=True):
    w = size * SS
    img = background(w).convert('RGBA')
    draw = ImageDraw.Draw(img)
    cx = cy = w / 2.0

    # Chip ring: a solid gold band with lighter edge ticks, like a real casino chip.
    ring_r = 0.335 * w * scale
    ring_w = max(1, round(0.055 * w * scale))
    draw.ellipse([cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r], outline=GOLD, width=ring_w)
    tick_w = max(1, round(0.022 * w * scale))
    r0, r1 = ring_r - ring_w * 0.55, ring_r + ring_w * 0.55
    for k in range(16):
        a = 2.0 * math.pi * k / 16.0
        draw.line(
            [cx + r0 * math.cos(a), cy + r0 * math.sin(a), cx + r1 * math.cos(a), cy + r1 * math.sin(a)],
            fill=GOLD_LIGHT, width=tick_w,
        )
    inner_r = 0.272 * w * scale
    draw.ellipse([cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r],
                 outline=(GOLD[0], GOLD[1], GOLD[2], 165), width=max(1, round(0.013 * w * scale)))

    # The spade itself, optically centred rather than boxed.
    font = spade_font(w, 0.42 * w * scale)
    box = font.getbbox(SPADE)
    gw, gh = box[2] - box[0], box[3] - box[1]
    draw.text((cx - gw / 2.0 - box[0], cy - gh / 2.0 - box[1] + 0.012 * w * scale),
              SPADE, font=font, fill=CREAM)

    if alpha and rounded:
        radius = round(0.225 * w)
        mask = Image.new('L', (w, w), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, w - 1], radius=radius, fill=255)
        img.putalpha(mask)
    elif not alpha:
        img = img.convert('RGB')

    return img.resize((size, size), Image.LANCZOS)


def favicon_svg():
    """The same mark as vector: rounded felt tile, gold chip ring, cream spade."""
    ticks = '\n'.join(
        f'    <line x1="256" y1="69" x2="256" y2="100" transform="rotate({k * 22.5:.1f} 256 256)"/>'
        for k in range(16)
    )
    spade = (
        'M256 148C268 168 386 216 386 268C386 302 344 318 316 302C300 293 282 296 278 304'
        'L292 360L220 360L234 304C230 296 212 293 196 302C168 318 126 302 126 268'
        'C126 216 244 168 256 148Z'
    )
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Blackjack Trainer">
  <defs>
    <linearGradient id="felt" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0d7355"/>
      <stop offset="1" stop-color="#043c2c"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.16" r="0.72">
      <stop offset="0" stop-color="#2ec39a" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#2ec39a" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="squircle"><rect width="512" height="512" rx="115"/></clipPath>
  </defs>
  <g clip-path="url(#squircle)">
    <rect width="512" height="512" fill="url(#felt)"/>
    <rect width="512" height="512" fill="url(#glow)"/>
    <circle cx="256" cy="256" r="171.5" fill="none" stroke="#d4af37" stroke-width="28"/>
    <g stroke="#ecd07e" stroke-width="11">
{ticks}
    </g>
    <circle cx="256" cy="256" r="139" fill="none" stroke="#d4af37" stroke-opacity="0.65" stroke-width="6.7"/>
    <path d="{spade}" fill="#f5efe0"/>
  </g>
</svg>
'''


def main():
    os.makedirs(os.path.join(ROOT, 'icons'), exist_ok=True)
    with open(os.path.join(ROOT, 'favicon.svg'), 'w', encoding='utf-8') as handle:
        handle.write(favicon_svg())
    # "any": rounded, transparent corners.
    icon(192).save(os.path.join(ROOT, 'icons', 'icon-192.png'))
    icon(512).save(os.path.join(ROOT, 'icons', 'icon-512.png'))
    # maskable: full-bleed square, motif inside the 80% safe circle so any mask shape works.
    icon(512, scale=0.82, rounded=False, alpha=False).save(os.path.join(ROOT, 'icons', 'icon-maskable-512.png'))
    # iOS masks its own squircle and dislikes transparency, so inset the motif and flatten.
    icon(180, scale=0.92, rounded=False, alpha=False).save(os.path.join(ROOT, 'apple-touch-icon.png'))
    # Multi-size .ico keeps a plain /favicon.ico request from 404ing.
    icon(256).save(os.path.join(ROOT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
    for name in ('icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
                 'apple-touch-icon.png', 'favicon.ico', 'favicon.svg'):
        path = os.path.join(ROOT, name)
        print(f'{name}: {os.path.getsize(path)} bytes')


if __name__ == '__main__':
    main()
