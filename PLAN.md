# tcg_coach: project plan

Free, public Mac and Windows desktop app for Pokémon TCG collectors and players.
Decisions made 2026-12-23. Figures marked (measured) came from the live TCGdex API that day.

## Stack

| Part | Choice |
|---|---|
| App | TypeScript, Electron, React |
| Card data | TCGdex JavaScript SDK (`@tcgdex/sdk`) |
| Local storage | SQLite |
| Rules engine | Standalone TypeScript package with no UI code, shared by app and server |
| Online server | TypeScript |
| Scanner training and experiments | Python, exported to ONNX; users never install Python |
| Match table visuals | React first; PixiJS if animation needs it |

Rust via WebAssembly is a fallback only if the computer opponent is too slow in TypeScript.

## Scope of the first public release

Everything below ships in one release. This was chosen over a staged release, which was recommended.

### Browse
- Cards and sets in any language TCGdex has, cached for offline use.

### Collection and value
- Stored only on the user's computer, with export, import and automatic backup before updates.
- Every entry records card version, language, a stable ID and a modified date.
- User picks one market: TCGplayer (USD) or Cardmarket (EUR). Never blend the two.
- Japanese cards fall back to Cardmarket, labelled, with a separate EUR subtotal.
- Manual value override for graded or damaged cards.
- Daily price snapshot of owned cards when the app is opened, for a value chart.

### Decks
- Check deck rules, Standard/Expanded legality and cards missing from the collection.
- Warnings only, never blocking. Official tournament rules decide.
- TCG Pocket has its own rule set.

### Scanning
- Bulk images from feeder, flatbed, binder pages and loose cards on a table.
- English and Japanese.
- Order of methods: match the picture, read the printed set code and number, manual entry.
- Let the user name the set or language for a batch, to settle reprints when the number is too small to read.
- Recommend 300 dpi for scanners, and at most 9 cards per phone photo.
- User reviews uncertain matches and confirms the card version.
- Runs in a background process. The matching index is built once and published as a download.

### Playtesting
- Manual table: app handles shuffling, drawing, prizes, damage and coin flips.
- Automated rules and effects for every Standard card up to a frozen cut-off set.
- Cards without automation fall back to manual handling.
- Computer opponent, limited to automated cards.

### Online play
- Guests: private matches by invite code, no account.
- Accounts: required only for public matchmaking, rankings and leaderboards.
- The server is open source and can be self-hosted for private matches.
- Rankings count only on the official server, because self-hosted results can't be trusted.
- Ranked play allows only fully automated cards.
- The server runs each match and never sends a player the opponent's hidden cards.
- Collections stay local. Only the deck being played is sent.

## Engine rules to follow from day one
- Every move is a recorded action.
- Shuffles and coin flips are seeded so a match can be replayed exactly. Online, seeds stay on the server.
- Each player gets a separate view containing only what they may see.

## Build order (private milestones)
1. Experiments: scan test images from all four sources; automate two complete decks.
2. Browse, caching and offline use.
3. Collection and prices.
4. Decks and TCG Pocket.
5. Manual playtest table. From here on, any milestone could be released early.
6. Scanning in the app.
7. Standard automation.
8. Computer opponent.
9. Online: invite codes, then self-hosting, then accounts and matchmaking, then rankings.
10. Signing, updates and public release.

## Evidence
- English: 23,919 cards, 93% with images (measured).
- Japanese: 13,361 cards, 30% with images. About 90% for 2022-2024, 14% for 2025, none for other years (measured).
- 80 of 204 listed Japanese sets contain no cards (measured).
- Japanese prices: 54 of 60 sampled cards had Cardmarket prices, none had TCGplayer (measured).
- Standard: 3,684 printings, about 2,230 different cards, about 1,480 different effect texts (measured).
- TCGdex gives effects as text, so each effect has to be turned into code.

## Risks
- **Scope:** one release means no outside feedback until the end.
- **Standard automation:** large, and new sets keep adding to it.
- **Scanning:** mixed bulk images plus patchy Japanese data. Label weak sources experimental.
- **Rights:** trademarks, card images and pricing terms. Online play is closest to Pokémon TCG Live. Get legal advice before building it.
- **Running costs:** hosting, plus Apple and Windows signing, with no income from a free app.
- **Accounts:** personal data, security, moderation, account deletion and possibly child users.

## Still to decide
- Scanning accuracy target. Starting point: right card in the top three for 95% of flatbed cards. Met on imitation scans. No real scanner output tested yet, only photos.
- Cut-off set for Standard automation.
- Who pays for hosting, and the spending limit.
- Minimum age and privacy policy for accounts.
- The open-source license. (Name decided 2026-12-24: tcg_coach.)

## Experiment 1: automate two decks (done 2026-12-23)
Decks: Dragapult ex (Limitless list 30015) and N's Zoroark ex (list 32027). Code is in `packages/engine`.

