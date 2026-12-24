import { other, type Game } from './game.ts';
import type { Card, Fx, Mon, Side } from './types.ts';

/**
 * Card logic, keyed by the effect's exact text rather than the card's name. Reprints and other cards with
 * the same wording work automatically, and changed wording is reported as unsupported instead of misplayed.
 */
export const normalize = (t: string) => t.replace(/’/g, "'").replace(/\s+/g, ' ').trim();

interface Trainer { can?(g: Game, p: Side): boolean; play(g: Game, p: Side): Fx }
interface Ability {
  can(g: Game, p: Side, m: Mon): boolean; use(g: Game, p: Side, m: Mon): Fx;
  /** Limited to one use per turn across all copies. */
  shared?: boolean;
  /** Triggers when played from hand to the Bench. */
  onBench?: boolean;
}
interface AttackCtx { p: Side; mon: Mon; base: number; target: Mon }

const deckLeft = (g: Game, p: Side) => g.me(p).deck.length > 0;
const benchRoom = (g: Game, p: Side) => 5 - g.me(p).bench.length;
const wasKnockedOut = (g: Game, p: Side) => g.me(p).koOn === g.s.turn - 1;
const isKind = (g: Game, kind: string) => (c: Card) => g.def(c).trainerType === kind;

export const trainers: Record<string, Trainer> = {
  // Lillie's Determination
  'Shuffle your hand into your deck. Then, draw 6 cards. If you have exactly 6 Prize cards remaining, draw 8 cards instead.': {
    *play(g, p) { g.handIntoDeck(p); g.draw(p, g.me(p).prizes.length === 6 ? 8 : 6); },
  },
  // Boss's Orders
  "Switch in 1 of your opponent's Benched Pokémon to the Active Spot.": {
    can: (g, p) => g.me(other(p)).bench.length > 0,
    *play(g, p) { const m = yield* g.pickMon(p, 'gust', 'Choose a Pokémon to bring in', g.me(other(p)).bench); g.switchIn(other(p), m!); },
  },
  // Janine's Secret Art
  'Choose up to 2 of your {D} Pokémon. For each of those Pokémon, search your deck for a Basic {D} Energy card and attach it to that Pokémon. Then, shuffle your deck. If you attached Energy to your Active Pokémon in this way, it is now Poisoned.': {
    can: (g, p) => deckLeft(g, p) && g.mons(p).some((m) => g.isType(m, 'Darkness')),
    *play(g, p) {
      const list = yield* g.pick(p, 'attach-to', 'Choose up to 2 {D} Pokémon', g.mons(p).filter((m) => g.isType(m, 'Darkness')), (m) => g.describe(m), 1, 2);
      for (const m of list) {
        const [e] = yield* g.search(p, 'a Basic {D} Energy', (c) => g.isBasicEnergy(c) && g.energyType(c) === 'Darkness');
        if (e) { m.energy.push(e); if (m === g.me(p).active) m.poisoned = true; }
      }
      g.shuffle(p);
    },
  },
  // Black Belt's Training
  "During this turn, attacks used by your Pokémon do 40 more damage to your opponent's Active Pokémon ex (before applying Weakness and Resistance).": {
    *play(g, p) { g.me(p).exBoostOn = g.s.turn; },
  },
  // Judge
  'Each player shuffles their hand into their deck and draws 4 cards.': {
    *play(g, p) { for (const x of [p, other(p)]) { g.handIntoDeck(x); g.draw(x, 4); } },
  },
  // Cyrano
  'Search your deck for up to 3 Pokémon ex, reveal them, and put them into your hand. Then, shuffle your deck.': {
    can: deckLeft,
    *play(g, p) { yield* g.searchToHand(p, 'up to 3 Pokémon ex', (c) => g.isPokemon(c) && g.isEx(g.def(c)), 3); g.shuffle(p); },
  },
  // N's PP Up
  "Attach a Basic Energy card from your discard pile to 1 of your Benched N's Pokémon.": {
    can: (g, p) => g.me(p).discard.some(g.isBasicEnergy) && g.me(p).bench.some((m) => g.isNs(m)),
    *play(g, p) {
      const q = g.me(p);
      const [e] = yield* g.pick(p, 'recover-energy', 'Choose an Energy from your discard pile', q.discard.filter(g.isBasicEnergy), g.cardName);
      const m = yield* g.pickMon(p, 'attach-to', "Attach to a Benched N's Pokémon", q.bench.filter((x) => g.isNs(x)));
      m!.energy.push(g.take(q.discard, e!));
    },
  },
  // Ultra Ball
  'You can use this card only if you discard 2 other cards from your hand. Search your deck for a Pokémon, reveal it, and put it into your hand. Then, shuffle your deck.': {
    can: (g, p) => g.me(p).hand.length >= 3 && deckLeft(g, p),
    *play(g, p) { yield* g.discardFromHand(p, 2); yield* g.searchToHand(p, 'a Pokémon', g.isPokemon); g.shuffle(p); },
  },
  // Buddy-Buddy Poffin
  'Search your deck for up to 2 Basic Pokémon with 70 HP or less and put them onto your Bench. Then, shuffle your deck.': {
    can: (g, p) => deckLeft(g, p) && benchRoom(g, p) > 0,
    *play(g, p) {
      const found = yield* g.search(p, 'up to 2 Basic Pokémon with 70 HP or less', (c) => g.isBasicMon(c) && (g.def(c).hp ?? 0) <= 70, Math.min(2, benchRoom(g, p)));
      found.forEach((c) => g.putOnBench(p, c)); g.shuffle(p);
    },
  },
  // Poké Pad
  "Search your deck for a Pokémon that doesn't have a Rule Box, reveal it, and put it into your hand. Then, shuffle your deck. (Pokémon ex, Pokémon V, etc. have Rule Boxes.)": {
    can: deckLeft,
    *play(g, p) { yield* g.searchToHand(p, 'a Pokémon without a Rule Box', (c) => g.isPokemon(c) && !g.isEx(g.def(c))); g.shuffle(p); },
  },
  // Night Stretcher
  'Put a Pokémon or a Basic Energy card from your discard pile into your hand.': {
    can: (g, p) => g.me(p).discard.some((c) => g.isPokemon(c) || g.isBasicEnergy(c)),
    *play(g, p) {
      const q = g.me(p);
      const [c] = yield* g.pick(p, 'recover', 'Choose a card from your discard pile', q.discard.filter((x) => g.isPokemon(x) || g.isBasicEnergy(x)), g.cardName);
      q.hand.push(g.take(q.discard, c!));
    },
  },
  // Secret Box
  'You can use this card only if you discard 3 other cards from your hand. Search your deck for an Item card, a Pokémon Tool card, a Supporter card, and a Stadium card, reveal them, and put them into your hand. Then, shuffle your deck.': {
    can: (g, p) => g.me(p).hand.length >= 4 && deckLeft(g, p),
    *play(g, p) {
      yield* g.discardFromHand(p, 3);
      for (const kind of ['Item', 'Tool', 'Supporter', 'Stadium']) yield* g.searchToHand(p, `a ${kind} card`, isKind(g, kind));
      g.shuffle(p);
    },
  },
  // Special Red Card
  'You can use this card only if your opponent has 3 or fewer Prize cards remaining. Your opponent shuffles their hand and puts it on the bottom of their deck. If they put any cards on the bottom of their deck in this way, they draw 3 cards.': {
    can: (g, p) => g.me(other(p)).prizes.length <= 3 && g.me(other(p)).hand.length > 0,
    *play(g, p) {
      const o = g.me(other(p)), rest = o.deck;
      o.deck = o.hand.splice(0); g.shuffle(other(p)); o.deck = [...rest, ...o.deck];
      g.draw(other(p), 3);
    },
  },
  // Crispin
  'Search your deck for up to 2 Basic Energy cards of different types, reveal them, and put 1 of them into your hand. Attach the other to 1 of your Pokémon. Then, shuffle your deck.': {
    can: deckLeft,
    *play(g, p) {
      const [a] = yield* g.search(p, 'a Basic Energy to put into your hand', g.isBasicEnergy);
      if (a) {
        g.me(p).hand.push(a);
        const [b] = yield* g.search(p, 'a Basic Energy of a different type to attach', (c) => g.isBasicEnergy(c) && g.energyType(c) !== g.energyType(a));
        if (b) { const m = yield* g.pickMon(p, 'attach-to', `Attach ${g.cardName(b)}`, g.mons(p)); m!.energy.push(b); }
      }
      g.shuffle(p);
    },
  },
  // Rosa's Encouragement
  'You can use this card only if you have more Prize cards remaining than your opponent. Attach up to 2 Basic Energy cards from your discard pile to 1 of your Stage 2 Pokémon.': {
    can: (g, p) => g.me(p).prizes.length > g.me(other(p)).prizes.length && g.me(p).discard.some(g.isBasicEnergy) && g.mons(p).some((m) => g.top(m).stage === 'Stage2'),
    *play(g, p) {
      const q = g.me(p);
      const m = yield* g.pickMon(p, 'attach-to', 'Choose a Stage 2 Pokémon', g.mons(p).filter((x) => g.top(x).stage === 'Stage2'));
      for (const e of yield* g.pick(p, 'recover-energy', 'Attach up to 2 Basic Energy', q.discard.filter(g.isBasicEnergy), g.cardName, 1, 2)) m!.energy.push(g.take(q.discard, e));
    },
  },
  // Crushing Hammer
  "Flip a coin. If heads, discard an Energy from 1 of your opponent's Pokémon.": {
    can: (g, p) => g.mons(other(p)).some((m) => m.energy.length > 0),
    *play(g, p) {
      if (!g.flip('Crushing Hammer')) return;
      const m = yield* g.pickMon(p, 'target', 'Discard Energy from which Pokémon?', g.mons(other(p)).filter((x) => x.energy.length > 0));
      const [e] = yield* g.pick(p, 'target-energy', 'Choose the Energy', m!.energy, g.cardName);
      g.me(other(p)).discard.push(g.take(m!.energy, e!));
    },
  },
  // Unfair Stamp
  "You can use this card only if any of your Pokémon were Knocked Out during your opponent's last turn. Each player shuffles their hand into their deck. Then, you draw 5 cards, and your opponent draws 2 cards.": {
    can: wasKnockedOut,
    *play(g, p) { g.handIntoDeck(p); g.handIntoDeck(other(p)); g.draw(p, 5); g.draw(other(p), 2); },
  },
};

