"""Usage: evaluate.py [scale] [dev|final] [dino]. Add dino to also test the slower AI model (builds a bigger index once). Tune on dev only; final uses scenes never looked at while tuning. Prints how many cards are found and identified, by source and language."""
import collections, json, sys, time
import cv2, numpy as np
from fetch_refs import C, save
from scan import Dino, Index, find_cards, iou, order, straighten
from scenes import CH, CW, SCENES

pages = {'feeder': 60, 'flatbed': 12, 'binder': 12, 'table': 18, 'pile': 16, 'rough': 8}
scale = next((float(a) for a in sys.argv[1:] if a[0].isdigit()), 1)
base = 100000 if 'final' in sys.argv else 0
DINO = 'dino' in sys.argv; METHODS = ('thumb', 'dino', 'combined', 'lite') if DINO else ('thumb', 'lite'); conf = []
t0 = time.time(); ix = Index(Dino() if DINO else None); print(f'pool {len(ix.pool)}, index ready in {time.time() - t0:.0f}s')
by_lang = {l: [i for i, c in enumerate(ix.pool) if c['lang'] == l] for l in ('en', 'ja')}
out = C.parent / 'out'; out.mkdir(exist_ok=True)


def load(i):
    c = ix.pool[i]; f = C / 'high' / f"{c['key']}.webp"
    if not save(c['image'] + '/high.webp', f): return None
    im = cv2.imread(str(f)); return None if im is None else cv2.resize(im, (CW, CH), interpolation=cv2.INTER_AREA)


stat = collections.defaultdict(collections.Counter); misses = []; spent = collections.Counter()
for name, (make, n) in SCENES.items():
    for p in range(max(1, int(pages[name] * scale))):
        rng = np.random.default_rng([list(SCENES).index(name), p + base]); lang = ('en', 'ja')[p % 2]; ids, ims = [], []
        while len(ids) < n:
            i = int(rng.choice(by_lang[lang])); im = load(i)
            if im is not None and i not in ids: ids.append(i); ims.append(im)
        img, quads = make(rng, ims); t = time.time(); found = find_cards(img, ix); spent['find'] += time.time() - t; spent['pages'] += 1
        s = stat[name, lang]; used = set(); draw = img.copy()
        for i, truth in zip(ids, quads):
            s['cards'] += 1
            scores = [(iou(order(truth), q), k) for k, q in enumerate(found) if k not in used]; best = max(scores, default=(0, -1))
            hits = {'perfect box': order(truth)}
            if best[0] > 0.8: used.add(best[1]); s['found'] += 1; hits['end to end'] = found[best[1]]
            for kind, q in hits.items():
                two = [straighten(img, q, r) for r in (0, 1)]
                for m in METHODS:
                    if kind == 'perfect box' and m != 'lite': continue
                    t = time.time(); r = [int(x) for x in ix.match(two, m)]; spent[m] += time.time() - t; spent[m + ' n'] += 1
                    s[f'{kind} {m} top1'] += r[0] == i; s[f'{kind} {m} top3'] += i in r[:3]
                    s[f'{kind} {m} name'] += ix.pool[r[0]]['name'] == ix.pool[i]['name']
                    if kind == 'end to end' and m == 'lite': conf.append((ix.agree, bool(r[0] == i), ix.pool[r[0]]['name'] == ix.pool[i]['name']))
                    if kind == 'end to end' and m == 'lite':
                        ok = r[0] == i; cv2.polylines(draw, [np.int32(q)], True, (0, 200, 0) if ok else (0, 140, 255), 8)
                        if not ok: misses.append((name, ix.pool[i]['key'], ix.pool[i]['name'], ix.pool[r[0]]['key'], ix.pool[r[0]]['name']))
            if 'end to end' not in hits: cv2.polylines(draw, [np.int32(truth)], True, (0, 0, 255), 8)
        s['false finds'] += len(found) - len(used)
        if p < 2: cv2.imwrite(str(out / f'{name}_{lang}.jpg'), cv2.resize(draw, None, fx=0.4, fy=0.4, interpolation=cv2.INTER_AREA))
pc = lambda a, b: f'{100 * a / b:5.1f}%' if b else '    -'
cols = ['found', *[f'end to end {m} {k}' for m in METHODS for k in ('top1', 'top3')], 'end to end lite name', 'perfect box lite top1', 'perfect box lite top3']
print('all percentages are of every card on the page\n' + ' | '.join(['source lang  n', *cols, 'false finds']))
for (name, lang), s in stat.items(): print(f'{name:8}{lang} {s["cards"]:3} | ' + ' | '.join(pc(s[c], s['cards']) for c in cols) + f' | {s["false finds"]}')
print({m: f"{1000 * spent[m] / max(spent[m + ' n'], 1):.0f} ms/card" for m in METHODS}, f"find {1000 * spent['find'] / spent['pages']:.0f} ms/page")
kinds = collections.Counter('same name, other printing' if a[2] == a[4] else 'different card' for a in misses); print('wrong first guesses:', dict(kinds)); [print('  ', m) for m in misses[:25]]

# Cards the scanner doesn't know: hide older English cards from it, then show it those. The right answer is "unknown".
import random
old = lambda c: c['lang'] == 'en' and c['id'].startswith(('sm', 'xy', 'bw')); known = {c['name'] for c in ix.pool if not old(c)}
hide = [i for i, c in enumerate(ix.pool) if old(c) and c['name'] not in known]; olds = [ix.pool[i] for i in hide]; ix.t[hide] = 0
random.Random(base).shuffle(olds); stranger = []
for k in range(int(8 * scale) or 1):
    ims = []
    while len(ims) < 9:
        c = olds.pop(); f = C / 'high' / f"en_{c['id']}.webp"
        if save(c['image'] + '/high.webp', f): ims.append(cv2.resize(cv2.imread(str(f)), (CW, CH), interpolation=cv2.INTER_AREA))
    img, quads = SCENES['binder'][0](np.random.default_rng([99, k + base]), ims)
    for q in quads: ix.match([straighten(img, order(q), r) for r in (0, 1)], 'lite'); stranger.append(ix.agree)
print(f'confidence check on {len(conf)} found cards and {len(stranger)} unknown cards')
for t in (0, 10, 15, 20, 30, 40):
    a = [c for c in conf if c[0] >= t]
    print(f'  accept at {t:2}+ matching details: accepts {pc(len(a), len(conf))} of known, {pc(sum(c[1] for c in a), len(a))} exact, {pc(sum(c[2] for c in a), len(a))} right name; wrongly accepts {pc(sum(x >= t for x in stranger), len(stranger))} of unknown')
(out / 'results.json').write_text(json.dumps({f'{a}-{b}': dict(s) for (a, b), s in stat.items()}, indent=1, default=int))
