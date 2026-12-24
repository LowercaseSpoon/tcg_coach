"""Imitation bulk scans with known answers: feeder, flatbed, binder and table.
These are built from clean card art, so results are a best case and not a promise about real photos."""
import cv2, numpy as np

CW, CH = 600, 825


def card_mask():
    m = np.zeros((CH, CW), np.uint8); r = 27
    cv2.rectangle(m, (r, 0), (CW - r, CH), 255, -1); cv2.rectangle(m, (0, r), (CW, CH - r), 255, -1)
    for x in (r, CW - r - 1):
        for y in (r, CH - r - 1): cv2.circle(m, (x, y), r, 255, -1)
    return m


MASK = card_mask()
CORNERS = np.float32([[0, 0], [CW, 0], [CW, CH], [0, CH]])


def noise_field(rng, h, w, cells):
    return cv2.resize(rng.random((cells, max(2, cells * w // h))).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)


def paste(canvas, img, quad, shadow=0.0):
    """Warp a card onto the canvas so its corners land on quad (clockwise from the card's own top left)."""
    H = cv2.getPerspectiveTransform(CORNERS, np.float32(quad)); size = (canvas.shape[1], canvas.shape[0])
    m = cv2.warpPerspective(MASK, H, size, flags=cv2.INTER_AREA).astype(np.float32)[..., None] / 255
    if shadow:
        s = cv2.GaussianBlur(np.roll(m[..., 0], (8, 6), (0, 1)), (0, 0), 7)[..., None]
        canvas[:] = canvas * (1 - shadow * s)
    canvas[:] = canvas * (1 - m) + cv2.warpPerspective(img, H, size, flags=cv2.INTER_AREA).astype(np.float32) * m


def rect(cx, cy, w, angle):
    h = w * CH / CW; c, s = np.cos(np.radians(angle)), np.sin(np.radians(angle))
    return [(cx + x * c - y * s, cy + x * s + y * c) for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]


def camera(rng, img, blur, noise, jpeg, tint):
    if blur: img = cv2.GaussianBlur(img, (0, 0), blur)
    img = img * rng.uniform(1 - tint, 1 + tint, 3) * rng.uniform(1 - tint, 1 + tint) + rng.normal(0, noise, img.shape)
    return cv2.imdecode(cv2.imencode('.jpg', np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, jpeg])[1], 1)


def tilt(rng, img, quads, amount):
    h, w = img.shape[:2]; src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    dst = src + rng.uniform(0, amount, (4, 2)).astype(np.float32) * [[w, h], [-w, h], [-w, -h], [w, -h]]
    H = cv2.getPerspectiveTransform(src, np.float32(dst))
    out = cv2.warpPerspective(img, H, (w, h), borderValue=(40, 40, 40))
    return out, [cv2.perspectiveTransform(np.float32([q]), H)[0] for q in quads]


def shade(rng, img, lo, hi):
    h, w = img.shape[:2]; img *= (lo + (hi - lo) * noise_field(rng, h, w, 3).clip(0, 1))[..., None]


def feeder(rng, cards):
    img = np.full((900, 660, 3), rng.uniform(235, 252), np.float32)
    q = rect(330 + rng.uniform(-8, 8), 450 + rng.uniform(-8, 8), 560, rng.normal(0, 1.2) + 180 * rng.integers(2))
    paste(img, cards[0], q, 0.25)
    return camera(rng, img, 0.6, 3, 88, 0.05), [q]


def flatbed(rng, cards):
    img = np.full((2300, 1700, 3), rng.uniform(232, 250), np.float32); quads = []
    for i, c in enumerate(cards):
        r, k = divmod(i, 3)
        q = rect(300 + k * 550 + rng.uniform(-14, 14), 400 + r * 750 + rng.uniform(-14, 14), 490, rng.normal(0, 2.5) + 180 * (rng.random() < 0.15))
        paste(img, c, q, 0.25); quads.append(q)
    return camera(rng, img, 0.7, 3, 88, 0.05), quads


def binder(rng, cards):
    base = rng.uniform(20, 60); img = np.full((2300, 1700, 3), base, np.float32); quads = []
    for i, c in enumerate(cards):
        r, k = divmod(i, 3); cx, cy = 310 + k * 540, 410 + r * 740
        cv2.rectangle(img, (cx - 262, cy - 362), (cx + 262, cy + 362), (base + 28,) * 3, -1)
        q = rect(cx + rng.uniform(-6, 6), cy + rng.uniform(-6, 6), 490, rng.normal(0, 0.8)); paste(img, c, q); quads.append(q)
    haze = noise_field(rng, 2300, 1700, 5).clip(0, 1); img[:] = img * 0.88 + 255 * 0.12 * haze[..., None]
    yy, xx = np.mgrid[0:2300, 0:1700].astype(np.float32)
    for _ in range(rng.integers(3, 7)):  # sleeve glare: bright soft streaks
        a, x0, y0 = rng.uniform(0, np.pi), rng.uniform(0, 1700), rng.uniform(0, 2300)
        d = (xx - x0) * np.sin(a) - (yy - y0) * np.cos(a); along = (xx - x0) * np.cos(a) + (yy - y0) * np.sin(a)
        g = np.exp(-(d / rng.uniform(20, 70)) ** 2 - (along / rng.uniform(150, 450)) ** 2) * rng.uniform(0.6, 1.0)
        img[:] = img * (1 - g[..., None]) + 255 * g[..., None]
    shade(rng, img, 0.75, 1.1); img, quads = tilt(rng, img, quads, 0.07)
    return camera(rng, img, 1.0, 5, 80, 0.12), quads


def table(rng, cards):
    H, W = 1900, 2500
    grain = cv2.resize(rng.random((H // 4, W // 60)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
    img = (np.float32(rng.choice([[60, 95, 140], [120, 150, 175], [70, 70, 75], [90, 60, 50]]))[None, None] * (0.75 + 0.5 * grain[..., None])).astype(np.float32)
    quads = []
    for i, c in enumerate(cards):
        r, k = divmod(i, 3)
        q = rect(480 + k * 740 + rng.uniform(-150, 150), 500 + r * 880 + rng.uniform(-120, 120), 420, rng.uniform(0, 360)); paste(img, c, q, 0.45); quads.append(q)
    shade(rng, img, 0.6, 1.15); img, quads = tilt(rng, img, quads, 0.10)
    return camera(rng, img, 1.1, 6, 80, 0.15), quads


def pile(rng, cards):
    """Overlapping cards: each may hide up to roughly a third of the one below it."""
    H, W = 1500, 2300; img = np.full((H, W, 3), np.float32(rng.choice([[60, 95, 140], [70, 70, 75], [150, 150, 150]])), np.float32); quads = []
    img *= (0.85 + 0.3 * noise_field(rng, H, W, 200))[..., None]
    for i, c in enumerate(cards):
        q = rect(400 + i * 330 + rng.uniform(-20, 20), 750 + rng.uniform(-160, 160), 440, rng.normal(0, 14)); paste(img, c, q, 0.5); quads.append(q)
    shade(rng, img, 0.7, 1.15); img, quads = tilt(rng, img, quads, 0.06)
    return camera(rng, img, 1.0, 5, 80, 0.12), quads


def rough(rng, cards):
    """A bad phone photo of a binder page: out of focus, dim, colour cast, more glare."""
    img, quads = binder(rng, cards); img = img.astype(np.float32); h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for _ in range(4):
        g = np.exp(-((xx - rng.uniform(0, w)) ** 2 + (yy - rng.uniform(0, h)) ** 2) / (2 * rng.uniform(60, 150) ** 2)) * rng.uniform(0.7, 1); img = img * (1 - g[..., None]) + 255 * g[..., None]
    shade(rng, img, 0.4, 1.0)
    return camera(rng, img, 3.0, 10, 60, 0.2), quads


SCENES = {'feeder': (feeder, 1), 'flatbed': (flatbed, 9), 'binder': (binder, 9), 'table': (table, 6), 'pile': (pile, 5), 'rough': (rough, 9)}
