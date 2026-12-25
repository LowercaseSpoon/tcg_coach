"""Run the scanner on real photos and compare with labels.py. Usage: real.py [photo name ...]"""
import collections, json, pathlib, sys, time
import cv2
from labels import EXACT, NAMES, GROUPS
from number import Reader, choose
from scan import Index, find_cards, merge_same, straighten
from words import Words

P = pathlib.Path(__file__).parent; ix = Index(); rd = Reader(); wd = Words(ix); out = {}
BASE = '--base' in sys.argv; names = [a for a in sys.argv[1:] if a[0] != '-'] or sorted(p.stem for p in (P / 'photos').glob('*.jpg'))
(P / 'out').mkdir(exist_ok=True); (P / 'photos').mkdir(exist_ok=True)
if not names: sys.exit('No photos found. Put .jpg files in the photos folder first.')
for n in names:
    img = cv2.imread(str(P / 'photos' / f'{n}.jpg')); t = time.time(); qs = find_cards(img, ix, low=0.45) if BASE else wd.find(img)
    if not BASE:
        qs = merge_same(qs, img, ix)
        qs = qs + find_cards(img, ix, known=qs)
        qs = merge_same(qs, img, ix)
    t1 = time.time(); got = []; view = img.copy()
    for q in qs:
        best, first, read = choose(ix, rd, img, q, [straighten(img, q, 0), straighten(img, q, 1)])
        if not BASE and ix.agrees[best[0]] < 15: continue  # too weak to call a card
        c = ix.pool[best[0]]; p = ix.pool[first[0]]; got.append({'id': c['id'], 'lang': c['lang'], 'name': c['name'], 'agree': int(ix.agrees[best[0]]), 'picture_only': p['id'], 'picture_lang': p['lang'], 'picture_name': p['name'], 'picture_agree': int(ix.agrees[first[0]]), 'top3': [ix.pool[i]['id'] for i in first[:3]], 'read': read, 'quad': q.tolist()})
        cv2.polylines(view, [q.astype(int)], True, (0, 200, 0) if read['confirmed'] else (0, 165, 255), max(2, img.shape[1] // 400)); x, y = q.min(0).astype(int)
        s = img.shape[1] / 1900; txt = f"{c['id']} {got[-1]['agree']}"; cv2.rectangle(view, (x, y), (x + int(len(txt) * 11.5 * s), y + int(24 * s)), (0, 0, 0), -1); cv2.putText(view, txt, (x + 2, y + int(18 * s)), 0, .6 * s, (0, 255, 255), max(1, round(s)))
    out[n] = got; cv2.imwrite(str(P / 'out' / f'real_{n}.jpg'), view); print(f'{n}: {len(got)} cards, find {t1 - t:.1f}s, identify {time.time() - t1:.1f}s', flush=True)
(P / 'out' / ('real_base.json' if BASE else 'real.json')).write_text(json.dumps(out, ensure_ascii=False, indent=1))
