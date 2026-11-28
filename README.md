# The Maid's Challenge — Pixel Art Chess

A single-player pixel-art chess game. You sit across the table from **Bishop**, a proud, sharp-tongued tsundere maid with lavender hair. She plays with **Stockfish 19** (WebAssembly, in a Web Worker, Skill Level 20), reacts to everything that happens on the board, and, game by game, falls in love with you.

Everything runs locally in your browser: no backend, no accounts, no analytics, no remote fonts or images.

## Play online

**https://delta030737-pixel.github.io/bishop-chess/** — free, no login, one URL for PC, Mac, Linux, phones and tablets.
The layout adapts automatically: *wide* (desktop, laptop, tablet landscape), *tall* (phones and tablets in portrait) and *compact* (phones held sideways).
You can add it to your home screen (iOS: Share → Add to Home Screen; Android/Chrome: Install app); after the first visit it also works offline.

Each player's progress is saved only in their own browser (`localStorage`). To move it to another device, use **Settings → Save data → Export file / Copy save code**, then **Import…** on the other device. There is no automatic cloud sync.

## Hosting & updates

- **Platform:** GitHub Pages. The `main` branch holds the source; the `gh-pages` branch holds the built site that Pages serves.
- **Engine online:** GitHub Pages doesn't send cross-origin-isolation headers, so the site uses the single-threaded Stockfish 19 lite build. It's still full strength (Skill Level 20) and runs entirely in each visitor's browser.
- **To publish a change:** edit the files, commit to `main`, then run `bash tools/deploy_gh_pages.sh`. The script builds `dist/` (dev tools removed, fresh service-worker version), pushes it to `gh-pages`, and the site updates in about a minute. Returning visitors pick up the new version on their next visit or two (the service worker refreshes in the background).
- **Check a deploy:** GitHub → repo → *Settings → Pages*, or the *Deployments* list on the repo page.

## Run it locally

Browsers don't allow Web Workers or ES modules from `file://`, so serve the folder with any static server.

```bash
python3 serve.py          # opens http://localhost:8000
```

`serve.py` is a plain static file server with no game logic. It sends the `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` headers, which lets the browser use the **multi-threaded** engine (one thread per spare CPU core). Any other static server also works (for example `npx serve` or `python3 -m http.server`); without those headers the game uses the single-threaded build automatically.

Once the files are on your machine, no internet connection is needed.

### Optional: the full-size engine network

The bundled engine uses Stockfish 19's *lite* NNUE network (~1.8 MB). It is still far stronger than any human player. If you want the full network (~94 MB per build):

```bash
python3 tools/fetch_full_engine.py
```

This downloads the official builds into `engine/` and sets `engine/manifest.json` to `{"full": true}`. The game then prefers the full engine.

## How to play

- **Click** a piece to see its legal moves, then click a destination. **Drag and drop** also works.
- Pawn promotion opens a picker (Queen / Rook / Bishop / Knight). Press Esc to cancel.
- **Undo** (or Ctrl/Cmd+Z) takes back your last move and her reply, even while she is thinking.
- **New Game** lets you choose White, Black or Random. **Restart** keeps your colour. Both ask for confirmation mid-game, and so does **Resign**.
- **Settings**: sound effects and music (on/off plus volume), thinking time per move, opening variety, legal-move dots, coordinates, reduced motion, dialogue speed. Settings are saved in `localStorage`.

## The opponent

| | |
|---|---|
| Engine | Stockfish 19 (nmrugg/stockfish.js), WASM, in a Web Worker |
| Strength | `Skill Level 20`, `UCI_LimitStrength false`. Never weakened. |
| Search | `go movetime` with 3 / **6** (default) / 10 / 20 s per move. Every option is full strength; more time just means a deeper search. |
| Hardware | Threads = CPU cores − 1 (when cross-origin isolated); Hash 128–512 MB |
| History | The full move list is sent (`position … moves …`), so the engine sees repetitions. |
| Variety | For her first 6 moves she searches with MultiPV 4 and picks randomly among moves within 0.18 pawns of her best (never a worse move than that). You can turn this off in Settings. |
| Robustness | Searches are queued (never two `go`s at once). Cancel = `stop` + discard. A watchdog restarts a hung worker. Every engine move is checked for legality. If the engine can't start at all, a small built-in alpha-beta AI takes over so the game never stalls, and the UI says so plainly. |