export const abilities: Record<string, Ability> = {
  // Trade
  'You must discard a card from your hand in order to use this Ability. Once during your turn, you may draw 2 cards.': {
    can: (g, p) => g.me(p).hand.length > 0 && deckLeft(g, p),
    *use(g, p) { yield* g.discardFromHand(p, 1); g.draw(p, 2); },
  },
  // Adrena-Brain
  "Once during your turn, if this Pokémon has any {D} Energy attached, you may move up to 3 damage counters from 1 of your Pokémon to 1 of your opponent's Pokémon.": {
    can: (g, p, m) => m.energy.some((e) => g.energyType(e) === 'Darkness') && g.mons(p).some((x) => x.damage > 0),
    *use(g, p) {
      const from = yield* g.pickMon(p, 'heal', 'Move damage from', g.mons(p).filter((x) => x.damage > 0));
      const most = Math.min(3, from!.damage / 10);
      const [n] = yield* g.pick(p, 'amount', 'How many damage counters?', Array.from({ length: most }, (_, i) => most - i), String);
      const to = yield* g.pickMon(p, 'target', 'Move damage to', g.mons(other(p)));
      from!.damage -= n! * 10; to!.damage += n! * 10;
    },
  },
  // Subjugating Chains
  "Once during your turn, you may switch 1 of your Benched {D} Pokémon, except any Pecharunt ex, with your Active Pokémon. If you do, the new Active Pokémon is now Poisoned. You can't use more than 1 Subjugating Chains Ability each turn.": {
    shared: true,
    can: (g, p) => g.me(p).bench.some((m) => g.isType(m, 'Darkness') && g.top(m).name !== 'Pecharunt ex'),
    *use(g, p) {
      const m = yield* g.pickMon(p, 'switch', 'Choose your new Active Pokémon', g.me(p).bench.filter((x) => g.isType(x, 'Darkness') && g.top(x).name !== 'Pecharunt ex'));
      g.switchIn(p, m!); m!.poisoned = true;
    },
  },
  // Flip the Script
  "Once during your turn, if any of your Pokémon were Knocked Out during your opponent's last turn, you may draw 3 cards. You can't use more than 1 Flip the Script Ability each turn.": {
    shared: true, can: (g, p) => wasKnockedOut(g, p) && deckLeft(g, p),
    *use(g, p) { g.draw(p, 3); },
  },
  // Last-Ditch Catch
  'Once during your turn, when you play this Pokémon from your hand onto your Bench, you may use this Ability. Search your deck for a Supporter card, reveal it, and put it into your hand. Then, shuffle your deck. You can\'t use more than 1 Ability that has "Last-Ditch" in its name each turn.': {
    onBench: true, can: (g, p) => g.me(p).shared['Last-Ditch'] !== g.s.turn && deckLeft(g, p),
    *use(g, p) { g.me(p).shared['Last-Ditch'] = g.s.turn; yield* g.searchToHand(p, 'a Supporter card', isKind(g, 'Supporter')); g.shuffle(p); },
  },
  // Recon Directive
  'Once during your turn, you may look at the top 2 cards of your deck and put 1 of them into your hand. Put the other card on the bottom of your deck.': {
    can: deckLeft,
    *use(g, p) {
      const q = g.me(p), seen = q.deck.slice(0, 2);
      const [keep] = yield* g.pick(p, 'keep', 'Put one into your hand', seen, g.cardName);
      seen.forEach((c) => { g.take(q.deck, c); if (c === keep) q.hand.push(c); else q.deck.push(c); });
    },
  },
  // Run Away Draw
  'Once during your turn, you may draw 3 cards. If you drew any cards in this way, shuffle this Pokémon and all attached cards into your deck.': {
    can: deckLeft,
    *use(g, p, m) { if (g.draw(p, 3)) { g.me(p).deck.push(...g.removeMon(p, m)); g.shuffle(p); } },
  },
};

