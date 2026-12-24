"""Set sizes and printed set codes, used to turn a printed number such as 215/197 into a card."""
import json
from concurrent.futures import ThreadPoolExecutor
from fetch_refs import C, get

out = {}
def one(a):
    lang, sid = a
    try: s = json.loads(get(f'https://api.tcgdex.net/v2/{lang}/sets/{sid}'))
    except Exception as e: return print('failed', a, repr(e)[:60])
    out[f'{lang}/{sid}'] = {'name': s['name'], 'official': s['cardCount']['official'], 'code': (s.get('abbreviation') or {}).get('official') or sid, 'cards': {c['localId']: [c['id'], c['name'], bool(c.get('image'))] for c in s['cards']}}
todo = [(l, s['id']) for l in ('en', 'ja') for s in json.loads(get(f'https://api.tcgdex.net/v2/{l}/sets'))]
with ThreadPoolExecutor(6) as ex: list(ex.map(one, todo))
(C / 'sets.json').write_text(json.dumps(out, ensure_ascii=False))
n = [c for s in out.values() for c in s['cards'].values()]; print(len(out), 'sets', len(n), 'cards', sum(not c[2] for c in n), 'without image')
