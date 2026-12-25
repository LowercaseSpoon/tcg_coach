"""Find cards in an image, straighten them and match them against the reference pool."""
import json, pathlib
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np

C = pathlib.Path(__file__).parent / 'cache'
W, H = 300, 412
ASPECT = 600 / 825


# ---------- step 1: find cards ----------
def order(q):
    """Clockwise corners, starting so that the first side is a short one (the card's top or bottom)."""
    q = np.float32(q).reshape(4, 2); c = q.mean(0)
    q = q[np.argsort(np.arctan2(*(q - c).T[::-1]))]
    return q if np.linalg.norm(q[0] - q[1]) < np.linalg.norm(q[1] - q[2]) else np.roll(q, -1, 0)


def iou(a, b):
    inter = cv2.intersectConvexConvex(np.float32(a), np.float32(b))[0]
    return inter / (cv2.contourArea(np.float32(a)) + cv2.contourArea(np.float32(b)) - inter + 1e-6)


def overlap_frac(a, b):
    a, b = np.float32(a).reshape(4, 2), np.float32(b).reshape(4, 2)
    smaller = min(cv2.contourArea(a), cv2.contourArea(b))
    if smaller <= 0: return 0.0
    return float(cv2.intersectConvexConvex(a, b)[0]) / smaller


def background_colour(img):
    border = np.concatenate([img[:6].reshape(-1, 3), img[-6:].reshape(-1, 3), img[:, :6].reshape(-1, 3), img[:, -6:].reshape(-1, 3)])
    return np.median(border.astype(np.float32), 0)


def outline_mask(img, q):
    mask = np.zeros(img.shape[:2], np.uint8)
    cv2.fillConvexPoly(mask, np.int32(np.round(np.float32(q).reshape(4, 2))), 1)
    return mask.astype(bool)


def background_share(img, selected, bg, tol=34):
    pix = img[selected].astype(np.float32)
    if len(pix) < 20: return 0.0
    return float((np.linalg.norm(pix - bg, axis=1) < tol).mean())