export const attacks: Record<string, (g: Game, a: AttackCtx) => Fx> = {
  // Night Joker. Copying another Night Joker would only lead back to this same choice, so it isn't offered.
  "Choose 1 of your Benched N's Pokémon's attacks and use it as this attack.": function* (g, { p, mon }) {
    const self = g.top(mon).attacks!.find((a) => a.effect?.startsWith('Choose 1 of your Benched'))!.name;
    const list = g.me(p).bench.filter((m) => g.isNs(m)).flatMap((m) => g.top(m).attacks ?? []).filter((a) => a.name !== self);
    const [a] = yield* g.pick(p, 'copy', 'Choose an attack to copy', [...new Map(list.map((x) => [x.name, x])).values()], (x) => x.name);
    if (a) yield* g.resolveAttack(p, mon, a);
  },
  // Mind Bend
  "Your opponent's Active Pokémon is now Confused.": function* (g, { p, mon, base, target }) {
    g.hit(p, mon, target, base); if (!g.isProtected(target)) target.confused = true;
  },
  // Irritated Outburst
  'This attack does 60 damage for each Prize card your opponent has taken.': function* (g, { p, mon, target }) {
    g.hit(p, mon, target, 60 * (6 - g.me(other(p)).prizes.length));
  },
  // Shred, Destructive Drill
  "This attack's damage isn't affected by any effects on your opponent's Active Pokémon.": function* (g, { p, mon, base, target }) { g.hit(p, mon, target, base, true); },
  // Rampaging Thunder
  "During your next turn, this Pokémon can't use attacks.": function* (g, { p, mon, base, target }) { g.hit(p, mon, target, base); mon.cantAttackOn = g.s.turn + 2; },
  // Cruel Arrow
  "This attack does 100 damage to 1 of your opponent's Pokémon. (Don't apply Weakness and Resistance for Benched Pokémon.)": function* (g, { p, mon }) {
    const m = yield* g.pickMon(p, 'target', 'Choose a Pokémon to damage', g.mons(other(p))); g.hit(p, mon, m!, 100);
  },
  // Tuck Tail
  'Put this Pokémon and all attached cards into your hand.': function* (g, { p, mon, base, target }) {
    g.hit(p, mon, target, base); g.me(p).hand.push(...g.removeMon(p, mon));
  },
  // Itchy Pollen
  "During your opponent's next turn, they can't play any Item cards from their hand.": function* (g, { p, mon, base, target }) {
    g.hit(p, mon, target, base); g.me(other(p)).itemLockOn = g.s.turn + 1;
  },
  // Phantom Dive
  "Put 6 damage counters on your opponent's Benched Pokémon in any way you like.": function* (g, { p, mon, base, target }) {
    g.hit(p, mon, target, base);
    for (let i = 6; i > 0; i--) {
      const m = yield* g.pickMon(p, 'counter', `Place a damage counter (${i} left)`, g.me(other(p)).bench);
      if (!m) return;
      if (!g.isProtected(m)) m.damage += 10;
    }
  },
  // Dig
  "Flip a coin. If heads, during your opponent's next turn, prevent all damage from and effects of attacks done to this Pokémon.": function* (g, { p, mon, base, target }) {
    g.hit(p, mon, target, base); if (g.flip('Dig')) mon.protectedOn = g.s.turn + 1;
  },
  // Tenacious Tail
  "This attack does 60 damage for each of your opponent's Pokémon ex in play.": function* (g, { p, mon, target }) {
    g.hit(p, mon, target, 60 * g.mons(other(p)).filter((m) => g.isEx(g.top(m))).length);
  },
};
