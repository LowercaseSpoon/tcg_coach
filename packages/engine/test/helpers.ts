import assert from 'node:assert/strict';
import { cards } from '../src/data.ts';
import { Game } from '../src/game.ts';
import type { Card, Mon, Player, Side, State } from '../src/types.ts';

const byName = (name: string) => { const d = Object.values(cards).find((c) => c.name === name); assert(d, `no card ${name}`); return d.id; };
const LINE: Record<string, string[]> = {
  'Dragapult ex': ['Dreepy', 'Drakloak', 'Dragapult ex'], Drakloak: ['Dreepy', 'Drakloak'], "N's Zoroark ex": ["N's Zorua", "N's Zoroark ex"],
  Dudunsparce: ['Dunsparce', 'Dudunsparce'], 'Dudunsparce ex': ['Dunsparce', 'Dudunsparce ex'],
};
const E: Record<string, string> = { D: 'Basic Darkness Energy', P: 'Basic Psychic Energy', R: 'Basic Fire Energy' };

export interface MonSpec { name: string; energy?: string; damage?: number; tool?: string; poisoned?: boolean; confused?: boolean; since?: number }
export interface SideSpec { active: MonSpec | string; bench?: (MonSpec | string)[]; hand?: string[]; deck?: string[]; discard?: string[]; prizes?: number; koOn?: number }

/** Build an exact board position. Player 1 is to move on turn 5 unless stated. */
export function board(a: SideSpec, b: SideSpec, extra: Partial<State> = {}): Game {
  let uid = 0;
  const card = (name: string, owner: Side): Card => ({ uid: uid++, def: byName(name), owner });
  const mon = (x: MonSpec | string, o: Side): Mon => {
    const m = typeof x === 'string' ? { name: x } : x;
    return {
      stack: (LINE[m.name] ?? [m.name]).map((n) => card(n, o)), energy: [...(m.energy ?? '')].map((e) => card(E[e]!, o)), tool: m.tool ? card(m.tool, o) : null,
      damage: m.damage ?? 0, since: m.since ?? 1, poisoned: !!m.poisoned, confused: !!m.confused, used: {}, cantAttackOn: -1, protectedOn: -1,
    };
  };
  const side = (s: SideSpec, o: Side): Player => ({
    active: mon(s.active, o), bench: (s.bench ?? []).map((m) => mon(m, o)), hand: (s.hand ?? []).map((n) => card(n, o)),
    deck: (s.deck ?? Array(10).fill('Judge')).map((n) => card(n, o)), discard: (s.discard ?? []).map((n) => card(n, o)),
    prizes: Array.from({ length: s.prizes ?? 6 }, () => card('Judge', o)),
    supporterOn: -1, energyOn: -1, retreatOn: -1, stadiumOn: -1, itemLockOn: -1, exBoostOn: -1, koOn: s.koOn ?? -1, shared: {},
  });
  return Game.resume(cards, { rng: [1, 2, 3, 4], turn: 5, current: 0, phase: 'main', players: [side(a, 0), side(b, 1)], stadium: null, winner: null, reason: '', ...extra });
}
export const stadium = (name: string): Card => ({ uid: 9999, def: byName(name), owner: 0 });
export const labels = (g: Game) => g.pending!.options.map((o) => o.label);
export const can = (g: Game, text: string) => g.pending?.kind === 'action' && labels(g).some((l) => l.includes(text));
/** Pick options by label text, in order. */
export function pick(g: Game, ...texts: string[]): void {
  const c = g.pending!, used = new Set<number>();
  for (const t of texts) { const i = c.options.findIndex((o, k) => !used.has(k) && o.label.includes(t)); assert(i >= 0, `"${t}" not in ${JSON.stringify(labels(g))}`); used.add(i); }
  g.choose([...used]);
}
export const names = (g: Game, list: Card[]) => list.map(g.cardName).sort();
/** Make the next coin flip land the given way. */
export function rig(g: Game, heads: boolean): void { g.random = () => (heads ? 0.1 : 0.9); }