def border_fit(img, q, bg, band=16, tol=34):
    """Share of the outline that sits on a card-to-background edge, allowing a small fit error."""
    q = order(q); side = min(float(np.linalg.norm(q[1] - q[0])), float(np.linalg.norm(q[3] - q[0])))
    band = max(4, int(round(band * side / W))); good = total = 0; h, w = img.shape[:2]
    for i in range(4):
        p0, p1 = q[i], q[(i + 1) % 4]; vec = p1 - p0; length = float(np.linalg.norm(vec))
        normal = np.float32([-vec[1], vec[0]]) / (length + 1e-6); mid = (p0 + p1) / 2
        if cv2.pointPolygonTest(q, (float(mid[0] + normal[0] * 3), float(mid[1] + normal[1] * 3)), False) > 0: normal = -normal
        for t in np.linspace(0.12, 0.88, max(10, int(length // 8))):
            p = p0 + vec * t; total += 1; hit = False
            for d in range(-band, band + 1):
                xo, yo = np.round(p + normal * (d + 4)).astype(int); xi, yi = np.round(p + normal * (d - 4)).astype(int)
                if not (0 <= xo < w and 0 <= yo < h and 0 <= xi < w and 0 <= yi < h): continue
                out, inn = img[yo, xo].astype(np.float32), img[yi, xi].astype(np.float32)
                if np.linalg.norm(out - bg) < tol and np.linalg.norm(inn - bg) >= tol: hit = True; break
            good += hit
    return good / max(total, 1)


def picture_agree(img, a, b):
    best = -1.0
    for ra in (0, 1):
        ta = thumb(straighten(img, a, ra))
        for rb in (0, 1): best = max(best, float(ta @ thumb(straighten(img, b, rb))))
    return best


def same_card(img, a, b):
    """True when two outlines are the same physical card. Card ID is not used."""
    if overlap_frac(a, b) < 0.50: return False  # pile overlap of about a third stays two cards
    if picture_agree(img, a, b) >= 0.80: return True
    bg = background_colour(img); ma, mb = outline_mask(img, a), outline_mask(img, b)
    only_a, only_b = background_share(img, ma & ~mb, bg), background_share(img, mb & ~ma, bg)
    if max(only_a, only_b) >= 0.70 and min(only_a, only_b) <= 0.25: return True  # the extra outline hangs off the card
    fa, fb = border_fit(img, a, bg), border_fit(img, b, bg)
    return max(fa, fb) >= 0.55 and min(fa, fb) <= 0.42 and max(fa, fb) - min(fa, fb) >= 0.20


def merge_same(qs, img=None, index=None):
    """Keep one outline per physical card. Two copies side by side, or two overlapping different cards, stay separate."""
    if len(qs) < 2: return list(qs)
    if img is not None and index is not None:
        looks = np.stack([thumb(straighten(img, q, r)) for q in qs for r in (0, 1)]) @ index.t.T
        score = looks.max(1).reshape(-1, 2).max(1)
        rank = sorted(range(len(qs)), key=lambda i: (-float(score[i]), cv2.contourArea(np.float32(qs[i])), i))
    elif img is not None:
        bg = background_colour(img)
        rank = sorted(range(len(qs)), key=lambda i: (-border_fit(img, qs[i], bg), cv2.contourArea(np.float32(qs[i])), i))
    else:
        rank = sorted(range(len(qs)), key=lambda i: (cv2.contourArea(np.float32(qs[i])), i))
    kept = []
    for i in rank:
        if img is None: duplicate = any(overlap_frac(qs[i], qs[k]) >= 0.98 for k in kept)
        else: duplicate = any(same_card(img, qs[i], qs[k]) for k in kept)
        if not duplicate: kept.append(i)
    return [qs[i] for i in sorted(kept)]


def outlines(img):
    """Every roughly card-shaped outline, including wrong ones such as artwork boxes or the whole binder page."""
    s = 1000 / max(img.shape[:2]); small = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(cv2.medianBlur(small, 5), cv2.COLOR_BGR2LAB); maps = []
    hsv = cv2.cvtColor(cv2.medianBlur(small, 5), cv2.COLOR_BGR2HSV)
    border = np.concatenate([lab[:6].reshape(-1, 3), lab[-6:].reshape(-1, 3), lab[:, :6].reshape(-1, 3), lab[:, -6:].reshape(-1, 3)])
    inner = cv2.kmeans(lab[::8, ::8].reshape(-1, 3).astype(np.float32), 5, None, (3, 20, 1), 2, cv2.KMEANS_PP_CENTERS)[2]
    for ref in [np.median(border, 0), *inner]:  # distance from each main colour: one of them is the background
        dist = np.linalg.norm(lab.astype(np.float32) - ref, axis=2)
        for t in (7, 11, 16, 24, 36): maps.append((dist > t).astype(np.uint8) * 255)
    for ch in (*cv2.split(lab), hsv[..., 1]):
        for lo, hi in ((12, 36), (30, 90), (60, 180)):
            e = cv2.Canny(ch, lo, hi); maps += [cv2.dilate(e, np.ones((k, k), np.uint8)) for k in (2, 4)]
        for block in (31, 91): maps.append(cv2.adaptiveThreshold(ch, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, block, -3))
    area, found = small.shape[0] * small.shape[1], []
    for m in maps:
        for v in (m, 255 - m, cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)), cv2.morphologyEx(255 - m, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))):
            for c in cv2.findContours(v, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)[0]:
                if len(c) < 4: continue
                hull = cv2.convexHull(c); a = cv2.contourArea(hull)
                if a < area * 0.015 or a > area * 0.95: continue
                box = cv2.boxPoints(cv2.minAreaRect(hull)); shapes = [box]
                for eps in (0.02, 0.04, 0.06):
                    poly = cv2.approxPolyDP(hull, eps * cv2.arcLength(hull, True), True)
                    if len(poly) == 4: shapes.append(poly); break
                for q in shapes:
                    q = order(q); qa = cv2.contourArea(q)
                    sides = np.linalg.norm(q - np.roll(q, -1, 0), axis=1); ratio = (sides[0] + sides[2]) / (sides[1] + sides[3])
                    if abs(ratio - ASPECT) < 0.12 and 0.85 < a / max(qa, 1) < 1.12: found.append(q)
    kept = []
    for q in found:
        if not any(abs(q - k).max() < 3 for k in kept): kept.append(q)
    return [q / s for q in kept]


def find_cards(img, index, floor=0.45, low=0.2, details=20, known=()):
    """Keep the outlines that look like a known card. Of overlapping outlines, the best-looking one wins.

    Foil and glare lower the quick thumbnail score, so outlines between `low` and `floor` get the slower
    detailed comparison before being rejected. Set low=floor to switch that off."""
    qs = outlines(img)
    if not qs: return []
    looks = np.stack([thumb(straighten(img, q, r)) for q in qs for r in (0, 1)]) @ index.t.T
    score = looks.max(1).reshape(-1, 2).max(1); keep = []; areas = [cv2.contourArea(q) for q in qs]
    clash = lambda i, k: cv2.intersectConvexConvex(qs[i], qs[k])[0] >= 0.3 * min(areas[i], areas[k])
    hidden = lambda i: any(cv2.intersectConvexConvex(qs[i], np.float32(k))[0] >= 0.3 * min(areas[i], cv2.contourArea(np.float32(k))) for k in known)  # already found another way
    order_ = [i for i in np.argsort(-score) if not hidden(i)]
    for i in order_:
        if score[i] < floor: break
        if not any(clash(i, k) for k in keep): keep.append(i)
    usual = np.median([areas[k] for k in keep]) if len(keep) > 2 else None; tried = []
    for i in order_:
        if score[i] >= floor: continue
        if score[i] < low or len(tried) >= 80: break
        if usual and not 0.5 < areas[i] / usual < 2: continue  # cards in one photo are about the same size
        if any(clash(i, k) for k in keep) or sum(iou(qs[i], qs[k]) > 0.8 for k in tried) >= 2: continue
        tried.append(i); index.match([straighten(img, qs[i], 0), straighten(img, qs[i], 1)], 'lite', short=60)
        if index.agree >= details: keep.append(i)
    return [qs[i] for i in keep]


