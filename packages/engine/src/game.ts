import { abilities, attacks, normalize, trainers } from './effects.ts';
import type { AttackDef, Card, CardDef, Choice, Fx, Mon, Option, Player, Side, State } from './types.ts';

const OVER = Symbol('game over');
const BENCH_SIZE = 5;
export const other = (p: Side): Side => (p === 0 ? 1 : 0);

export type CardDb = Record<string, CardDef>;
export type DeckList = { id: string; count: number }[];

function seedState(seed: string): State['rng'] {
  const out: number[] = [];
  for (let k = 0; k < 4; k++) {
    let h = 2166136261 ^ (k * 0x9e3779b9);
    for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    out.push((h ^ (h >>> 15)) >>> 0);
  }
  return out as State['rng'];
}

const newPlayer = (): Player => ({
  deck: [], hand: [], discard: [], prizes: [], active: null, bench: [],
  supporterOn: -1, energyOn: -1, retreatOn: -1, stadiumOn: -1, itemLockOn: -1, exBoostOn: -1, koOn: -1, shared: {},
});

export class Game {
  s: State;
  pending: Choice | null = null;
  /** Seed + decisions fully describe a match. */
  decisions: number[][] = [];
  log: { text: string; only?: Side }[] = [];
  /** Counts how often each effect ran, for coverage reports. */
  ran = new Map<string, number>();
  readonly db: CardDb;
  private fx: Fx;

  private constructor(db: CardDb, state: State, resume: boolean) {
    this.db = db;
    this.s = state;
    this.fx = this.run(resume);
    this.advance([]);
  }

  static start(db: CardDb, decks: [DeckList, DeckList], seed: string): Game {
    const players: [Player, Player] = [newPlayer(), newPlayer()];
    let uid = 0;
    decks.forEach((deck, p) => deck.forEach(({ id, count }) => {
      if (!db[id]) throw new Error(`Unknown card ${id}`);
      for (let i = 0; i < count; i++) players[p]!.deck.push({ uid: uid++, def: id, owner: p as Side });
    }));
    return new Game(db, {
      rng: seedState(seed), turn: 0, current: 0, phase: 'setup', players, stadium: null, winner: null, reason: '',
    }, false);
  }

  /** Continue from a saved state. Only valid for states taken while waiting for a main-phase action. */
  static resume(db: CardDb, state: State): Game { return new Game(db, structuredClone(state), true); }

  static replay(db: CardDb, decks: [DeckList, DeckList], seed: string, decisions: number[][]): Game {
    const g = Game.start(db, decks, seed);
    for (const d of decisions) g.choose(d);
    return g;
  }

  choose(picks: number[]): void {
    const c = this.pending;
    if (!c) throw new Error('The game is over');
    if (picks.length < c.min || picks.length > c.max || new Set(picks).size !== picks.length
      || picks.some((i) => !Number.isInteger(i) || i < 0 || i >= c.options.length)) {
      throw new Error(`Illegal choice ${JSON.stringify(picks)} for "${c.prompt}"`);
    }
    this.decisions.push([...picks]);
    this.advance(picks);
  }

  private advance(picks: number[]): void {
    const r = this.fx.next(picks);
    this.pending = r.done ? null : r.value;
  }

  // ---------- lookups ----------
  def(c: Card): CardDef { return this.db[c.def]!; }
  top(m: Mon): CardDef { return this.def(m.stack[m.stack.length - 1]!); }
  me(p: Side): Player { return this.s.players[p]; }
  mons(p: Side): Mon[] { const q = this.me(p); return q.active ? [q.active, ...q.bench] : [...q.bench]; }
  isPokemon = (c: Card) => this.def(c).category === 'Pokemon';
  isBasicMon = (c: Card) => this.isPokemon(c) && this.def(c).stage === 'Basic';
  isBasicEnergy = (c: Card) => this.def(c).category === 'Energy' && this.def(c).name.startsWith('Basic ');
  /** TCGdex has no type field on basic Energy, so it comes from the name. */
  energyType(c: Card): string { return /^Basic (\w+) Energy$/.exec(this.def(c).name)?.[1] ?? 'Colorless'; }
  isEx(d: CardDef): boolean { return / ex$/.test(d.name); }
  isType(m: Mon, t: string): boolean { return this.top(m).types?.includes(t) ?? false; }
  isNs(m: Mon): boolean { return this.top(m).name.startsWith("N's "); }
  stadiumIs(name: string): boolean { return !!this.s.stadium && this.def(this.s.stadium).name === name; }
  maxHp(m: Mon): number {
    const d = this.top(m);
    return (d.hp ?? 0) - (d.stage === 'Stage2' && this.stadiumIs('Gravity Mountain') ? 30 : 0);
  }
  retreatCost(m: Mon): number { return this.isNs(m) && this.stadiumIs("N's Castle") ? 0 : this.top(m).retreat ?? 0; }
  hasAbilities(m: Mon): boolean { return !(this.isType(m, 'Colorless') && this.stadiumIs("Team Rocket's Watchtower")); }
  describe(m: Mon): string { return `${this.top(m).name} (${this.maxHp(m) - m.damage}/${this.maxHp(m)})`; }

