import assert from 'node:assert/strict';
import { test } from 'node:test';
import { botPick, makeRand } from '../src/bot.ts';
import { cards, decks } from '../src/data.ts';
import { Game, unsupported, viewFor, type DeckList } from '../src/game.ts';
import type { Card, Side } from '../src/types.ts';

const lists: [DeckList, DeckList] = [decks.dragapult!.cards, decks.zoroark!.cards];
const everyCard = (g: Game): Card[] => [
  ...g.s.players.flatMap((q, p) => [...q.deck, ...q.hand, ...q.discard, ...q.prizes, ...g.mons(p as Side).flatMap((m) => g.allCards(m))]),
  ...(g.s.stadium ? [g.s.stadium] : []), ...g.limbo,
];
const step = (g: Game, rand: () => number) => g.choose(botPick(g.pending!, rand, g.me(g.pending!.player).deck.length));

test('both decks are 60 cards and fully automated', () => {
  for (const l of lists) { assert.equal(l.reduce((n, c) => n + c.count, 0), 60); assert.deepEqual(unsupported(cards, l), []); }
});

test('no card is ever lost, duplicated or put with the wrong owner (300 games, checked at every action)', () => {
  for (let i = 0; i < 300; i++) {
    const g = Game.start(cards, lists, `integrity-${i}`), rand = makeRand(i);
    while (g.pending) {
      if (g.pending.kind === 'action') {
        const all = everyCard(g);
        assert.equal(all.length, 120); assert.equal(new Set(all.map((c) => c.uid)).size, 120);
        g.s.players.forEach((q, p) => assert([...q.deck, ...q.hand, ...q.discard, ...q.prizes].every((c) => c.owner === p)));
        assert(g.s.players.every((q) => q.active && q.bench.length <= 5));
      }
      step(g, rand);
    }
    assert.notEqual(g.s.winner, null);
  }
});

test('seed + decisions replay to an identical match', () => {
  for (let i = 0; i < 50; i++) {
    const g = Game.start(cards, lists, `replay-${i}`), rand = makeRand(i);
    while (g.pending) step(g, rand);
    const r = Game.replay(cards, lists, `replay-${i}`, g.decisions);
    assert.deepEqual(r.s, g.s); assert.deepEqual(r.log, g.log);
  }
});

test('a saved state resumes to the same result', () => {
  const g = Game.start(cards, lists, 'resume'), rand = makeRand(7);
  for (let i = 0; i < 40 || g.pending!.kind !== 'action'; i++) step(g, rand);
  const h = Game.resume(cards, g.s), r1 = makeRand(1), r2 = makeRand(1);
  while (g.pending) step(g, r1);
  while (h.pending) step(h, r2);
  assert.deepEqual(h.s, g.s);
});

test("a player's view never contains the opponent's hand, deck, Prizes or private choices", () => {
  for (let i = 0; i < 50; i++) {
    const g = Game.start(cards, lists, `view-${i}`), rand = makeRand(i);
    while (g.pending) {
      for (const p of [0, 1] as Side[]) {
        const v = viewFor(g, p), o = g.s.players[p === 0 ? 1 : 0], json = JSON.stringify(v);
        for (const c of [...o.hand, ...o.deck, ...o.prizes, ...g.s.players[p].deck, ...g.s.players[p].prizes]) assert(!json.includes(`"uid":${c.uid},`));
        if (g.pending.player !== p) assert.equal(v.choice, null);
      }
      step(g, rand);
    }
  }
});

test('illegal choices are rejected without changing the match', () => {
  const g = Game.start(cards, lists, 'illegal'), before = JSON.stringify(g.s);
  for (const bad of [[], [99], [-1], [0, 0], [0.5], [0, 1]]) assert.throws(() => g.choose(bad), /Illegal choice/);
  assert.equal(JSON.stringify(g.s), before); assert.equal(g.decisions.length, 0);
});
