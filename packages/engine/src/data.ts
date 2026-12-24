import { readFileSync } from 'node:fs';
import type { CardDb, DeckList } from './game.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const cards: CardDb = load('cards.json');
for (const [id, fix] of Object.entries(load('corrections.json'))) if (cards[id]) Object.assign(cards[id], fix);
export const decks: Record<string, { source: string; cards: DeckList }> = load('decks.json');