  // ---------- randomness ----------
  random(): number { // sfc32
    let [a, b, c, d] = this.s.rng;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = ((c << 21) | (c >>> 11)) + t | 0;
    this.s.rng = [a, b, c, d];
    return (t >>> 0) / 4294967296;
  }
  shuffle(p: Side): void {
    const d = this.me(p).deck;
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [d[i], d[j]] = [d[j]!, d[i]!]; }
  }
  flip(why: string): boolean { const h = this.random() < 0.5; this.say(`Coin flip for ${why}: ${h ? 'heads' : 'tails'}`); return h; }

  // ---------- building blocks used by card effects ----------
  say(text: string, only?: Side): void { this.log.push(only === undefined ? { text } : { text, only }); }

  *pick<T>(player: Side, kind: string, prompt: string, items: T[], label: (t: T) => string, min = 1, max = 1): Fx<T[]> {
    const hi = Math.min(max, items.length), lo = Math.min(min, hi);
    if (hi === 0) return [];
    const picks = yield { player, kind, prompt, min: lo, max: hi, options: items.map((t): Option => ({ label: label(t) })) };
    return picks.map((i) => items[i]!);
  }
  *pickMon(p: Side, kind: string, prompt: string, list: Mon[]): Fx<Mon | undefined> {
    return (yield* this.pick(p, kind, prompt, list, (m) => this.describe(m)))[0];
  }
  cardName = (c: Card) => this.def(c).name;

  draw(p: Side, n: number): number {
    const q = this.me(p), got = q.deck.splice(0, n);
    q.hand.push(...got);
    this.say(`Player ${p + 1} draws ${got.length}`);
    if (got.length) this.say(`Drew ${got.map(this.cardName).join(', ')}`, p);
    return got.length;
  }
  take(from: Card[], c: Card): Card {
    const i = from.indexOf(c);
    if (i < 0) throw new Error(`Card ${c.uid} is not where it should be`);
    return from.splice(i, 1)[0]!;
  }
  /** Take matching cards out of the deck. The player may always find fewer. Caller shuffles. */
  *search(p: Side, what: string, match: (c: Card) => boolean, max = 1): Fx<Card[]> {
    const q = this.me(p);
    const found = yield* this.pick(p, 'search', `Search your deck for ${what}`, q.deck.filter(match), this.cardName, 0, max);
    found.forEach((c) => this.take(q.deck, c));
    return found;
  }
  *searchToHand(p: Side, what: string, match: (c: Card) => boolean, max = 1): Fx {
    const found = yield* this.search(p, what, match, max);
    this.me(p).hand.push(...found);
    this.say(`Player ${p + 1} reveals ${found.map(this.cardName).join(', ') || 'nothing'}`);
  }
  *discardFromHand(p: Side, n: number): Fx {
    const q = this.me(p);
    for (const c of yield* this.pick(p, 'discard', `Discard ${n} from your hand`, q.hand, this.cardName, n, n)) {
      q.discard.push(this.take(q.hand, c));
      this.say(`Player ${p + 1} discards ${this.cardName(c)}`);
    }
  }
  handIntoDeck(p: Side): void { const q = this.me(p); q.deck.push(...q.hand.splice(0)); this.shuffle(p); }

  newMon(c: Card): Mon {
    return { stack: [c], energy: [], tool: null, damage: 0, since: this.s.turn, poisoned: false, confused: false, used: {}, cantAttackOn: -1, protectedOn: -1 };
  }
  putOnBench(p: Side, c: Card): Mon {
    const m = this.newMon(c);
    this.me(p).bench.push(m);
    this.say(`Player ${p + 1} benches ${this.cardName(c)}`);
    if (this.s.phase === 'main' && this.stadiumIs('Risky Ruins') && !this.isType(m, 'Darkness')) {
      m.damage += 20; this.count('stadium: Risky Ruins');
      this.say(`Risky Ruins puts 2 damage counters on ${this.cardName(c)}`);
    }
    return m;
  }
  /** Conditions and attack effects end when a Pokémon evolves or leaves the Active Spot. */
  clearEffects(m: Mon): void { m.poisoned = m.confused = false; m.cantAttackOn = m.protectedOn = -1; }
  switchIn(p: Side, m: Mon): void {
    const q = this.me(p), old = q.active, i = q.bench.indexOf(m);
    if (old) { this.clearEffects(old); q.bench[i] = old; } else q.bench.splice(i, 1);
    q.active = m;
    this.say(`Player ${p + 1}'s ${this.top(m).name} is now Active`);
  }
  allCards(m: Mon): Card[] { return [...m.stack, ...m.energy, ...(m.tool ? [m.tool] : [])]; }
  removeMon(p: Side, m: Mon): Card[] {
    const q = this.me(p);
    if (q.active === m) q.active = null; else q.bench.splice(q.bench.indexOf(m), 1);
    return this.allCards(m);
  }
  count(key: string): void { this.ran.set(key, (this.ran.get(key) ?? 0) + 1); }

  /** Damage from an attack, in the official order: boosts, Weakness, Resistance, effects on the target. */
  hit(p: Side, attacker: Mon, target: Mon, base: number, ignoreEffects = false): void {
    if (base <= 0) return;
    if (this.top(target).tera && !this.s.players.some((q) => q.active === target)) { this.say(`${this.top(target).name} takes no damage on the Bench`); return; }
    let d = base;
    if (this.me(other(p)).active === target) {
      if (this.me(p).exBoostOn === this.s.turn && this.isEx(this.top(target))) { d += 40; this.count("boost: Black Belt's Training"); }
      if (attacker.poisoned && attacker.tool && this.def(attacker.tool).name === 'Binding Mochi') { d += 40; this.count('boost: Binding Mochi'); }
      const types = this.top(attacker).types ?? [];
      if (this.top(target).weaknesses?.some((w) => types.includes(w.type))) d *= 2;
      if (this.top(target).resistances?.some((r) => types.includes(r.type))) d -= 30;
    }
    if (!ignoreEffects && this.isProtected(target)) { this.say(`${this.top(target).name} is protected`); return; }
    d = Math.max(0, d);
    target.damage += d;
    this.say(`${this.top(attacker).name} does ${d} to ${this.describe(target)}`);
  }
  isProtected(m: Mon): boolean { return m.protectedOn === this.s.turn; }

  // ---------- winning, knock outs, promotion ----------
  finish(winner: Side | 'draw', reason: string): never {
    this.s.winner = winner; this.s.reason = reason; this.s.phase = 'over';
    this.say(winner === 'draw' ? `Draw: ${reason}` : `Player ${winner + 1} wins: ${reason}`);
    throw OVER;
  }

  *settle(): Fx {
    for (const p of [0, 1] as Side[]) {
      for (const m of this.mons(p).filter((x) => x.damage >= this.maxHp(x))) {
        const d = this.top(m), n = this.isEx(d) ? (d.name.startsWith('Mega ') ? 3 : 2) : 1;
        this.say(`Player ${p + 1}'s ${d.name} is Knocked Out`);
        this.me(p).discard.push(...this.removeMon(p, m));
        if (this.s.phase === 'main' && this.s.current !== p) this.me(p).koOn = this.s.turn;
        const o = this.me(other(p));
        o.hand.push(...o.prizes.splice(0, n));
      }
    }
    const score = ([0, 1] as Side[]).map((p) => Number(this.me(p).prizes.length === 0) + Number(this.mons(other(p)).length === 0));
    if (score[0]! + score[1]! > 0) {
      if (score[0] === score[1]) this.finish('draw', 'both players met a win condition (sudden death is not implemented)');
      const w: Side = score[0]! > score[1]! ? 0 : 1;
      this.finish(w, this.me(w).prizes.length === 0 ? 'took every Prize card' : 'opponent has no Pokémon left');
    }
    for (const p of [other(this.s.current), this.s.current]) {
      if (!this.me(p).active) {
        const m = yield* this.pickMon(p, 'promote', 'Choose your new Active Pokémon', this.me(p).bench);
        this.switchIn(p, m!);
      }
    }
  }

  // ---------- match flow ----------
  private *run(resume: boolean): Fx {
    try {
      if (resume) yield* this.finishTurn(); else yield* this.setup();
      for (;;) { yield* this.beginTurn(); yield* this.finishTurn(); }
    } catch (e) { if (e !== OVER) throw e; }
  }

  private *setup(): Fx {
    const s = this.s, caller: Side = this.random() < 0.5 ? 0 : 1;
    const [first] = yield* this.pick(caller, 'first', 'You won the coin flip. Go first or second?', [true, false], (b) => (b ? 'Go first' : 'Go second'));
    s.current = first ? caller : other(caller);
    const mulligans = [0, 0];
    for (const p of [0, 1] as Side[]) {
      const q = this.me(p);
      for (;;) {
        this.shuffle(p); q.hand = q.deck.splice(0, 7);
        if (q.hand.some(this.isBasicMon)) break;
        mulligans[p]!++; q.deck.push(...q.hand.splice(0));
      }
    }
    for (const p of [s.current, other(s.current)]) {
      const q = this.me(p);
      const [a] = yield* this.pick(p, 'setup-active', 'Choose your Active Pokémon', q.hand.filter(this.isBasicMon), this.cardName);
      q.active = this.newMon(this.take(q.hand, a!));
      yield* this.setupBench(p);
      q.prizes = q.deck.splice(0, 6);
    }
    for (const p of [0, 1] as Side[]) {
      const extra = mulligans[other(p)]! - mulligans[p]!;
      if (extra <= 0) continue;
      const counts = Array.from({ length: extra + 1 }, (_, i) => extra - i);
      const [n] = yield* this.pick(p, 'mulligan', 'Extra cards to draw for mulligans', counts, String);
      if (n) { this.draw(p, n); yield* this.setupBench(p); }
    }
  }
  private *setupBench(p: Side): Fx {
    const q = this.me(p);
    const list = yield* this.pick(p, 'setup-bench', 'Choose Pokémon for your Bench', q.hand.filter(this.isBasicMon), this.cardName, 0, BENCH_SIZE - q.bench.length);
    list.forEach((c) => this.putOnBench(p, this.take(q.hand, c)));
  }

  private *beginTurn(): Fx {
    const s = this.s;
    if (s.turn > 0) s.current = other(s.current);
    s.turn++; s.phase = 'main';
    this.say(`--- Turn ${s.turn}: Player ${s.current + 1} ---`);
    if (!this.me(s.current).deck.length) this.finish(other(s.current), 'opponent could not draw');
    this.draw(s.current, 1);
  }

  private *finishTurn(): Fx {
    for (;;) {
      const acts = this.legalActions();
      const [i] = yield { player: this.s.current, kind: 'action', prompt: 'Your move', min: 1, max: 1, options: acts };
      const ended = yield* acts[i!]!.run();
      yield* this.settle();
      if (ended) break;
    }
    this.s.phase = 'checkup';
    for (const p of [0, 1] as Side[]) {
      const m = this.me(p).active;
      if (m?.poisoned) { m.damage += 10; this.say(`Poison: ${this.describe(m)}`); }
    }
    yield* this.settle();
  }

  // ---------- legal actions ----------
  canPay(m: Mon, cost: string[]): boolean {
    const pool = m.energy.map((e) => this.energyType(e));
    for (const c of cost.filter((x) => x !== 'Colorless')) { const i = pool.indexOf(c); if (i < 0) return false; pool.splice(i, 1); }
    return pool.length >= cost.filter((x) => x === 'Colorless').length;
  }

  /** Hints for bots only: would this Energy bring an attack closer, and how hard can this Pokémon hit now? */
  private energyHelps(m: Mon, e: Card): boolean {
    const have = m.energy.map((x) => this.energyType(x)), t = this.energyType(e);
    return (this.top(m).attacks ?? []).some((a) => {
      const cost = a.cost ?? [], n = (list: string[]) => list.filter((x) => x === t).length;
      return n(have) < n(cost) || (cost.includes('Colorless') && have.length < cost.length);
    });
  }
  private bestAttack(m: Mon): number {
    return Math.max(0, ...(this.top(m).attacks ?? []).filter((a) => this.canPay(m, a.cost ?? [])).map((a) => parseInt(String(a.damage ?? 0), 10) || 50));
  }

  private legalActions(): (Option & { run: () => Fx<boolean> })[] {
    const g = this, { turn } = this.s, p = this.s.current, q = this.me(p);
    const out: (Option & { run: () => Fx<boolean> })[] = [];
    const add = (tag: string, label: string, run: () => Fx, value?: number, ends = false) =>
      out.push({ tag, label, ...(value === undefined ? {} : { value }), run: function* () { g.say(`Player ${p + 1}: ${label}`); yield* run(); return ends; } });
    const seen = new Set<string>();

    for (const c of q.hand) {
      if (seen.has(c.def)) continue; // identical copies are the same move
      seen.add(c.def);
      const d = this.def(c);
      if (d.category === 'Energy') {
        if (q.energyOn !== turn) for (const m of this.mons(p)) add('energy', `Attach ${d.name} to ${this.describe(m)}`, function* () { q.energyOn = turn; m.energy.push(g.take(q.hand, c)); }, this.energyHelps(m, c) ? (m === q.active ? 2 : 1) : 0);
      } else if (d.category === 'Pokemon') {
        if (d.stage === 'Basic') {
          if (q.bench.length < BENCH_SIZE) add('basic', `Bench ${d.name}`, function* () {
            const m = g.putOnBench(p, g.take(q.hand, c));
            const a = d.abilities?.[0], script = a && abilities[normalize(a.effect)];
            if (a && script?.onBench && g.hasAbilities(m) && script.can(g, p, m)) {
              const [yes] = yield* g.pick(p, 'may', `Use ${a.name}?`, [true, false], (b) => (b ? 'Yes' : 'No'));
              if (yes) { g.count(`ability: ${a.name}`); yield* script.use(g, p, m); }
            }
          });
        } else if (turn > 2) {
          for (const m of this.mons(p)) if (this.top(m).name === d.evolveFrom && m.since < turn) {
            add('evolve', `Evolve ${this.describe(m)} into ${d.name}`, function* () { m.stack.push(g.take(q.hand, c)); m.since = turn; g.clearEffects(m); });
          }
        }
      } else if (d.trainerType === 'Tool') {
        for (const m of this.mons(p)) if (!m.tool) add('tool', `Attach ${d.name} to ${this.describe(m)}`, function* () { m.tool = g.take(q.hand, c); });
      } else if (d.trainerType === 'Stadium') {
        if (q.stadiumOn !== turn && !this.stadiumIs(d.name)) add('stadium', `Play ${d.name}`, function* () {
          q.stadiumOn = turn;
          const old = g.s.stadium; if (old) g.me(old.owner).discard.push(old);
          g.s.stadium = g.take(q.hand, c); g.count(`stadium: ${d.name}`);
        });
      } else {
        const supporter = d.trainerType === 'Supporter', script = trainers[normalize(d.effect ?? '')];
        if (!script || (supporter ? q.supporterOn === turn || turn === 1 : q.itemLockOn === turn)) continue;
        if (script.can && !script.can(this, p)) continue;
        add(supporter ? 'supporter' : 'item', `Play ${d.name}`, function* () {
          if (supporter) q.supporterOn = turn;
          g.take(q.hand, c); g.count(`trainer: ${d.name}`);
          // The card itself is in limbo while it resolves, so it can't be shuffled away or picked.
          g.limbo.push(c); yield* script.play(g, p); g.limbo.pop(); q.discard.push(c);
        });
      }
    }

    for (const m of this.mons(p)) for (const a of this.top(m).abilities ?? []) {
      const script = abilities[normalize(a.effect)];
      if (!script || script.onBench || !this.hasAbilities(m) || !script.can(this, p, m)) continue;
      if (script.shared ? q.shared[a.name] === turn : m.used[a.name] === turn) continue;
      add('ability', `Use ${a.name} (${this.describe(m)})`, function* () {
        if (script.shared) q.shared[a.name] = turn; else m.used[a.name] = turn;
        g.count(`ability: ${a.name}`); yield* script.use(g, p, m);
      });
    }

    const act = q.active!;
    const cost = this.retreatCost(act);
    if (q.retreatOn !== turn && q.bench.length && act.energy.length >= cost) add('retreat', `Retreat ${this.describe(act)}`, function* () {
      q.retreatOn = turn;
      for (const e of yield* g.pick(p, 'retreat-pay', `Discard ${cost} Energy to retreat`, act.energy, g.cardName, cost, cost)) q.discard.push(g.take(act.energy, e));
      const m = yield* g.pickMon(p, 'switch', 'Choose your new Active Pokémon', q.bench);
      g.switchIn(p, m!);
    }, Number(this.bestAttack(act) === 0 && q.bench.some((m) => this.bestAttack(m) > 0)));
    if (turn > 1 && act.cantAttackOn !== turn) for (const a of this.top(act).attacks ?? []) {
      if (this.canPay(act, a.cost ?? [])) add('attack', `Attack with ${a.name}`, () => this.attack(p, act, a), parseInt(String(a.damage ?? 0), 10) || 0, true);
    }
    add('pass', 'End turn', function* () {}, undefined, true);
    return out;
  }
  limbo: Card[] = [];

  private *attack(p: Side, m: Mon, a: AttackDef): Fx {
    if (m.confused && !this.flip('Confusion')) { m.damage += 30; this.say(`${this.top(m).name} hurts itself`); return; }
    yield* this.resolveAttack(p, m, a);
  }
  *resolveAttack(p: Side, m: Mon, a: AttackDef): Fx {
    const base = parseInt(String(a.damage ?? 0), 10) || 0, target = this.me(other(p)).active!;
    this.count(`attack: ${a.name}`);
    if (!a.effect) { this.hit(p, m, target, base); return; }
    const script = attacks[normalize(a.effect)];
    if (!script) throw new Error(`No script for attack "${a.name}"`);
    yield* script(this, { p, mon: m, base, target });
  }
}

