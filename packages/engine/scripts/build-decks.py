"""One-off import: Limitless list pages -> decks.json + cards.json (TCGdex data).
Usage: build-decks.py key=list_id ...   Only card data and text are stored, no images."""
import re, html, json, subprocess, sys, pathlib
SETS = dict(TWM='sv06', TEF='sv05', JTG='sv09', SSP='sv08', SFA='sv06.5', PRE='sv08.5', SCR='sv07',
            DRI='sv10', MEG='me01', ASC='me02.5', POR='me03', CRI='me04', MEE='mee')
OUT = pathlib.Path(__file__).parent.parent / 'data'
def fetch(u): return subprocess.run(['curl', '-sfL', '-A', 'tcg_coach import', u], capture_output=True, text=True).stdout
decks, cards, problems = {}, {}, []
for arg in sys.argv[1:]:
    key, lid = arg.split('='); page = fetch(f'https://limitlesstcg.com/decks/list/{lid}'); deck = []
    for m in re.finditer(r'<div class="decklist-card"([^>]*)>(.*?)</div>', page, re.S):
        a = {k: html.unescape(v) for k, v in re.findall(r'data-(\w+)="([^"]*)"', m.group(1))}
        n = int(re.search(r'\d+', re.sub(r'<[^>]+>', ' ', m.group(2))).group())
        sid = SETS[a['set']]; c = None
        for num in (a['number'].zfill(3), a['number']):
            raw = fetch(f'https://api.tcgdex.net/v2/en/cards/{sid}-{num}')
            if raw: c = json.loads(raw); break
        if not c: problems.append(f"missing {a['set']} {a['number']} {a['name']}"); continue
        if c['name'].replace('’', "'") != a['name'].replace('’', "'"): problems.append(f"name {c['id']}: {c['name']} != {a['name']}")
        for k in ('pricing', 'variants', 'variants_detailed', 'updated', 'boosters'): c.pop(k, None)
        cards[c['id']] = c; deck.append({'id': c['id'], 'name': a['name'], 'count': n})
    decks[key] = {'source': f'https://limitlesstcg.com/decks/list/{lid}', 'cards': deck}
    print(key, sum(d['count'] for d in deck), 'cards')
json.dump(decks, open(OUT / 'decks.json', 'w'), indent=1, ensure_ascii=False)
json.dump(cards, open(OUT / 'cards.json', 'w'), indent=1, ensure_ascii=False)
print('problems:', problems or 'none')
