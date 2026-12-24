"""Compare out/real.json with labels.py."""
import collections, json, pathlib, sys
from labels import EXACT, NAMES, GROUPS
R = json.loads((pathlib.Path(__file__).parent / 'out' / (sys.argv[1] if sys.argv[1:] else 'real.json')).read_text()); C = collections.Counter
hit = lambda a, b: sum((C(a) & C(b)).values())
print(f"{'':32}{'cards':>6}{'picture only':>14}{'+ number':>10}{'number read':>13}{'extra':>7}")
T = C()
for g, ps in GROUPS.items():
    r = C()
    for p in ps:
        if p not in R: continue
        t, s = EXACT[p], R[p]; r['n'] += len(t); r['pic'] += hit(t, [x['picture_only'] for x in s]); r['num'] += hit(t, [x['id'] for x in s]); r['read'] += sum(x['read']['confirmed'] for x in s)
        r['extra'] += len(s) - hit(t, [x['id'] for x in s]); miss = C(t) - C(x['id'] for x in s); wrong = C(x['id'] for x in s) - C(t)
        if miss or wrong: print('   ', p, 'missed', dict(miss), '| other answers', [(x['id'], x['name'], x['agree'], x['read']['num']) for x in s if x['id'] in wrong])
    T += r; print(f"{g:32}{r['n']:6}{r['pic']:14}{r['num']:10}{r['read']:13}{r['extra']:7}")
print(f"{'TOTAL':32}{T['n']:6}{T['pic']:14}{T['num']:10}{T['read']:13}{T['extra']:7}\n\nOlder cards, name only:")
for p, t in NAMES.items():
    if p in R: s = R[p]; print(f"  {p}: {hit(t, [x['name'] for x in s])}/{len(t)}  missed {dict(C(t) - C(x['name'] for x in s))} | answers {[(x['id'], x['name'], x['agree'], x['read']['num']) for x in s]}")
