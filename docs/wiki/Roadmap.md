# Roadmap

Last updated 2026-12-24. The plan is one full first public release, built in the steps below. From step 5 on, any step could be released early.

## Built so far
- **Rules engine prototype:** two complete Standard decks, replayable games, hidden information kept per player, a simple bot and 35 tests.
- **Scanner prototype:** on 218 cards in real photos, 89% exact printing and 96% right card. Handles foil and many overlapping cards, and reads the printed number on large enough cards.

## Missing

### 1. Finish the experiments
- [ ] Scanner: stop counting one card twice
- [ ] Scanner: speed. It takes 9 to 27 seconds per photo, plus about 1.5 seconds per card
- [ ] Scanner: set the "unknown card" cut-off again for the full card pool
- [ ] Scanner: test real feeder and flatbed scans, and worn cards
- [ ] Scanner: Japanese cards that have no image in TCGdex
- [ ] Engine: Asleep, Burned and Paralyzed
- [ ] Engine: Special Energy
- [ ] Engine: sudden death (currently a draw)
- [ ] Engine: check rulings against official sources

### 2. Desktop app and browsing
- [ ] Electron and React app for Mac and Windows (not started)
- [ ] Browse cards and sets in any language TCGdex has
- [ ] Offline use

### 3. Collection and prices
- [ ] Collection stored on the user's computer, with export, import and backup
- [ ] Prices from TCGplayer (USD) or Cardmarket (EUR), with Cardmarket for Japanese cards
- [ ] Manual values for graded or damaged cards
- [ ] Daily price snapshots and a value chart

### 4. Decks
- [ ] Deck builder with rule and format warnings that never block
- [ ] Show cards missing from the collection
- [ ] TCG Pocket decks with their own rules

### 5. Manual playtest table
- [ ] Shuffling, drawing, prizes, damage and coin flips handled by the app

### 6. Scanning in the app
- [ ] Bulk scanning from feeder, flatbed, binder pages and loose cards
- [ ] Review screen for uncertain matches, and manual entry
- [ ] Choose the set or language for a whole batch
- [ ] Runs in the background, with a ready-made matching index to download

### 7. Standard automation
- [ ] Every Standard card up to a chosen cut-off set. So far 40 of 1,492 effect texts are scripted
- [ ] Manual handling for cards that aren't automated

### 8. Computer opponent
- [ ] An opponent that plays well. The current bot is only for testing

### 9. Online play
- [ ] Private matches by invite code, without an account
- [ ] A server people can host themselves
- [ ] Accounts and public matchmaking
- [ ] Rankings and leaderboards on the official server

### 10. Public release
- [ ] Signed Mac and Windows installers, and updates

## Still to decide
- Open-source license
- Scanning accuracy target
- Cut-off set for Standard automation
- Who pays for hosting, and the spending limit
- Minimum age and privacy policy for accounts
- Legal advice on trademarks, card images and online play