/** Effect texts in a deck that the engine has no script for. Such decks need manual handling. */
export function unsupported(db: CardDb, deck: DeckList): string[] {
  const stadiumsAndTools = new Set(['Risky Ruins', 'Gravity Mountain', "N's Castle", "Team Rocket's Watchtower", 'Binding Mochi']);
  const out: string[] = [];
  for (const { id } of deck) {
    const d = db[id]!;
    for (const a of d.abilities ?? []) if (!abilities[normalize(a.effect)]) out.push(`${d.name}: ${a.name}`);
    for (const a of d.attacks ?? []) if (a.effect && !attacks[normalize(a.effect)]) out.push(`${d.name}: ${a.name}`);
    if (d.category === 'Trainer' && !trainers[normalize(d.effect ?? '')] && !stadiumsAndTools.has(d.name)) out.push(d.name);
    if (d.category === 'Energy' && !d.name.startsWith('Basic ')) out.push(d.name);
  }
  return out;
}

/** What one player is allowed to know. This is what a server would send. */
export function viewFor(g: Game, p: Side) {
  const pub = (q: Player) => ({ active: q.active, bench: q.bench, discard: q.discard, deckCount: q.deck.length, handCount: q.hand.length, prizeCount: q.prizes.length });
  const c = g.pending;
  return {
    turn: g.s.turn, current: g.s.current, phase: g.s.phase, winner: g.s.winner, stadium: g.s.stadium,
    you: { ...pub(g.me(p)), hand: g.me(p).hand }, opponent: pub(g.me(other(p))),
    choice: c?.player === p ? { ...c, options: c.options.map(({ label, tag }) => ({ label, tag })) } : null,
    waitingFor: c?.player ?? null,
    log: g.log.filter((l) => l.only === undefined || l.only === p).map((l) => l.text),
  };
}
