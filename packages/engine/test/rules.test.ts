import assert from 'node:assert/strict';
import { test } from 'node:test';
import { board, can, labels, names, pick, rig, stadium } from './helpers.ts';

const eq: typeof assert.equal = assert.equal;
const dex = { name: 'Dragapult ex', energy: 'RP' };

test('Phantom Dive: 200 to the Active, then 6 counters anywhere on the Bench', () => {
  const g = board({ active: dex }, { active: "N's Zoroark ex", bench: ['Munkidori', 'Budew'] });
  pick(g, 'Phantom Dive');
  for (let i = 0; i < 3; i++) pick(g, 'Budew');
  for (let i = 0; i < 3; i++) pick(g, 'Munkidori');
  eq(g.me(1).active!.damage, 200);
  eq(g.me(1).bench.length, 1, 'Budew (30 HP) is Knocked Out');
  eq(g.me(1).bench[0]!.damage, 30);
  eq(g.me(0).prizes.length, 5);
});

test('Knocking Out a Pokémon ex takes 2 Prizes and the loser promotes', () => {
  const g = board({ active: dex }, { active: { name: "N's Zoroark ex", damage: 80 }, bench: ['Budew'] });
  pick(g, 'Phantom Dive');
  for (let i = 0; i < 2; i++) pick(g, 'Budew');
  // Remaining counters still have to go on the only Benched Pokémon.
  for (let i = 0; i < 4; i++) pick(g, 'Budew');
  eq(g.s.winner, 0); eq(g.s.reason, 'opponent has no Pokémon left'); eq(g.me(0).prizes.length, 3);
});

test('taking the last Prize wins', () => {
  const g = board({ active: dex, prizes: 2 }, { active: { name: "N's Zoroark ex", damage: 250 }, bench: ['Munkidori'] });
  pick(g, 'Jet Headbutt');
  eq(g.s.winner, 0); eq(g.s.reason, 'took every Prize card');
});

test('Weakness doubles after boosts, Resistance subtracts 30', () => {
  // Zoroark (Darkness) into Munkidori (weak to Darkness): copied Scratch 20, Binding Mochi +40 = 60, x2 = 120
  const g = board({ active: { name: "N's Zoroark ex", energy: 'DD', tool: 'Binding Mochi', poisoned: true }, bench: ["N's Zorua"] }, { active: 'Munkidori', bench: ['Budew'] });
  pick(g, 'Night Joker'); pick(g, 'Scratch');
  eq(g.me(0).prizes.length, 5, '120 damage Knocks Out a 110 HP Munkidori');
});

test('Binding Mochi does nothing unless its holder is Poisoned', () => {
  const g = board({ active: { name: "N's Zoroark ex", energy: 'DD', tool: 'Binding Mochi' }, bench: ["N's Zorua"] }, { active: 'Dreepy', bench: ['Budew'] });
  pick(g, 'Night Joker'); pick(g, 'Scratch');
  eq(g.me(1).active!.damage, 20);
});

test("Black Belt's Training boosts only against an Active ex", () => {
  for (const [target, dmg] of [["N's Zoroark ex", 110], ['Dudunsparce', 70]] as const) {
    const g = board({ active: dex, hand: ["Black Belt's Training"] }, { active: target, bench: ['Budew'] });
    pick(g, "Black Belt's Training"); pick(g, 'Jet Headbutt');
    eq(g.me(1).active!.damage, dmg);
  }
});

test("Night Joker ignores the copied attack's cost, and Rampaging Thunder locks the copier", () => {
  const g = board({ active: { name: "N's Zoroark ex", energy: 'DD' }, bench: ["N's Zekrom", "N's Zoroark ex"] }, { active: 'Dragapult ex', bench: ['Budew'] });
  pick(g, 'Night Joker');
  assert.deepEqual(labels(g).sort(), ['Rampaging Thunder', 'Shred'], 'Night Joker is not offered as a copy target');
  pick(g, 'Rampaging Thunder');
  eq(g.me(1).active!.damage, 250);
  pick(g, 'End turn');
  assert(!can(g, 'Attack'), 'locked on its next turn'); pick(g, 'End turn'); pick(g, 'End turn');
  assert(can(g, 'Night Joker'), 'free again the turn after');
});

