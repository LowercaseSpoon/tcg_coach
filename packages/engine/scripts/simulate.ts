// Bot-vs-bot stress test. Usage: npm run simulate -- 2000
import { botPick, makeRand } from '../src/bot.ts';
import { cards, decks } from '../src/data.ts';
import { Game, type DeckList } from '../src/game.ts';

const n = Number(process.argv[2] ?? 1000);
const names = ['dragapult', 'zoroark'] as const;
const lists: [DeckList, DeckList] = [decks[names[0]]!.cards, decks[names[1]]!.cards];
const wins: Record<string, number> = {}, reasons: Record<string, number> = {}, ran = new Map<string, number>();
let turns = 0, choices = 0;
const t0 = performance.now();
for (let i = 0; i < n; i++) {
  const g = Game.start(cards, lists, `sim-${i}`), rand = makeRand(i);
  while (g.pending) g.choose(botPick(g.pending, rand, g.me(g.pending.player).deck.length));
  const w = g.s.winner === 'draw' ? 'draw' : names[g.s.winner!];
  wins[w] = (wins[w] ?? 0) + 1; reasons[g.s.reason] = (reasons[g.s.reason] ?? 0) + 1;
  turns += g.s.turn; choices += g.decisions.length;
  for (const [k, v] of g.ran) ran.set(k, (ran.get(k) ?? 0) + v);
}
const ms = performance.now() - t0;
console.log({ games: n, wins, reasons, avgTurns: +(turns / n).toFixed(1), avgChoices: Math.round(choices / n), msPerGame: +(ms / n).toFixed(2) });

const expected = new Set<string>();
for (const { id } of [...lists[0], ...lists[1]]) {
  const d = cards[id]!;
  d.attacks?.forEach((a) => expected.add(`attack: ${a.name}`));
  d.abilities?.forEach((a) => expected.add(`ability: ${a.name}`));
  if (d.category === 'Trainer') expected.add(d.trainerType === 'Stadium' ? `stadium: ${d.name}` : d.trainerType === 'Tool' ? `boost: ${d.name}` : `trainer: ${d.name}`);
}
console.log(`effects exercised: ${[...expected].filter((k) => ran.has(k)).length}/${expected.size}`);
console.log('never ran:', [...expected].filter((k) => !ran.has(k)));
console.log('rarest:', [...ran].sort((a, b) => a[1] - b[1]).slice(0, 8));
