// Play against the bot in the terminal. Usage: npm run play -- dragapult
import { createInterface } from 'node:readline/promises';
import { botPick } from '../src/bot.ts';
import { cards, decks } from '../src/data.ts';
import { Game, viewFor } from '../src/game.ts';

const mine = process.argv[2] === 'zoroark' ? 'zoroark' : 'dragapult', theirs = mine === 'zoroark' ? 'dragapult' : 'zoroark';
const g = Game.start(cards, [decks[mine]!.cards, decks[theirs]!.cards], process.argv[3] ?? String(Date.now()));
const io = createInterface({ input: process.stdin, output: process.stdout });
let shown = 0;
const flush = () => { const { log } = viewFor(g, 0); log.slice(shown).forEach((l) => console.log('  ' + l)); shown = log.length; };
console.log(`You are Player 1 with ${mine}. The bot has ${theirs}. Ctrl+C quits.`);
while (g.pending) {
  const c = g.pending;
  if (c.player === 1) { g.choose(botPick(c, Math.random, g.me(1).deck.length)); continue; }
  flush();
  const v = viewFor(g, 0), mon = (m: typeof v.you.active) => (m ? `${g.describe(m)} [${m.energy.map((e) => g.energyType(e)[0]).join('')}]${m.poisoned ? ' PSN' : ''}${m.confused ? ' CNF' : ''}` : '-');
  console.log(`\nTHEM  prizes ${v.opponent.prizeCount} hand ${v.opponent.handCount} | ${mon(v.opponent.active)} | bench: ${v.opponent.bench.map(mon).join(', ') || '-'}`);
  console.log(`YOU   prizes ${v.you.prizeCount} deck ${v.you.deckCount} | ${mon(v.you.active)} | bench: ${v.you.bench.map(mon).join(', ') || '-'}`);
  console.log(`HAND  ${v.you.hand.map(g.cardName).join(', ')}\n\n${c.prompt} (pick ${c.min === c.max ? c.min : `${c.min}-${c.max}`}, separate with spaces)`);
  c.options.forEach((o, i) => console.log(`  ${i + 1}. ${o.label}`));
  const picks = (await io.question('> ')).trim().split(/\s+/).filter(Boolean).map((x) => Number(x) - 1);
  try { g.choose(picks); } catch (e) { console.log(String((e as Error).message)); }
}
flush();
io.close();