test('Itchy Pollen is free, blocks Items for one turn, but not Tools or Supporters', () => {
  const g = board({ active: 'Budew' }, { active: "N's Zoroark ex", hand: ['Poké Pad', 'Binding Mochi', 'Judge', 'Poké Pad'] });
  pick(g, 'Itchy Pollen');
  assert(!can(g, 'Poké Pad')); assert(can(g, 'Binding Mochi')); assert(can(g, 'Judge'));
  pick(g, 'End turn'); pick(g, 'End turn');
  assert(can(g, 'Poké Pad'));
});

test('Dig prevents damage and effects, but Shred and Destructive Drill go through', () => {
  const setup = () => { const g = board({ active: { name: 'Dunsparce', energy: 'DD' } }, { active: { name: "N's Zoroark ex", energy: 'DD' }, bench: ["N's Zekrom", "N's Zorua"] }); rig(g, true); pick(g, 'Dig'); return g; };
  let g = setup(); pick(g, 'Night Joker'); pick(g, 'Scratch'); eq(g.me(0).active!.damage, 0);
  g = setup(); pick(g, 'Night Joker'); pick(g, 'Shred'); eq(g.s.winner, 1, '70 damage Knocks Out a lone 60 HP Dunsparce');
});

test('Confusion: tails means 30 damage to yourself and no attack', () => {
  const g = board({ active: { ...dex, confused: true } }, { active: 'Munkidori' });
  rig(g, false); pick(g, 'Jet Headbutt');
  eq(g.me(0).active!.damage, 30); eq(g.me(1).active!.damage, 0);
});

test('Poison ticks between turns, and moving to the Bench cures it', () => {
  const g = board({ active: { name: "N's Zoroark ex", poisoned: true, energy: 'DD' }, bench: ['Budew'] }, { active: 'Munkidori' });
  pick(g, 'End turn'); eq(g.me(0).active!.damage, 10);
  pick(g, 'End turn'); eq(g.me(0).active!.damage, 20);
  pick(g, 'Retreat'); pick(g, 'Darkness', 'Darkness'); pick(g, 'Budew');
  eq(g.me(0).bench[0]!.poisoned, false);
});

test('a Poison Knock Out between turns does not count as "during your opponent\'s last turn"', () => {
  const g = board({ active: 'Munkidori' }, { active: { name: 'Budew', damage: 20, poisoned: true }, bench: ['Fezandipiti ex'] });
  pick(g, 'End turn'); pick(g, 'Fezandipiti');
  eq(g.s.current, 1); eq(g.me(0).prizes.length, 5);
  assert(!can(g, 'Flip the Script'));
});

test('Flip the Script and Unfair Stamp unlock after a real Knock Out', () => {
  const g = board({ active: dex }, { active: { name: 'Budew' }, bench: ['Fezandipiti ex', 'Fezandipiti ex'], hand: ['Unfair Stamp'] });
  pick(g, 'Jet Headbutt'); pick(g, 'Fezandipiti');
  assert(can(g, 'Unfair Stamp')); pick(g, 'Flip the Script');
  assert(!can(g, 'Flip the Script'), 'only one per turn across all copies');
  pick(g, 'Unfair Stamp'); eq(g.me(1).hand.length, 5); eq(g.me(0).hand.length, 2);
});

test('Trade works once per Zoroark, not once per turn', () => {
  const g = board({ active: "N's Zoroark ex", bench: ["N's Zoroark ex"], hand: ['Judge', 'Judge', 'Judge'] }, { active: 'Budew' });
  pick(g, 'Trade'); pick(g, 'Judge'); eq(g.me(0).hand.length, 4);
  pick(g, 'Trade'); pick(g, 'Judge'); eq(g.me(0).hand.length, 5);
  assert(!can(g, 'Trade'));
});

