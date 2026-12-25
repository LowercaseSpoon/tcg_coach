"""Photo-free check: one physical card becomes one outline and one JSON row. Usage: check_merge.py"""
import json
import cv2, numpy as np
from scan import W, H, merge_same, overlap_frac

BG = (50, 50, 50)


def rect(x, y, w=W, h=H):
    return np.float32([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])


def card_patch(seed, accent, w=W, h=H):
    rng = np.random.default_rng(seed)
    patch = np.full((h, w, 3), (40, 210, 230), np.uint8)
    inset = max(2, min(w, h) // 12)
    art = rng.integers(20, 200, (h - 2 * inset, w - 2 * inset, 3), np.uint8)
    art[:] = (art.astype(np.int16) * 0.35 + np.array(accent) * 0.65).clip(0, 255).astype(np.uint8)
    patch[inset:h - inset, inset:w - inset] = art
    return patch


def scene(placements, shape=(1100, 1800)):
    img = np.full((*shape, 3), BG, np.uint8)
    for q, seed, accent in placements:
        q = np.float32(q)
        ww = max(8, int(round(np.linalg.norm(q[1] - q[0]))))
        hh = max(8, int(round(np.linalg.norm(q[3] - q[0]))))
        patch = card_patch(seed, accent, ww, hh)
        src = np.float32([[0, 0], [ww - 1, 0], [ww - 1, hh - 1], [0, hh - 1]])
        warped = cv2.warpPerspective(patch, cv2.getPerspectiveTransform(src, q), (img.shape[1], img.shape[0]))
        mask = np.zeros(img.shape[:2], np.uint8)
        cv2.fillConvexPoly(mask, np.int32(np.round(q)), 255)
        img[mask > 0] = warped[mask > 0]
    return img


def result(qs, img, ident=None):
    """Same kind of result real.py writes: one outline and one JSON row per remaining quad."""
    kept = merge_same(qs, img)
    rows = [{'quad': np.float32(q).tolist(), **({'id': ident} if ident else {})} for q in kept]
    json.dumps(rows)
    return kept, rows


def expect(name, qs, img, n, ident=None):
    kept, rows = result(qs, img, ident)
    assert len(kept) == n, f'{name}: {len(kept)} outlines, expected {n}'
    assert len(rows) == n, f'{name}: {len(rows)} JSON rows, expected {n}'
    assert len(kept) == len(rows), f'{name}: outline count {len(kept)} != JSON row count {len(rows)}'
    print(f'{name}: {len(kept)} outlines, {len(rows)} rows')
    return kept, rows


def find_cards_would_hide(q, known):
    """find_cards drops a leftover that overlaps a known outline by 0.3 of the smaller area."""
    area = cv2.contourArea(np.float32(q))
    for k in known:
        other = cv2.contourArea(np.float32(k))
        if cv2.intersectConvexConvex(np.float32(q), np.float32(k))[0] >= 0.3 * min(area, other):
            return True
    return False


card = rect(140, 140)
one = scene([(card, 1, (30, 80, 180))])

# One card fitted twice. words.py can keep a second fit when 40% of its points are still free.
expect('one card fitted twice', [card, card.copy()], one, 1)
for dx, dy in ((55, 18), (88, 0), (100, 0), (120, 0), (0, 100)):
    expect(f'same card shift {dx},{dy}', [card, rect(140 + dx, 140 + dy)], one, 1)
expect('three outlines of one card', [rect(140, 140), rect(154, 148), rect(146, 160)], one, 1)
expect('both outlines slightly off one card', [rect(152, 148), rect(128, 132)], one, 1)

# Two copies of the same printing stay two results. The same dummy ID must not collapse them.
copies = [card, rect(140 + W + 24, 140)]
copy_img = scene([(copies[0], 1, (30, 80, 180)), (copies[1], 1, (30, 80, 180))])
_, copy_rows = expect('two copies of one printing', copies, copy_img, 2, ident='SV2a-090')
assert copy_rows[0]['id'] == copy_rows[1]['id'] == 'SV2a-090'

# Two different cards that overlap stay two, including a closer overlap than the pile case.
for dx in (12, 40, 75, 100):
    other = rect(140 + dx, 140)
    img = scene([(card, 1, (30, 80, 180)), (other, 2, (180, 40, 40))])
    expect(f'two cards shift {dx}', [card, other], img, 2)
off_a, off_b = rect(152, 148), rect(227, 148)
img = scene([(card, 1, (30, 80, 180)), (rect(215, 140), 2, (180, 40, 40))])
expect('two cards, outlines slightly off', [off_a, off_b], img, 2)

step = int(round(W * 2 / 3))
pile = [rect(140, 180), rect(140 + step, 180)]
pile_img = scene([(pile[0], 1, (30, 80, 180)), (pile[1], 2, (180, 40, 40))])
expect('pile overlap about a third', pile, pile_img, 2)

small_a, small_b = rect(140, 140, 30, 42), rect(145, 140, 30, 42)
expect('two small overlapping cards', [small_a, small_b], scene([(small_a, 3, (20, 40, 200)), (small_b, 4, (200, 40, 20))]), 2)
expect('one small card fitted twice', [small_a, small_b], scene([(small_a, 3, (20, 40, 200))]), 1)

chain = [rect(140 + 50 * k, 140) for k in range(3)]
chain_img = scene([(chain[0], 1, (20, 180, 40)), (chain[1], 2, (200, 40, 40)), (chain[2], 9, (40, 40, 200))])
expect('three overlapping different cards', chain, chain_img, 3)

# A leftover find_cards can emit overlaps the known outline by less than 0.3. It stays a second card.
known, leftover = card, rect(140 + 213, 140)
assert overlap_frac(known, leftover) < 0.3
assert not find_cards_would_hide(leftover, [known])
left_img = scene([(known, 1, (30, 80, 180)), (leftover, 5, (40, 40, 200))])
combined = merge_same([known], left_img) + [leftover]
expect('leftover find_cards can emit', combined, left_img, 2)

# A same-card leftover that overlaps by more than 0.3 is hidden by find_cards, so the second merge never sees it.
near = rect(180, 152)
assert overlap_frac(card, near) >= 0.3
assert find_cards_would_hide(near, [card])
kept = merge_same([card], one)
emitted = [] if find_cards_would_hide(near, kept) else [near]
expect('same-card leftover hidden by find_cards', kept + emitted, one, 1)

# Duplicate outline shifted toward a neighbour must collapse, and the neighbour must stay.
neighbour = rect(140 + W + 24, 140)
dup = rect(240, 140)
near_img = scene([(card, 1, (30, 80, 180)), (neighbour, 2, (180, 40, 40))])
expect('duplicate beside its neighbour', [card, dup, neighbour], near_img, 2)

print('ok')
