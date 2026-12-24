"""Find cards by pieces of their artwork instead of by outline, so overlapping and cluttered cards work too.

Every reference card is stored as a list of 'visual words' (clusters of SIFT details) with their positions. Each
detail in the photo looks up the cards containing the same word and votes for where that card's centre would be, how
large and how rotated. Cards with many votes in one place are checked by fitting them onto the photo (homography)."""
import json, time
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
from scan import C, W, H, order

K, PER = 256, 250  # K*K visual words, details kept per reference card
CORNERS = np.float32([[0, 0], [W, 0], [W, H], [0, H]]).reshape(-1, 1, 2)


def root(d):
    d = d.astype(np.float32); return np.sqrt(d / (d.sum(1, keepdims=True) + 1e-6))


def nearest(x, c, k=1):
    s = x @ c.T * 2 - (c * c).sum(1); return s.argmax(1) if k == 1 else np.argpartition(-s, k, axis=1)[:, :k]


class Words:
    def __init__(self, index):
        self.ix = index; f = C / 'words.npz'
        if not f.exists(): self.build(f)
        z = np.load(f); self.c1, self.c2, w, d = z['c1'], z['c2'], z['w'].astype(np.int64), z['d']
        n = len(index.pool); o = np.argsort(w, kind='stable'); self.docs = d[o]; self.place = z['p'][o]; self.start = np.searchsorted(w[o], np.arange(K * K + 1))
        df = np.diff(self.start); self.idf = (np.log(len(w) / (df + 1)) / 10).clip(.1) * (df > 0)
        self.sift = cv2.SIFT_create(12000, contrastThreshold=.02)

    def build(self, f):
        t = time.time()
        def one(i):
            g = cv2.cvtColor(cv2.resize(self.ix.image(i), (W, H), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2GRAY); kp, d = cv2.SIFT_create(PER).detectAndCompute(g, None)
            if d is None: return np.zeros((0, 128), np.uint8), np.zeros((0, 4), np.float16)
            return d[:PER].astype(np.uint8), np.float16([(*k.pt, k.angle, k.size) for k in kp[:PER]])
        with ThreadPoolExecutor(8) as ex: R = list(ex.map(one, range(len(self.ix.pool))))
        docs = np.repeat(np.arange(len(R)), [len(x[0]) for x in R]).astype(np.int32); D = np.concatenate([x[0] for x in R]); P = np.concatenate([x[1] for x in R]); print(f'details {len(D)} {time.time() - t:.0f}s', flush=True)
        rng = np.random.default_rng(0); S = root(D[rng.choice(len(D), min(len(D), 1500000), replace=False)]); crit = (3, 10, 1e-4)
        cv2.setRNGSeed(0); c1 = cv2.kmeans(S[:100000], K, None, crit, 1, cv2.KMEANS_PP_CENTERS)[2]; a = np.concatenate([nearest(S[i:i + 200000], c1) for i in range(0, len(S), 200000)]); c2 = np.full((K, K, 128), 9, np.float32)
        def split(k):
            x = S[a == k]
            if len(x) > K: c2[k] = cv2.kmeans(x, K, None, crit, 1, cv2.KMEANS_PP_CENTERS)[2]
        with ThreadPoolExecutor(6) as ex: list(ex.map(split, range(K)))
        w = np.concatenate([self.assign(root(D[i:i + 100000]), c1, c2) for i in range(0, len(D), 100000)]); np.savez(f, c1=c1, c2=c2, w=w.astype(np.uint16), d=docs, p=P); print(f'words {time.time() - t:.0f}s', flush=True)

    def assign(self, x, c1, c2, k=1):
        a = nearest(x, c1); out = np.zeros((len(x), k), np.int64)
        for g in np.unique(a): m = a == g; out[m] = g * K + nearest(x[m], c2[g], k).reshape(-1, k)
        return out[:, 0] if k == 1 else out

    def vote(self, pt, angle, size, words, shape, top):
        """The most-voted (card, centre, size). Votes are counted on two offset grids so that a card on a grid line isn't split."""
        q = np.repeat(np.arange(len(pt)), words.shape[1]); w = words.ravel(); n = self.start[w + 1] - self.start[w]
        at = np.repeat(self.start[w] - np.concatenate([[0], np.cumsum(n)[:-1]]), n) + np.arange(n.sum()); q = np.repeat(q, n); weight = np.repeat(self.idf[w], n).astype(np.float32)
        doc = self.docs[at].astype(np.int64); p = self.place[at].astype(np.float32)
        sc = size[q] / p[:, 3]; tall = sc * H; ok = (tall > .1 * max(shape)) & (tall < 1.3 * max(shape)); q, doc, p, sc, weight = q[ok], doc[ok], p[ok], sc[ok], weight[ok]
        rot = np.deg2rad(angle[q] - p[:, 2]); dx, dy = (W / 2 - p[:, 0]) * sc, (H / 2 - p[:, 1]) * sc
        cx, cy = pt[q, 0] + dx * np.cos(rot) - dy * np.sin(rot), pt[q, 1] + dx * np.sin(rot) + dy * np.cos(rot); out = []
        ok = (cx > 0) & (cx < shape[1]) & (cy > 0) & (cy < shape[0]); q, doc, sc, weight, cx, cy, rot = (v[ok] for v in (q, doc, sc, weight, cx, cy, rot))
        for off in (0, .5):
            sb = np.floor(np.log2(sc) * 1.5 + off + 20).astype(np.int64); cell = 2 ** ((sb - 20) / 1.5) * H * .3; rb = np.floor(np.rad2deg(rot) % 360 / 40 + off).astype(np.int64) % 9
            key = ((((doc * 64 + sb) * 16 + rb) * 256 + np.floor(cx / cell + off).astype(np.int64)) * 256) + np.floor(cy / cell + off).astype(np.int64)
            pair = np.unique(key * 1 + 0, return_inverse=True); score = np.bincount(pair[1], weights=weight); best = np.argsort(-score)[:top]
            first = np.zeros(len(score), np.int64); first[pair[1]] = np.arange(len(key)); cnt = np.bincount(pair[1])
            mx, my, ms = (np.bincount(pair[1], weights=v) / cnt for v in (cx, cy, sc))
            out += [(score[b], int(doc[first[b]]), mx[b], my[b], ms[b] * H) for b in best]
        return sorted(out, key=lambda r: -r[0])

    def fit(self, i, kp, de):
        """Place reference card i on the photo. Returns the matching point numbers and the outline."""
        kr, dr = self.ix.features(i)
        if dr is None or len(de) < 8: return None
        g = [m[0] for m in cv2.BFMatcher().knnMatch(dr, de, k=2) if len(m) == 2 and m[0].distance < 0.8 * m[1].distance]
        if len(g) < 8: return None
        src, dst = np.float32([kr[m.queryIdx].pt for m in g]), kp[[m.trainIdx for m in g]]
        M, ok = cv2.findHomography(src, dst, cv2.RANSAC, 6.0, maxIters=1000)
        if M is None: return None
        q = cv2.perspectiveTransform(CORNERS, M).reshape(4, 2); side = np.linalg.norm(q - np.roll(q, -1, 0), axis=1); ok = ok.ravel() > 0
        if not cv2.isContourConvex(q) or cv2.contourArea(q) < 2000 or side.min() < 30: return None
        if not (.6 < side[0] / side[2] < 1.67 and .6 < side[1] / side[3] < 1.67 and .4 < (side[0] + side[2]) / (side[1] + side[3]) < 1.1): return None
        if cv2.contourArea(q, True) < 0: return None  # mirrored
        return len(np.unique(dst[ok].round(), axis=0)), q

    def find(self, img, known=(), details=14, top=250):
        """Outlines of cards not already covered by `known`."""
        s = 2000 / max(img.shape[:2]); im = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
        kp, de = self.sift.detectAndCompute(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), None)
        if de is None: return []
        pt = np.float32([k.pt for k in kp]); wd = self.assign(root(de), self.c1, self.c2, 3); free = np.ones(len(pt), bool); found = []
        def cover(q):
            m = np.zeros(im.shape[:2], np.uint8); cv2.fillConvexPoly(m, np.int32(q), 1); x = pt.astype(int); return m[x[:, 1].clip(0, m.shape[0] - 1), x[:, 0].clip(0, m.shape[1] - 1)] > 0
        for q in known: free &= ~cover(q * s)
        for _ in range(3):  # each round looks again at what the last one left unexplained
            if free.sum() < 40: break
            guesses = self.vote(pt[free], np.float32([k.angle for k in kp])[free], np.float32([k.size for k in kp])[free], wd[free], im.shape[:2], top); fits, seen = [], set()
            for score, i, x, y, tall in guesses:
                near = free & (np.hypot(pt[:, 0] - x, pt[:, 1] - y) < .75 * tall); tag = (i, round(x / tall * 3), round(y / tall * 3))
                if tag in seen or near.sum() < 20: continue
                seen.add(tag); r = self.fit(i, pt[near], de[near])
                if r and r[0] >= details: fits.append(r)
            new = 0
            for n, q in sorted(fits, key=lambda r: -r[0]):  # most matching points first; it must explain details nothing else has
                m = cover(q)
                if (m & free).sum() < .4 * m.sum(): continue
                found.append(q / s); free &= ~m; new += 1
            if not new: break
        return found