test('Adrena-Brain needs {D} Energy, moves at most 3 counters and can Knock Out', () => {
  assert(!can(board({ active: { name: 'Munkidori', energy: 'P', damage: 50 } }, { active: 'Budew' }), 'Adrena'));
  const g = board({ active: { name: 'Munkidori', energy: 'D', damage: 50 } }, { active: 'Budew', bench: ['Munkidori'] });
  pick(g, 'Adrena-Brain'); pick(g, 'Munkidori'); assert.deepEqual(labels(g), ['3', '2', '1']); pick(g, '3'); pick(g, 'Budew');
  eq(g.me(0).active!.damage, 20); eq(g.me(0).prizes.length, 5);
});

test('Subjugating Chains poisons the new Active and cannot pick Pecharunt ex', () => {
  const g = board({ active: 'Budew', bench: ['Pecharunt ex', "N's Zorua", 'Munkidori'] }, { active: 'Budew' });
  pick(g, 'Subjugating'); eq(labels(g).length, 1); pick(g, 'Zorua'); eq(g.me(0).active!.poisoned, true);
});

test('Risky Ruins hits non-Darkness Basics, including ones from Buddy-Buddy Poffin', () => {
  const g = board({ active: 'Munkidori', hand: ['Buddy-Buddy Poffin'], deck: ['Budew', "N's Zorua", 'Judge'] }, { active: 'Budew' }, { stadium: stadium('Risky Ruins') });
  pick(g, 'Poffin'); pick(g, 'Budew', 'Zorua');
  assert.deepEqual(g.me(0).bench.map((m) => m.damage), [20, 0]);
});

test('Gravity Mountain can Knock Out a damaged Stage 2 as soon as it is played', () => {
  const g = board({ active: 'Budew', hand: ['Gravity Mountain'] }, { active: { name: 'Dragapult ex', damage: 290 }, bench: ['Budew'] });
  pick(g, 'Gravity Mountain'); eq(g.me(0).prizes.length, 4);
});

test("Team Rocket's Watchtower switches off Colorless Abilities, even Last-Ditch Catch", () => {
  const spec = { active: 'Budew', bench: ['Dudunsparce'], hand: ['Meowth ex'] };
  const on = board(spec, { active: 'Budew' }, { stadium: stadium("Team Rocket's Watchtower") });
  assert(!can(on, 'Run Away Draw')); pick(on, 'Bench Meowth'); eq(on.pending!.kind, 'action');
  const off = board(spec, { active: 'Budew' });
  assert(can(off, 'Run Away Draw')); pick(off, 'Bench Meowth'); eq(off.pending!.kind, 'may'); pick(off, 'Yes'); pick(off, 'Judge');
  assert.deepEqual(names(off, off.me(0).hand), ['Judge']);
});

test("N's Castle makes N's Pokémon retreat for free", () => {
  const spec = { active: "N's Zoroark ex", bench: ['Budew'] };
  assert(!can(board(spec, { active: 'Budew' }), 'Retreat'));
  assert(can(board(spec, { active: 'Budew' }, { stadium: stadium("N's Castle") }), 'Retreat'));
});

test("Lillie's Determination draws 8 with 6 Prizes left, otherwise 6", () => {
  for (const [prizes, n] of [[6, 8], [5, 6]] as const) {
    const g = board({ active: 'Budew', hand: ["Lillie's Determination"], prizes }, { active: 'Budew' });
    pick(g, 'Lillie'); eq(g.me(0).hand.length, n); assert(!can(g, 'Play Judge'), 'one Supporter per turn');
  }
});

test('Special Red Card needs 3 or fewer opposing Prizes and puts the hand under the deck', () => {
  assert(!can(board({ active: 'Budew', hand: ['Special Red Card'] }, { active: 'Budew', hand: ['Judge'], prizes: 4 }), 'Special Red'));
  const g = board({ active: 'Budew', hand: ['Special Red Card'] }, { active: 'Budew', hand: ['Crispin', 'Crispin'], prizes: 3 });
  pick(g, 'Special Red'); assert.deepEqual(names(g, g.me(1).hand), ['Judge', 'Judge', 'Judge']);
  assert.deepEqual(names(g, g.me(1).deck.slice(-2)), ['Crispin', 'Crispin']);
});