## Bishop's reactions

`js/animation-manager.js` is a priority-based state machine (IDLE, ATTENTIVE, WATCHING, THINKING, MOVING, CONFIDENT, SMUG, SURPRISED → EMBARRASSED, PUZZLED, UNIMPRESSED → SMIRK, ANNOYED, CHECKED, IMPATIENT, SLEEPING, WAKING, VICTORY, GRACIOUS, DEFEAT_SHOCK → DEFEAT_TURN → DEFEAT, DRAW). Timed reactions return to a context-dependent base state, and higher-priority reactions are never interrupted by lower ones. End-of-game states hold until the next game.

What drives them is real game state:

- **chess.js events**: captures (what was taken), checks, promotions, castling, mate and draw types.
- **Move quality**: while she thinks, the engine's evaluation (depth ≥ 14) of the position after your move is compared with her evaluation before it. A big drop for you counts as a *blunder*, *mistake* or *inaccuracy*. A sound sacrifice, or a move better than she expected, counts as *brilliant* or *great*. She never shows numbers or lines; she just reacts.
- **Idle time**: after 45 s she asks if you're still thinking. After 2.5 minutes she dozes off, and wakes up when you touch the board.

Each reaction line is spoken only if its animation actually plays, and dialogue has cooldowns, so she doesn't chatter.

## Relationship with Bishop

Five stages, stored in `localStorage` (`bishop-relationship`) and never reset by new games:

| Stage | Affection | Status | How she behaves |
|---|---:|---|---|
| 1 | 0–99 | Strangers | Cold, formal, dismissive; rarely smiles |
| 2 | 100–299 | Friends | Still tsundere, but playful; remembers your games, starts small talk |
| 3 | 300–549 | Someone Special | Falling in love: blushing, flustered, lets things slip, then denies them |
| 4 | 550–799 | Lovers | Openly affectionate; nicknames; misses you; still plays to win |
| 5 | 800–1000 | Married | Devoted spouse; reminisces about your first game; anniversary lines |

**Affection** (`js/relationship.js`, all values in `REWARD`):

- Win +20 (at odds: knight +16, rook +13, queen +10). Brilliant-move win +5 and comeback win +5 (she was ≥ 3 pawns ahead at some point). Take-backs during a win void the bonuses and cost 5.
- Draw +10, loss +5, and +5 for a long game (40+ of your moves).
- Anti-farming: each match id is rewarded once; losses and draws under 10 moves earn nothing; abandoned and restarted games earn nothing; dev and practice positions earn nothing. Affection never goes down.

**Balancing note.** Bishop is full-strength Stockfish, and very few people can beat it in an even game. A win-driven system would otherwise be locked away, so I added classical **odds games** (New Game → Handicap): she starts without a knight, rook or queen and still plays at full strength. A typical club player can win queen-odds games, so the romance is reachable without grinding. Playing only even games and losing, it takes about 80 long games to reach stage 5.

**Stage events.** Crossing a threshold is recorded when the match ends. After the result screen, a visual-novel scene plays: *A Friendly Rivalry* (evening), *Something Different* (night: she realises her feelings), *The Confession* (moonlit balcony: you become lovers), *Eternal Vows* (garden wedding with a veil, a flower crown, falling petals, a ring and wedding music). Each has a player choice, and each is marked seen only when finished, so it plays exactly once (an interrupted one replays before the next match). The **Memory Book** (click her card) records milestones, stats and all five stages, and lets you replay any scene you've reached.

**Dialogue.** `js/i18n/en.js` has about 245 lines across 41 situations × 5 stages, plus the four event scripts. The selector prefers lines you haven't seen, never repeats a recent one, and stores both in the save. Tokens such as `{term}` ("darling") and `{spouse}` (husband / wife / love, chosen in Settings) are filled in at runtime. To add a language, copy `en.js` and translate the values.

