# tcg_coach

A planned free Mac and Windows desktop app for Pokémon TCG collectors and players: browse cards, track a collection and its value, build decks, scan cards, playtest and play online.

**Status: early prototype. There is no app to install yet.** Two parts can be tested today:

| Part | What works | Where |
|---|---|---|
| Rules engine | Two complete Standard decks, playable in the terminal against a simple bot | `packages/engine` |
| Card scanner | Finds and names English and Japanese cards in photos | `experiments/scanner` |

## Quick start
Needs Node 24 or newer.

```sh
git clone https://github.com/LowercaseSpoon/tcg_coach.git
cd tcg_coach/packages/engine
npm ci
npm test
npm run play -- dragapult
```

## More
- [Setup and testing](docs/wiki/Setup-and-Testing.md), including the scanner
- [Roadmap](docs/wiki/Roadmap.md): what is built and what is missing
- [Project plan](PLAN.md): decisions, experiment results and risks

## Credits and rights
Card data comes from [TCGdex](https://tcgdex.dev). The two test decks come from [Limitless TCG](https://limitlesstcg.com).

This is an unofficial fan project, not affiliated with or endorsed by Nintendo, Creatures, GAME FREAK or The Pokémon Company. Pokémon names, card text and artwork belong to their owners. This repository contains no card images.

No license has been chosen yet, so all rights are reserved for now.