test('Crispin only attaches an Energy of a different type', () => {
  const g = board({ active: 'Budew', hand: ['Crispin'], deck: ['Basic Fire Energy', 'Basic Fire Energy', 'Basic Psychic Energy'] }, { active: 'Budew' });
  pick(g, 'Crispin'); pick(g, 'Fire'); assert.deepEqual(labels(g), ['Basic Psychic Energy']); pick(g, 'Psychic'); pick(g, 'Budew');
  eq(g.me(0).active!.energy.length, 1);
});

test("Janine's Secret Art poisons only if the Active got Energy", () => {
  const spec = { active: "N's Zorua", bench: ["N's Zorua"], hand: ["Janine's Secret Art"], deck: ['Basic Darkness Energy', 'Basic Darkness Energy'] };
  const g = board(spec, { active: 'Budew' });
  pick(g, 'Janine'); g.choose([1]); pick(g, 'Darkness'); eq(g.me(0).active!.poisoned, false);
  const h = board(spec, { active: 'Budew' });
  pick(h, 'Janine'); h.choose([0, 1]); pick(h, 'Darkness'); pick(h, 'Darkness'); eq(h.me(0).active!.poisoned, true);
});

test('Run Away Draw from the Active Spot shuffles it away and forces a promotion', () => {
  const g = board({ active: { name: 'Dudunsparce', energy: 'D' }, bench: ['Budew'] }, { active: 'Budew' });
  pick(g, 'Run Away'); pick(g, 'Budew'); eq(g.me(0).hand.length, 3); eq(g.me(0).deck.length, 10, '10 - 3 drawn + 2 Pokémon cards + 1 Energy');
});

test('first-turn limits: no attack, no Supporter, no evolving', () => {
  const g = board({ active: { name: 'Dreepy', energy: 'RP', since: 0 }, hand: ['Judge', 'Drakloak', 'Poké Pad'] }, { active: 'Budew' }, { turn: 1 });
  assert(!can(g, 'Attack')); assert(!can(g, 'Play Judge')); assert(!can(g, 'Evolve')); assert(can(g, 'Poké Pad'));
});

test('a Pokémon cannot evolve twice in one turn', () => {
  const g = board({ active: 'Dreepy', hand: ['Drakloak', 'Dragapult ex'] }, { active: 'Budew' });
  pick(g, 'Evolve'); assert(!can(g, 'Evolve')); pick(g, 'End turn'); pick(g, 'Itchy'); assert(can(g, 'Dragapult ex'));
});

test('running out of cards loses at the start of your turn', () => {
  const g = board({ active: 'Budew' }, { active: 'Budew', deck: [] }); pick(g, 'End turn'); eq(g.s.winner, 0);
});

test('Tera: attacks cannot damage a Benched Dragapult ex, but damage counters still can', () => {
  const g = board({ active: { name: 'Fezandipiti ex', energy: 'DDD' } }, { active: 'Budew', bench: [dex, 'Munkidori'] });
  pick(g, 'Cruel Arrow'); pick(g, 'Dragapult'); eq(g.me(1).bench[0]!.damage, 0);
  const h = board({ active: { name: 'Fezandipiti ex', energy: 'DDD' } }, { active: dex, bench: ['Budew'] });
  pick(h, 'Cruel Arrow'); pick(h, 'Dragapult'); eq(h.me(1).active!.damage, 100, 'no protection in the Active Spot');
  const k = board({ active: dex }, { active: 'Munkidori', bench: ['Dragapult ex'] });
  pick(k, 'Phantom Dive'); for (let i = 0; i < 6; i++) pick(k, 'Dragapult');
  pick(k, 'Dragapult'); // promote it
  eq(k.me(1).active!.damage, 60);
});
