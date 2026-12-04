<div align="center">

# GTAIR

### Grand Theft Auto: San Andreas — in the browser, fully Persian

*🇮🇷 [فارسی](README.fa.md)*

[![Play Now](https://img.shields.io/badge/▶_Play_Now-web--gta--fa.vercel.app-1DB954?style=for-the-badge)](https://web-gta-fa.vercel.app)
[![Version](https://img.shields.io/badge/version-2.9.3-27AE60?style=flat-square)](https://github.com/imgutss/gtair/releases)
[![Persian Dub](https://img.shields.io/badge/Persian_Dub-Real_Human_Voices-FF6B35?style=flat-square)](https://web-gta-fa.vercel.app)
[![Persian Text](https://img.shields.io/badge/Persian_Text-872_Entries-8E44AD?style=flat-square)](https://web-gta-fa.vercel.app)
[![Font](https://img.shields.io/badge/Font-Vazirmatn-2C3E50?style=flat-square)](https://web-gta-fa.vercel.app)
[![License](https://img.shields.io/badge/Project-Personal_Non--Commercial-95A5A6?style=flat-square)](https://github.com/imgutss/gtair)

**[▶ Play now — web-gta-fa.vercel.app](https://web-gta-fa.vercel.app)**

*No install, no download, no sign-up. Just open and play — on desktop and mobile.*

</div>

---

## About

**GTAIR** is **Grand Theft Auto: San Andreas** running entirely in the browser — fully Persian, with no install or game download. Three layers of Persian localization sit on top of a browser recreation of the game: a **real human Persian dub**, **complete Persian text**, and the **Vazirmatn** font.

The goal is simple: CJ speaks Persian from the very first second, the subtitles are Persian and readable, and the menus and interface are Persian too — a complete experience for a Persian-speaking player.

---

## Features

### 🎙 Real Persian dub

Human voices, not machine-generated — from the 2006 Persian dub of San Andreas:

| What | Count |
|---|---|
| Mission dialogue lines | 6,845 lines |
| Pedestrian voice lines (SPC) | 5,435 lines |
| Intro cutscenes (INTRO1A / 1B / 2A) | 3 full tracks |

- The dub starts from the very first moment of the game — CJ and the other characters speak Persian.
- Pedestrians on the street speak Persian too; walking through the city, people talk in Persian.
- The intro cutscenes play with real Persian voices, and the subtitles are timed to the Persian audio.

### 📝 Complete Persian text

| What | Count |
|---|---|
| GXT dictionary entries (menus, help, controls, dialogue) | 872 entries |
| By-English-text translations | 126 entries |
| Zone names | 173 entries |
| Intro subtitles | 194 lines |
| Touch-panel / map / pause-menu labels | 114 entries |

- The intro subtitles are specially translated to match the real dub audio.
- Menus, help, controls and zone names are all in Persian.
- **FA / EN** — a language switch at the top of the page; Persian is the default.

### 🔤 Vazirmatn font

- **Vazirmatn Bold (700–900)** and **Regular (400)** — the default font of the whole game.
- Subtitles render with proper size and weight, a thin outline, and right-to-left layout; Persian letters join correctly.
- The font is self-hosted in the project (Google's CDN is not reachable from Iran).

### 🌇 Cinematic graphics

- **ACES filmic tone mapping** and a **physical sky** (sun, haze and clouds driven by the game's time of day).
- Quality levels **Low / Medium / High / Ultra / Extreme** — Ultra and Extreme go beyond High with a brighter filmic exposure and farther draw distance; Extreme also renders at up to 2× resolution.
- The selected quality level sticks; automatic quality only steps down on a phone that never chose a level.

---

## Screenshots

Real gameplay on a phone — free roam and the Persian-dubbed intro cutscenes:

| | |
|---|---|
| ![CJ's house on Grove Street at night](docs/screenshots/grove-street-night.jpg) | ![Intro cutscene close-up](docs/screenshots/cutscene-interior.jpg) |
| *Grove Street at night — free roam, mission marker at CJ's door* | *Intro cutscene, interior close-up* |
| ![Big Smoke with a baseball bat](docs/screenshots/big-smoke.jpg) | ![CJ with the police at sunset](docs/screenshots/tenpenny-sunset.jpg) |
| *Big Smoke: "CJ, my friend! How are you?" — Persian subtitles* | *Tenpenny scene: "Welcome home, Carl." — Persian subtitles* |

---

## What's new — v2.9.3

- **The repo is fully in its own name** — no mention of any other person or project anywhere (package, README, comments, docs, scripts).
- **v2.9.2:** the graphics level you pick now sticks (it used to silently fall back to High), Ultra/Extreme visibly differ from High, and the cutscene picture now follows the Persian audio clock, so voices, subtitles and picture stay in sync.
- **v2.9.1:** intro-cutscene subtitles re-timed to the Persian dub (48 of 52 cues) and anchored to the audio clock — no more lingering or lagging lines.
- **v2.9:** the remaining English UI is Persian (touch panel, map, pause menu, Skip), mission-dialogue subtitles end with the Persian voice, and Ultra + Extreme graphics levels were added.
- Tests: **18,933 passed**.

The full changelog is in [public/fa/README.md](public/fa/README.md).

---

## Quick start

```
https://web-gta-fa.vercel.app
```

1. Open the link above.
2. Press **New Game** or **Explore San Andreas**.
3. Play.

> Note: on the first visit, the starter pack (about 11 MB) downloads; later visits read it from the browser cache.

---

## Controls

| Key | Action | Key | Action |
|---|---|---|---|
| **W A S D** | Move | **F** | Enter / exit vehicle |
| **Shift** | Sprint | **E / Q** | Change weapon |
| **Space** | Jump / handbrake | **R** | Reload / attack |
| **C** | Crouch | **M** | Full map |
| **V** | Camera distance | **Esc** | Pause / menu |

📱 **Mobile:** touch buttons appear on screen; move with the left thumb and rotate the camera with the right.

---

## Tech stack

| Layer | Technology |
|---|---|
| Game engine | WebGL + WebAssembly (physics) |
| Language | TypeScript + Vite |
| Persian subtitle rendering | Canvas + Vazirmatn (RTL) |
| Dub and audio | MP3 (real dub) + Web Audio |
| Deployment | Vercel (auto-deploy from `main`) |
| Tests | Vitest — 18,933 tests |

---

## Project structure

```
gtair/
├── public/
│   ├── fa/                 # Persian dictionary and dub (fa.json, dub.json, spc.json, audio/)
│   ├── fonts/              # Vazirmatn Bold/Regular + Unifraktur
│   └── play/               # Game data (world, audio, streams)
├── docs/
│   └── screenshots/        # Game showcase screenshots
├── src/
│   ├── fa/                 # Persian layer (persian.ts — dictionary, dub, language)
│   ├── ui/                 # Subtitle and HUD rendering
│   ├── engine/             # Game engine and scripting
│   └── assets/             # GXT, models, textures
├── scripts/                # Dictionary and dub build tools
└── tests/                  # Tests (Vitest)
```

---

## Development

```sh
npm install        # install dependencies
npm run dev        # development server
npm run build      # production build
npm test           # run the tests
```

- Every push to `main` deploys automatically to Vercel.
- The Persian dictionary is in `public/fa/fa.json`; the dub is in `public/fa/audio/` and `public/fa/dub.json`.
- Persian-localization details (dictionary, dub, limitations) are in [public/fa/README.md](public/fa/README.md).

---

## Contributing

If a translation is wrong, a line is missing, or you have a suggestion, open an Issue or send a Pull Request. For new translations, please write the original English text next to your suggested Persian translation.

---

## Credits

- **Project:** [GTAIR](https://github.com/imgutss/gtair) — developed by imgutss
- **Persian dub and text:** the 2006 Persian dub of San Andreas
- **Font:** Vazirmatn
- **Hosting:** [Vercel](https://vercel.com)

> A personal, non-commercial project for learning and enjoyment. Grand Theft Auto: San Andreas belongs to Rockstar Games; all game assets belong to them.
