// How far do the current scripts reach? Usage: node scripts/coverage.ts <json array of TCGdex cards>
import { readFileSync } from 'node:fs';
import { abilities, attacks, normalize, trainers } from '../src/effects.ts';
import type { CardDef } from '../src/types.ts';

const all: CardDef[] = JSON.parse(readFileSync(process.argv[2]!, 'utf8'));
const boards = new Set(['Risky Ruins', 'Gravity Mountain', "N's Castle", "Team Rocket's Watchtower", 'Binding Mochi']);
const names = [...new Set(all.map((c) => c.name.replace(/ ex$/, '')))].filter((n) => n.length > 3).sort((a, b) => b.length - a.length);
const nameRe = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
/** Same sentence shape once numbers, types and card names are blanked out. */
const shape = (t: string) => normalize(t).replace(/\{[A-Z]\}/g, '{T}').replace(nameRe, 'NAME').replace(/\d+/g, '#').replace(/\b(Asleep|Burned|Confused|Paralyzed|Poisoned)\b/g, 'STATUS');
const texts = new Map<string, boolean>();
const unique = new Map<string, boolean>();
for (const c of all) {
  const parts: [string, boolean][] = [];
  for (const a of c.abilities ?? []) parts.push([a.effect ?? a.name, normalize(a.effect ?? '') in abilities]);
  for (const a of c.attacks ?? []) if (a.effect) parts.push([a.effect, normalize(a.effect) in attacks]);
  if (c.category === 'Trainer') parts.push([c.effect ?? c.name, normalize(c.effect ?? '') in trainers || boards.has(c.name)]);
  if (c.category === 'Energy' && c.effect) parts.push([c.effect, false]);
  parts.forEach(([t, ok]) => texts.set(normalize(t), ok));
  unique.set(JSON.stringify([c.name, c.hp, c.attacks, c.abilities, c.effect && normalize(c.effect)]), parts.every(([, ok]) => ok));
}
const pct = (a: number, b: number) => `${a}/${b} (${((100 * a) / b).toFixed(1)}%)`;
const yes = (m: Map<string, boolean>) => [...m.values()].filter(Boolean).length;
console.log('different cards fully playable now:', pct(yes(unique), unique.size));
console.log('effect texts scripted:', pct(yes(texts), texts.size));
const shapes = new Map<string, number>();
for (const t of texts.keys()) shapes.set(shape(t), (shapes.get(shape(t)) ?? 0) + 1);
const sizes = [...shapes.values()].sort((a, b) => b - a);
console.log('distinct shapes:', shapes.size, '| used once:', sizes.filter((n) => n === 1).length);
for (const n of [50, 100, 200, 400]) console.log(`  top ${n} shapes cover`, pct(sizes.slice(0, n).reduce((a, b) => a + b, 0), texts.size));
const done = new Set([...texts].filter(([, ok]) => ok).map(([t]) => shape(t)));
console.log('texts sharing a shape with something already scripted:', pct([...texts.keys()].filter((t) => done.has(shape(t))).length, texts.size));
console.log([...shapes].sort((a, b) => b[1] - a[1]).slice(0, 8));
