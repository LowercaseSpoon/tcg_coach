"""Download small reference images for the matching pool. Cached: rerunning only fetches what is missing."""
import json, pathlib, urllib.request
from concurrent.futures import ThreadPoolExecutor

C = pathlib.Path(__file__).parent / 'cache'
(C / 'low').mkdir(parents=True, exist_ok=True)
(C / 'high').mkdir(parents=True, exist_ok=True)
(C / 'model').mkdir(parents=True, exist_ok=True)
MODEL = 'https://huggingface.co/Xenova/dinov2-small/resolve/main/onnx/model_quantized.onnx'


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'tcg_coach scanner experiment'})
    return urllib.request.urlopen(req, timeout=60).read()


def save(url, path):
    if path.exists():
        return True
    for _ in range(3):
        try:
            data = get(url)
            path.write_bytes(data)
            return True
        except Exception as e:
            error = e
    print(f'failed: {url}: {error!r}')
    return False


if __name__ == '__main__':
    pool = []
    for lang, q in (('en', 'en/cards'), ('ja', 'ja/cards')):
        for c in json.loads(get('https://api.tcgdex.net/v2/' + q)):
            if c.get('image'):
                pool.append({'key': f"{lang}_{c['id']}", 'lang': lang, 'id': c['id'], 'name': c['name'], 'image': c['image']})
    with ThreadPoolExecutor(6) as ex:
        ok = list(ex.map(lambda c: save(c['image'] + '/low.webp', C / 'low' / f"{c['key']}.webp"), pool))
    pool = [c for c, k in zip(pool, ok) if k]
    text, f = json.dumps(pool, ensure_ascii=False), C / 'pool.json'
    if not f.exists() or f.read_text() != text:  # the indexes refer to positions in the pool, so they must be rebuilt with it
        for old in ('index.npz', 'words.npz'): (C / old).unlink(missing_ok=True)
        f.write_text(text)
    print('images', len(pool), {l: sum(c['lang'] == l for c in pool) for l in ('en', 'ja')}, 'failed', ok.count(False))
    print('model', save(MODEL, C / 'model' / 'dinov2_small_q.onnx'))
