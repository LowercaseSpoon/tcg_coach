# Setup and testing

The two parts are independent. The engine takes a minute to set up. The scanner needs about 1 GB of downloads and indexes.

Tested on macOS (Apple silicon) only. The Windows commands are untested.

## Get the code
```sh
git clone https://github.com/LowercaseSpoon/tcg_coach.git
cd tcg_coach
```

## 1. Rules engine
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

## 2. Card scanner
**Needs:** Python 3.13, [uv](https://docs.astral.sh/uv/getting-started/installation/) and about 2 GB of free disk space.

### Install
```sh
cd experiments/scanner
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```
On Windows, use `.venv\Scripts\python` wherever this page says `.venv/bin/python`.

### Download the card data (once)
```sh
.venv/bin/python fetch_refs.py
.venv/bin/python fetch_sets.py
```
`fetch_refs.py` gets about 26,000 small card images from TCGdex. On a fresh clone this took 38 minutes. If it stops, run it again and it carries on. A few "404 Not Found" lines are normal. After both downloads, the cache is about 900 MB.

### Scan your own photo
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

### Run the built-in evaluation
This makes imitation scans and measures accuracy. It downloads some larger card images as it goes.
```sh
.venv/bin/python evaluate.py 0.1
```
`0.1` is a quick run of a few minutes. Leave it out for the full run.

The 39 real test photos are not in this repository because most have no open license. That means the 89% result in the project plan can't be reproduced from a clone. `labels.py` and `score.py` hold the answers and scoring for those photos.

## Problems
| Problem | Fix |
|---|---|
| `Unknown file extension ".ts"` | Node is too old. Check `node --version`. |
| `Connection refused` or `502` during downloads | TCGdex is briefly unavailable. Wait and run the command again. |
| `Card data is missing` or `Set data is missing` | Run both download commands first. |
| Scanner misses a card | Try a sharper, closer photo with less glare. |

Please report wrong rulings and wrong scans as [issues](https://github.com/LowercaseSpoon/tcg_coach/issues).