- Both decks are fully automated and can play each other to the end.
- 40 of 1,492 Standard effect texts are scripted. 406 of 2,228 different cards are playable, but 354 of those have no effect text.
- **Wording is reused far less than hoped.** Ignoring numbers, types and names leaves 1,201 distinct shapes, and 1,069 appear only once. The 200 most common cover 33% of texts.
- Conclusion: building blocks (search, draw, attach, switch) are reusable, but most cards still need their own script and test. Automate by popular deck, not by set.
- Missing: Asleep, Burned, Paralyzed, Special Energy, sudden death. Rulings still need checking against official sources.

## Experiment 2: scanner (done 2026-12-24)
Code is in `experiments/scanner`. **All scenes were imitations made from clean card art, so treat these as a best case.** Pool: 7,397 cards (Standard English, plus Japanese cards with images). Final scenes were not used for tuning.

| Source | Cards | Found | Exact printing first | Exact printing in top 3 |
|---|---|---|---|---|
| Feeder | 90 | 100% | 99% | 99% |
| Flatbed | 162 | 100% | 99% | 99% |
| Binder | 162 | 100% | 99% | 100% |
| Loose on a table | 162 | 100% | 92% | 100% |
| Very poor binder photo | 108 | 99% | 93% | 99% |
| Overlapping pile | 120 | 63% | 63% | 63% |

- Method: collect card-shaped outlines, keep those that look like a known card, shortlist by a tiny thumbnail, then compare details (SIFT). No AI model needed; adding DINOv2 did not help.
- All 25 wrong first guesses were the same card in another printing or language. The printed set code and number must settle these.
- Unknown cards: the planned cut-off of 20 matching details wrongly accepted 8% of 108. A cut-off of 30 accepts 1%, and sends 7% of known cards to review.
- Not tested here: real photos and foil (see experiment 3), Japanese cards without images.

## Experiment 3: scanner on real photos (done 2026-12-24)
39 photos from the web, in `experiments/scanner/photos` with sources in `SOURCES.md`. Most have no open licence: private testing only, never publish or ship them. Labels were made by eye before scanning (`labels.py`). Pool: all 26,126 English and Japanese cards with images.

| 218 cards labelled to the exact printing | Experiment 2 method | New method |
|---|---|---|
| Exact printing | 151 (69%) | 195 (89%) |
| Right card, any printing | not split out | 210 (96%) |
| Cluttered, overlapping (24 of the 218) | 1 | 16 |
| Photos not used for tuning (166 of the 218) | 116 (70%) | 146 (88%) |

- **Imitation scenes were too kind.** Foil glare made the old finder throw away correct outlines, and overlapping cards had no outline to find.
- New finder (`words.py`): each detail in the photo votes for a card and its position, then the card is fitted onto the photo. Handles overlap and foil with no trained model. Index is 119 MB.
- No labelled card was mistaken for a different card. All 15 wrong printings had the right one in the top 3; 8 cards were not found.
- Older cards, scored by name only: 39 of 50. These photos also gave one false card and counted one card twice, which hid its neighbour.
- Default `real.py` now merges two outlines of the same physical card before identification: one outline and one JSON row per physical card. The merge uses the photo, not the card ID. A second fit that words.py can keep, including a shift of about a third or 40% of the card, becomes one result. Two copies of one printing stay two results, and two different cards that overlap stay two results. A leftover that `find_cards` can still emit, overlapping a known outline by less than 0.3, stays a separate result. A photo-free check (`check_merge.py`) covers those cases. The extra false card is still out of scope.
- Private photos were not rerun: this clone has no `photos/`, `out/`, or scanner index, so the 218-card check, the older-card check, and the hidden-neighbour outline inspection were not run. The 89% / 96% figures are unchanged.
- Reading the printed number (`number.py`, PP-OCR on ONNX, 30 MB): 20 of 20 confirmed readings were right. Confirmed on 15 of 17 cards at least 400 px wide, 5 of 62 at 150-400 px, 0 of 139 below 150 px.
- Reading the card's language fixed most of the English/Japanese mix-ups on small cards.
- Too slow so far: 9-27 s per photo to find cards, plus about 1.5 s per card. The prototype is unoptimised Python.
- Checking more guesses per photo raised cluttered cards from 16 to 19 of 24, at about twice the time. Not in the table.
- Not tested: real feeder or flatbed scans, worn cards, enough cards missing from the pool. A small check of 9 hidden cards against the full pool wrongly accepted 4 at the cut-off of 30, so the experiment 2 cut-offs need setting again, Japanese cards without images.

## Known gaps in TCGdex data
- The Tera rule (no attack damage on the Bench) is missing. Fixes go in `packages/engine/data/corrections.json`. Check the printed card before automating it.

## Before starting
- Run `nvm use` in this folder. It selects Node 24, which is already installed.
