"""Read the printed card number, set code and language, and use them to choose between printings."""
import json, logging, re
import cv2, numpy as np
from scan import C

logging.disable(logging.INFO)
KANA = re.compile(r'[\u3040-\u30ff\u4e00-\u9fff]')
MIX = str.maketrans('OoQDIl|iSBZ', '00001111582')  # letters the reader confuses with digits


class Reader:
    def __init__(self):
        from rapidocr import RapidOCR
        if not (C / 'sets.json').exists(): raise SystemExit('Set data is missing. Run fetch_sets.py first.')
        self.ocr = RapidOCR(); self.sets = json.loads((C / 'sets.json').read_text()); self.by = {}
        for key, s in self.sets.items():
            for local, (cid, name, image) in s['cards'].items():
                if local.isdigit(): self.by.setdefault((int(local), s['official']), []).append((key[:2], cid, name, s['code'], image))

    def strip(self, img, q, turn, y0, y1):
        """A horizontal band of the card, taken from the original photo at full sharpness."""
        q = np.roll(np.float32(q), -2 * turn, 0); w, h = 1000, 1373
        M = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [w, 0], [w, h], [0, h]])); M = np.float64([[1, 0, 0], [0, 1, -y0 * h], [0, 0, 1]]) @ M
        band = cv2.warpPerspective(img, M, (w, int((y1 - y0) * h)), flags=cv2.INTER_CUBIC)
        return cv2.copyMakeBorder(band, 40, 40, 20, 20, cv2.BORDER_REPLICATE)

    def text(self, im):
        o = self.ocr(im, use_cls=False); return list(o.txts or [])

    def __call__(self, img, q, turn):
        """Returns ((number, set size) or None, set code or None, 'ja' or 'en' or None, raw text)."""
        low, top = self.text(self.strip(img, q, turn, .90, 1.0)), self.text(self.strip(img, q, turn, .0, .13))
        num = None
        for t in low:
            m = re.search(r'([0-9OoQDIl|iSBZ]{1,3})\s*/\s*([0-9OoQDIl|iSBZ]{2,3})', t)
            if m:
                a, b = (int(x.translate(MIX)) for x in m.groups())
                if (a, b) in self.by: num = (a, b); break  # only accept numbers that exist
        joined = ' '.join(low).lower(); code = next((s['code'] for k, s in self.sets.items() if k[:2] == 'ja' and len(s['code']) > 3 and re.search(r'(?<![a-z])' + re.escape(s['code'].lower()) + r'(?![a-z])', joined)), None)
        kana = len(KANA.findall(' '.join(top + low))); latin = len(re.findall('[A-Za-z]', ' '.join(top)))
        lang = 'ja' if kana >= 2 or code else 'en' if latin >= 4 else None
        return num, code, lang, low + top


def choose(index, reader, img, q, two, k=10):
    """Match by picture, read the number, then prefer printings that agree with what is printed."""
    ranked = index.match(two, 'lite', k=60, short=60); turn = index.turn; num, code, lang, raw = reader(img, q, turn); read = {'num': num, 'code': code, 'lang': lang, 'raw': raw}
    if num:  # the number may name a card the picture shortlist missed
        if not hasattr(index, 'where'): index.where = {(c['lang'], c['id']): i for i, c in enumerate(index.pool)}
        extra = [index.where[(l, cid)] for l, cid, *_ in reader.by[num] if (l, cid) in index.where]
        ranked = index.match(two, 'lite', k=80, extra=extra, short=60)
        read['no_image'] = [c for c in reader.by[num] if not c[4] and (not lang or c[0] == lang) and (not code or c[3] == code)]
    top = index.agree; agrees = index.agrees; ids = {(l, c) for l, c, *_ in reader.by[num]} if num else set()
    def score(i):
        c = index.pool[i]; alike = agrees[i] >= max(8, .35 * top)  # looks alike enough to be another printing
        return (alike and (c['lang'], c['id']) in ids and (not lang or c['lang'] == lang), alike and (not lang or c['lang'] == lang), agrees[i])
    best = sorted(ranked, key=score, reverse=True); read['confirmed'] = bool(score(best[0])[0])
    return best[:k], ranked[:k], read