**Expressions.** `STAGE_STYLE` in `js/character.js` changes her faces and poses per stage, and so do her idle habits: cold sighs, then small smiles, shy blushing glances, floating hearts, and her hand on her cheek. Losing to you makes her sulk at stages 1–2, get flustered at stage 3, and look proud of you at stages 4–5. Clicking on her gives a stage-specific reaction (no affection, so it can't be farmed).

**Development-only testing.** Open `http://localhost:8000/?dev` for a panel that can set affection or stage, play any event, simulate results, and dump or reset the save. It loads only with `?dev` *and* on localhost. `python3 tools/build_release.py` writes `dist/` without `js/dev-tools.js`, tests or tools, so shipped builds can't reach it.

## Assets

- `assets/character/source/sprite-sheet.png` is the supplied sheet. `tools/slice_sprites.py` detects each sprite and cuts it into uniform, anchored frames: 12 expression busts (232×196, aligned at the shoulders so swapping expressions doesn't jitter), 13 poses (232×276, aligned at the feet, including a 5-frame walk cycle), chess pieces (44×70) and icons. The sheet's black king had no cross, which made it easy to confuse with the queen at board size, so the script draws a matching cross onto it.
- `tools/make_art.py` generates the original pixel art: the moonlit room, wood-grain board squares, 9-slice frames, buttons and icons. `tools/make_event_art.py` generates the four event scenes and the bridal layers (a translucent veil behind her silhouette and a flower crown along her headdress). These are separate layers or composites, so the supplied sprites are never altered.
- All images are drawn with `image-rendering: pixelated`. The stage uses whole-number scales (2× desktop, 1× portrait). The layout is a fixed logical canvas that snaps to whole-number zoom when close.
- Sound is synthesised live with WebAudio (piece "toks", capture, check chime, jingles, and four original music-box pieces: her A-minor waltz, the same theme in A major from stage 3 on, a tender confession theme, and a wedding processional with bells). There are no audio files, and the game works with sound off.
- Fonts (SIL Open Font License, bundled): Pixelify Sans, Jacquarda Bastarda 9, Silkscreen.

## Project layout

```
index.html
css/      style.css (layout) · pixel-art.css (frames, board, modals) · animations.css
js/       main.js          bootstrap and wiring
          game.js          rules flow, AI turns, move classification, game over
          chess-engine.js  Stockfish worker wrapper (build selection, queue, cancel, watchdog)
          fallback-ai.js   emergency AI, used only if Stockfish fails
          chessboard.js    board rendering, click/drag input, highlights, effects
          character.js     sprite view, stage styles, event→reaction director
          relationship.js  affection, stages, rewards, milestones, versioned save
          events.js        milestone scene player
          i18n/en.js       all of Bishop's dialogue and event scripts
          dev-tools.js     DEV ONLY relationship panel (?dev on localhost; stripped from releases)
          animation-manager.js  state machine
          character-dialogue.js lines and typewriter box
          ui.js            layout scaling, history, trays, modals
          audio.js         WebAudio synth
          settings.js      persistent settings
vendor/   chess.js (BSD-2)
engine/   stockfish-19-lite(-single).js/.wasm (GPLv3), manifest.json
assets/   character · chess-pieces · backgrounds · ui · fonts
tools/    slice_sprites.py · make_art.py · make_event_art.py · fetch_full_engine.py · build_release.py
tests/    rules.py · relationship.py · play.py  (Playwright end-to-end tests; run while serve.py is on port 8765)
serve.py
```

## Tests

`tests/rules.py` drives the real UI in headless Chrome and checks: illegal-move rejection, both castles (one by drag-and-drop), en passant, promotion and promotion-cancel, player checkmate (result screen and defeat animation), stalemate, insufficient material, the fifty-move rule, threefold repetition (rule level, since the engine won't cooperate in repeating), the check highlight, undo, undo and restart *while the engine is thinking* (no stale move appears), blocked input on her turn, resign, no AI move after the game ends, and playing as Black (flipped board, she opens). `tests/relationship.py` (38 checks) covers thresholds, every reward rule, duplicate and restart protection, corrupt and outdated saves, all four events playing exactly once, the queued multi-stage jump, persistence across reloads, stage-dependent dialogue, expressions and poke reactions, the absence of "love" before stage 3 and of pet names or marriage words before stage 4, and the release build stripping the dev tools. `tests/play.py` plays complete games against the live engine through board clicks.

```bash
python3 serve.py 8765 --no-browser &
pip install playwright && python3 tests/rules.py
```

A single-file HTML build isn't provided: the engine's WebAssembly must load as a separate file next to its worker script, and inlining it would make it slower and less reliable.

## Licences

Stockfish (GPLv3, see `engine/COPYING-Stockfish.txt`) · chess.js (BSD-2-Clause, see `vendor/`) · fonts (OFL, see `assets/fonts/`). Character art: supplied by the project owner.
