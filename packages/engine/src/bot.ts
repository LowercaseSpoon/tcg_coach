import type { Choice } from './types.ts';

/** A simple rule-of-thumb player for stress testing. It is not meant to play well. */
const PRIORITY: Record<string, number> = { evolve: 90, basic: 80, energy: 70, ability: 60, item: 50, tool: 45, stadium: 40, supporter: 30, attack: 20, retreat: 5, pass: 0 };

export function botPick(c: Choice, rand: () => number, deckCount = 60, sloppiness = 0.1): number[] {
  const order = c.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  if (c.kind === 'action') {
    if (rand() < sloppiness) return [order[0]!];
    const score = (i: number) => {
      const { tag = '', value = 0 } = c.options[i]!;
      if (tag === 'retreat') return value ? 25 : -1;
      // Stop digging through the deck before it runs out.
      if (deckCount <= 12 && ['ability', 'item', 'supporter'].includes(tag)) return -1;
      return (PRIORITY[tag] ?? 0) + value / 100;
    };
    return [order.reduce((a, b) => (score(b) > score(a) ? b : a))];
  }
  const n = rand() < sloppiness ? c.min + Math.floor(rand() * (c.max - c.min + 1)) : c.max;
  return order.slice(0, n);
}

export function makeRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
