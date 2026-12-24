export type Side = 0 | 1;

export interface AttackDef { name: string; cost?: string[] | null; damage?: number | string; effect?: string }
export interface CardDef {
  id: string; name: string; category: 'Pokemon' | 'Trainer' | 'Energy';
  hp?: number; types?: string[]; stage?: string; evolveFrom?: string; retreat?: number; suffix?: string;
  weaknesses?: { type: string; value: string }[]; resistances?: { type: string; value: string }[];
  abilities?: { name: string; effect: string }[]; attacks?: AttackDef[];
  trainerType?: string; effect?: string;
  /** Tera rule: attacks can't damage it while it is on the Bench. Comes from corrections.json. */
  tera?: boolean;
}

/** A physical card. `def` is the TCGdex id. */
export interface Card { uid: number; def: string; owner: Side }

/** A Pokémon in play: the evolution stack plus everything attached. */
export interface Mon {
  stack: Card[]; energy: Card[]; tool: Card | null;
  damage: number;
  /** Turn it entered play or last evolved. */
  since: number;
  poisoned: boolean; confused: boolean;
  /** Ability name -> last turn used. */
  used: Record<string, number>;
  /** Turn on which it can't attack. */
  cantAttackOn: number;
  /** Turn on which attacks can't damage or affect it. */
  protectedOn: number;
}

export interface Player {
  deck: Card[]; hand: Card[]; discard: Card[]; prizes: Card[];
  active: Mon | null; bench: Mon[];
  supporterOn: number; energyOn: number; retreatOn: number; stadiumOn: number;
  /** Turn on which this player can't play Items. */
  itemLockOn: number;
  /** Turn on which this player's attacks do +40 to an Active ex. */
  exBoostOn: number;
  /** Last opponent's turn during which one of this player's Pokémon was Knocked Out. */
  koOn: number;
  /** Shared "only 1 per turn" ability name -> last turn used. */
  shared: Record<string, number>;
}

export interface State {
  rng: [number, number, number, number];
  /** 0 during setup, then counts every player's turn. */
  turn: number;
  current: Side;
  phase: 'setup' | 'main' | 'checkup' | 'over';
  players: [Player, Player];
  stadium: Card | null;
  winner: Side | 'draw' | null;
  reason: string;
}

export interface Option { label: string; tag?: string; value?: number }
/** Everything a player ever decides goes through one of these. */
export interface Choice { player: Side; kind: string; prompt: string; options: Option[]; min: number; max: number }

/** Effects are generators: they yield a Choice and receive the picked option indexes. */
export type Fx<T = void> = Generator<Choice, T, number[]>;
