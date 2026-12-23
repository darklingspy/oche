# Oche – darts trainer

A free, no-account darts practice app that runs on your phone. It's plain HTML, CSS and JavaScript, so there is **no build step, no server and nothing to pay for**. Your history stays on your device.

## Drills
| Drill | What it trains | Score |
|---|---|---|
| **JDC Challenge** | Shanghai 10–15, one dart at each double + bull, Shanghai 15–20 | Points + grade (White → Gold) |
| **Bob's 27** | Doubles under pressure, D1 → Bull | Final score (max 1437) |
| **Around the Clock** | Singles, doubles or trebles, 1 → 20 (+ bull) | Darts taken (lower is better) |
| **Power Scoring** | 30 darts at T20 or T19 | 3-dart average, treble % |
| **121 Checkout** | Finishing in 9 darts. Check out and the target goes up one | Checkout % |
| **Checkout Maths** | Learning routes 2–170, no board needed (spaced repetition) | % known |

**Family Match**: 201, 301 or 501 for 1–6 players (Mike, Claire, Sophia, Iris, Kev, Jamie), with 1 leg or best of 3 or 5. Players are picked in throwing order and the leg starter rotates each leg. Visits are entered on a number pad, with bust and double-out rules (double-out can be switched off for younger players) and a checkout route for whoever's throwing. Undo works, and Rematch rotates the order. Family games aren't recorded in stats.

**Cricket** (family, not recorded): two teams picked from the six players, alternating throwers within each team. Targets are 20–15, Bull and, optionally, Doubles (any double) and Trebles (any treble). Three marks opens a target for your team and extra marks score; once the other team also has three, it's closed for everyone. First team to have everything open with at least as many points wins. A double or treble on 15–20 can count either way and the thrower calls it (a treble 20 is three 20s or one Treble); if only one still counts it's applied automatically.

Also included:
- **Coach**: suggests today's session from your weakest area, compared with rough league-player marks (doubles 30%, trebles 20%, 3-dart average 60, 121 checkout 40%). It asks for a JDC re-test each week as your measure.
- **Stats**: a dartboard heatmap of your hit rate on every double and treble, your best and worst doubles, trend lines, PBs, and history.
- **Voice scoring** (hands-free): tap 🎙 and call your darts: "treble twenty", "ton forty", "hit", "miss", "single double treble", "game shot", "undo". It uses the browser's built-in speech recognition (best in Chrome on Android). It can also read scores out loud (Settings).
- Undo on every drill, offline support, installable to your home screen, keeps the screen awake, and backup export/import.

## Announcer voice
The scores are called by a free **Kokoro** voice (Apache-2.0), British male `bm_george` by default. Calls include "One hundred and eighty!", "Claire, you require 32", "Bust!" and "Game shot, and the leg!". The clips are pre-made files in `audio/`, so they play instantly and work offline.

- The clips are made by **GitHub Actions** (free for public repos): `.github/workflows/voice.yml` runs `tools/voice/make_clips.py` whenever that script changes.
- **Try another voice:** repo → *Actions* → *Generate announcer voice* → *Run workflow*, then type e.g. `bm_lewis`, `bf_emma` or `bf_isabella`.
- **Excitement builds with the score:** under 60 is called flat and a little quieter. From 60 up to 179 each score gets slower, slightly higher, louder, with a touch of arena echo from about 120. 180 gets the full treatment. Tweak it in `score_clip()` in `tools/voice/make_clips.py`.
- **Change the wording or the player names:** edit `clip_list()` / `PLAYERS` in `tools/voice/make_clips.py` and push.
- In the app, **Settings → Call the scores** switches between Announcer, Phone voice and Off. Any clip that's missing falls back to the phone's own voice.

## Run it on your computer
Double-click `index.html`. Everything works except offline mode and install-to-home-screen, which need https.

Voice needs a real web address. For local testing with voice:
```
python3 -m http.server 8000      # then open http://localhost:8000
```

## Put it on your phone for free (GitHub Pages)
1. Create a free GitHub account if you don't have one.
2. Make a new repository, e.g. `oche`. Public repos get free Pages hosting.
3. Upload the contents of this folder, so `index.html` sits at the top level. Either:
   - **No tools:** on the repo page, choose *Add file → Upload files*, drag everything in and commit; or
   - **Git:**
     ```
     git init && git add . && git commit -m "Oche v1"
     git branch -M main
     git remote add origin https://github.com/<you>/oche.git
     git push -u origin main
     ```
4. Go to repo **Settings → Pages**. Set *Source: Deploy from a branch*, *Branch: main / (root)*, then Save.
5. After a minute it's live at `https://<you>.github.io/oche/`. Open that on your phone in Chrome, then use *⋮ → Add to Home screen*.

Updates: push changes to GitHub, and the phone picks them up the next time you open the app with signal.

## Your data
Your sessions are saved in the browser's local storage on the device you use, and nothing is uploaded. **Settings → Export backup** saves a JSON file. Do it now and then, because clearing browser data wipes your history. Import merges a backup back in, which also lets you move between devices.

## Tests
```
node --test tests/*.test.js
```
These cover Bob's 27 and JDC scoring (including the 3380 max), bust rules, every checkout route 2–170 (each one adds up and finishes on a double), and the voice phrase parser.

## Project layout
```
index.html            app shell
css/styles.css        styles (mobile-first, dark)
js/logic.js           scoring rules, JDC grades, checkout routes (pure functions, tested)
js/voice.js           speech → darts parser + browser speech recognition
js/app.js             screens, drills, stats, coach, storage
sw.js                 offline cache
manifest.webmanifest  install-to-home-screen
icons/                app icons
tests/                node tests
```

## Ideas for later
- Camera auto-scoring (would need a vision model, e.g. TensorFlow.js; still free, but a big job)
- 501 against a bot, Catch 40, Halve-It, Shanghai
- Sync between phone and laptop via a free Supabase tier
- Chained custom sessions ("Bob's 27, then 30 at T20, then 15 checkouts")