def straighten(img, q, turn=0):
    q = np.roll(np.float32(q), -2 * turn, 0)
    return cv2.warpPerspective(img, cv2.getPerspectiveTransform(q, np.float32([[0, 0], [W, 0], [W, H], [0, H]])), (W, H), flags=cv2.INTER_AREA)


# ---------- step 2: identify ----------
def thumb(card):
    """Tiny picture with lighting differences removed. Compared by correlation."""
    x = cv2.resize(cv2.cvtColor(card, cv2.COLOR_BGR2LAB), (24, 33), interpolation=cv2.INTER_AREA).astype(np.float32)[1:-1, 1:-1]
    x -= cv2.GaussianBlur(x, (0, 0), 8); x /= x.std((0, 1)) + 4
    v = x.ravel(); return v / (np.linalg.norm(v) + 1e-6)


class Dino:
    def __init__(self):
        import onnxruntime as ort
        self.s = ort.InferenceSession(str(C / 'model' / 'dinov2_small_q.onnx'), providers=['CPUExecutionProvider'])

    def __call__(self, cards):
        x = np.stack([cv2.cvtColor(cv2.resize(c, (224, 224), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB) for c in cards]).astype(np.float32) / 255
        x = ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).transpose(0, 3, 1, 2).astype(np.float32)
        o = self.s.run(None, {self.s.get_inputs()[0].name: x})[0]; v = np.concatenate([o[:, 0], o[:, 1:].mean(1)], 1)
        return v / np.linalg.norm(v, axis=1, keepdims=True)


class Index:
    def __init__(self, dino=None):
        if not (C / 'pool.json').exists(): raise SystemExit('Card data is missing. Run fetch_refs.py first.')
        self.pool = json.loads((C / 'pool.json').read_text()); self.dino = dino; f = C / 'index.npz'
        if f.exists(): z = np.load(f); self.t, self.d = z['t'], z['d']
        if not f.exists() or (dino and not len(self.d)):
            load = lambda j: cv2.resize(self.image(j), (W, H), interpolation=cv2.INTER_CUBIC)
            with ThreadPoolExecutor(6) as ex: self.t = np.float32(list(ex.map(lambda j: thumb(load(j)), range(len(self.pool)))))
            # The DINOv2 part is only needed for the 'dino' and 'combined' methods, and is slow to build.
            self.d = np.concatenate([dino([load(j) for j in range(i, min(i + 32, len(self.pool)))]) for i in range(0, len(self.pool), 32)]).astype(np.float32) if dino else np.zeros((0, 0), np.float32)
            np.savez(f, t=self.t, d=self.d)
        self.sift = cv2.SIFT_create(400); self.cache = {}

    def image(self, i): return cv2.imread(str(C / 'low' / f"{self.pool[i]['key']}.webp"))

    def features(self, i):
        if i not in self.cache: self.cache[i] = self.sift.detectAndCompute(cv2.cvtColor(cv2.resize(self.image(i), (W, H), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2GRAY), None)
        return self.cache[i]

    def match(self, cards2, method, k=10, extra=(), short=30):
        """cards2 = the same card straightened both ways up. Returns pool indexes, best first."""
        st = np.stack([self.t @ thumb(c) for c in cards2]).max(0)
        if method == 'thumb': return np.argsort(-st)[:k]
        lite = method == 'lite'
        sd = st * 0 if lite else (self.dino(cards2) @ self.d.T).max(0)
        if method == 'dino': return np.argsort(-sd)[:k]
        shortlist = list(dict.fromkeys([*extra, *np.argsort(-st)[:short if lite else 15], *([] if lite else np.argsort(-sd)[:15])]))  # shortlist from both, then compare details
        q = [self.sift.detectAndCompute(cv2.cvtColor(c, cv2.COLOR_BGR2GRAY), None) for c in cards2]; out, sift, turn = [], {}, {}
        for i in shortlist:
            kp, de = self.features(i); best = 0
            for way, (kq, dq) in enumerate(q):
                if dq is None or de is None or len(kq) < 4: continue
                g = [m[0] for m in cv2.BFMatcher().knnMatch(dq, de, k=2) if len(m) == 2 and m[0].distance < 0.8 * m[1].distance]
                # Both images are already straightened, so matching details must sit in the same place.
                n = sum(np.hypot(*np.subtract(kq[m.queryIdx].pt, kp[m.trainIdx].pt)) < 12 for m in g)
                if n > best: best, turn[i] = n, way
            sift[i] = best; out.append((best + 10 * float(st[i]) + 10 * float(sd[i]), i))
        ranked = [i for _, i in sorted(out, key=lambda x: -x[0])][:k]; self.agree = sift[ranked[0]]  # matching details: the confidence
        self.agrees, self.turn = sift, turn.get(ranked[0], 0)
        return ranked
