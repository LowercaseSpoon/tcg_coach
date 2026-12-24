# tcg_coach

A planned free Mac and Windows desktop app for Pokémon TCG collectors and players: browse cards, track a collection and its value, build decks, scan cards, playtest and play online.

**Status: early prototype. There is no app to install yet.** Two parts can be tested today:

| Part | What works | Where |
|---|---|---|
| Rules engine | Two complete Standard decks, playable in the terminal against a simple bot | `packages/engine` |
| Card scanner | Finds and names English and Japanese cards in photos | `experiments/scanner` |

The longer design notes are in [PLAN.md](PLAN.md).

## Setup and testing

The two parts are independent. The engine takes a minute to set up. The scanner needs about 1 GB of downloads and indexes.

Tested on macOS (Apple silicon) only. The Windows commands are untested.

### Get the code
```sh
git clone https://github.com/LowercaseSpoon/tcg_coach.git
cd tcg_coach
```

### Rules engine
**Needs:** [Node](https://nodejs.org) 24 or newer. If you use nvm, run `nvm install` in the project folder.

```sh
cd packages/engine
npm ci
```

| Command | What it does | What you should see |
|---|---|---|
| `npm test` | Runs the rules tests | 35 pass, 0 fail |
| `npm run typecheck` | Checks the TypeScript | No errors |
| `npm run simulate -- 200` | Bot plays itself 200 times | Win counts, then `effects exercised` |
| `npm run play -- dragapult` | You play Dragapult ex against the bot | A numbered list of choices |
| `npm run play -- zoroark` | You play N's Zoroark ex against the bot | A numbered list of choices |

**Playing:** type the number of your choice and press Enter. For several picks, separate the numbers with spaces. Ctrl+C quits.

To replay the same shuffles, add a seed: `npm run play -- dragapult myseed`. The bot's own choices still vary.

**Worth checking:** whether the rulings are right. Rules and tests were written from the card text, not checked by a judge. The bot plays by simple rules of thumb and is not meant to be good.

### Card scanner
**Needs:** Python 3.13, [uv](https://docs.astral.sh/uv/getting-started/installation/) and about 2 GB of free disk space.

#### Install
```sh
cd experiments/scanner
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```
On Windows, use `.venv\Scripts\python` wherever this page says `.venv/bin/python`.

#### Download the card data (once)
```sh
.venv/bin/python fetch_refs.py
.venv/bin/python fetch_sets.py
```
`fetch_refs.py` gets about 26,000 small card images from TCGdex. On a fresh clone this took 38 minutes. If it stops, run it again and it carries on. A few "404 Not Found" lines are normal. After both downloads, the cache is about 900 MB.

#### Scan your own photo
1. Put a `.jpg` in `experiments/scanner/photos`. Create the folder if it isn't there.
2. Run the scanner with the file name, without `.jpg`:
   ```sh
   .venv/bin/python real.py my_photo
   ```
3. Open `out/real_my_photo.jpg` to see the result. Details are in `out/real.json`.

The first run also builds the matching indexes. On a fresh clone that took about 4 minutes, then the scan itself took about 25 seconds. After that, expect roughly 10 to 30 seconds per photo, plus 1 to 2 seconds per card.

**Reading the picture**
- Each card gets an outline, a TCGdex card ID such as `sv03-215`, and a score. A higher score means a better match.
- Green: the printed card number was read and agrees.
- Orange: matched by picture only. The card is usually right, but it may be another printing of it.

**For best results:** use 300 dpi scans, or at most 9 cards per phone photo. The printed number usually can't be read if a card is less than about 400 pixels wide.

#### Run the built-in evaluation
This makes imitation scans and measures accuracy. It downloads some larger card images as it goes.
```sh
.venv/bin/python evaluate.py 0.1
```
`0.1` is a quick run of a few minutes. Leave it out for the full run.

The 39 real test photos are not in this repository because most have no open license. That means the 89% result in the project plan can't be reproduced from a clone. `labels.py` and `score.py` hold the answers and scoring for those photos.

### Problems
| Problem | Fix |
|---|---|
| `Unknown file extension ".ts"` | Node is too old. Check `node --version`. |
| `Connection refused` or `502` during downloads | TCGdex is briefly unavailable. Wait and run the command again. |
| `Card data is missing` or `Set data is missing` | Run both download commands first. |
| Scanner misses a card | Try a sharper, closer photo with less glare. |

Please report wrong rulings and wrong scans as [issues](https://github.com/LowercaseSpoon/tcg_coach/issues).

## Roadmap

Last updated 2026-12-24. The plan is one full first public release, built in the steps below. From step 5 on, any step could be released early.

### Built so far
- **Rules engine prototype:** two complete Standard decks, replayable games, hidden information kept per player, a simple bot and 35 tests.
- **Scanner prototype:** on 218 cards in real photos, 89% exact printing and 96% right card. Handles foil and many overlapping cards, and reads the printed number on large enough cards.

### Missing

#### 1. Finish the experiments
- [ ] Scanner: stop counting one card twice
- [ ] Scanner: speed. It takes 9 to 27 seconds per photo, plus about 1.5 seconds per card
- [ ] Scanner: set the "unknown card" cut-off again for the full card pool
- [ ] Scanner: test real feeder and flatbed scans, and worn cards
- [ ] Scanner: Japanese cards that have no image in TCGdex
- [ ] Engine: Asleep, Burned and Paralyzed
- [ ] Engine: Special Energy
- [ ] Engine: sudden death (currently a draw)
- [ ] Engine: check rulings against official sources

#### 2. Desktop app and browsing
- [ ] Electron and React app for Mac and Windows (not started)
- [ ] Browse cards and sets in any language TCGdex has
- [ ] Offline use

#### 3. Collection and prices
- [ ] Collection stored on the user's computer, with export, import and backup
- [ ] Prices from TCGplayer (USD) or Cardmarket (EUR), with Cardmarket for Japanese cards
- [ ] Manual values for graded or damaged cards
- [ ] Daily price snapshots and a value chart

#### 4. Decks
- [ ] Deck builder with rule and format warnings that never block
- [ ] Show cards missing from the collection
- [ ] TCG Pocket decks with their own rules

#### 5. Manual playtest table
- [ ] Shuffling, drawing, prizes, damage and coin flips handled by the app

#### 6. Scanning in the app
- [ ] Bulk scanning from feeder, flatbed, binder pages and loose cards
- [ ] Review screen for uncertain matches, and manual entry
- [ ] Choose the set or language for a whole batch
- [ ] Runs in the background, with a ready-made matching index to download

#### 7. Standard automation
- [ ] Every Standard card up to a chosen cut-off set. So far 40 of 1,492 effect texts are scripted
- [ ] Manual handling for cards that aren't automated

#### 8. Computer opponent
- [ ] An opponent that plays well. The current bot is only for testing

#### 9. Online play
- [ ] Private matches by invite code, without an account
- [ ] A server people can host themselves
- [ ] Accounts and public matchmaking
- [ ] Rankings and leaderboards on the official server

#### 10. Public release
- [ ] Signed Mac and Windows installers, and updates

### Still to decide
- Open-source license
- Scanning accuracy target
- Cut-off set for Standard automation
- Who pays for hosting, and the spending limit
- Minimum age and privacy policy for accounts
- Legal advice on trademarks, card images and online play

## Credits and rights
Card data comes from [TCGdex](https://tcgdex.dev). The two test decks come from [Limitless TCG](https://limitlesstcg.com).

This is an unofficial fan project, not affiliated with or endorsed by Nintendo, Creatures, GAME FREAK or The Pokémon Company. Pokémon names, card text and artwork belong to their owners. This repository contains no card images.

No license has been chosen yet, so all rights are reserved for now.
