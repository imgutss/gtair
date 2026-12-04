# GTAIR — Persian layer

GTAIR is the Persian version of Grand Theft Auto: San Andreas: Persian subtitles + Persian dub for the
intro missions, an FA/EN toggle, and Persian menus, over the unchanged game.

## What is Persian, and how

| Area | How | Notes |
| --- | --- | --- |
| Subtitles (INTRO1/INTRO2) | `fa.json` → `gxtText()` in `src/assets/gxt.ts` | By GXT key where the key is known; the airport-scene lines are matched by their English text because their GXT keys were not reverse-mapped. |
| Subtitle drawing | `src/ui/ScriptTextLayer.ts` | The native bitmap font has no Persian glyphs, so Persian lines are drawn with the browser canvas + Vazirmatn (RTL). Other lines keep the native renderer. |
| Menus / HUD / controls | `src/fa/persian.ts` → `initPersian()` in `main.ts` | Static DOM labels translated; live HUD text goes through `gxtText()`. |
| Dub (20 lines) | `dub.json` (base64) → `src/fa/persian.ts` | Samples 20000–20019 = `INT1_AA`–`INT1_BB`. The host skips the original English line when a Persian dub starts. |
| Font | Vazirmatn (Google Fonts) in `index.html` | Needs one online font fetch; without it, Persian still renders in the browser's fallback font. |

## Files

- `fa.json` — the dictionary: 194 subtitles by GXT key, 84 by English text,
  24 UI strings by key, 34 static menu labels, 7 controls paragraphs,
  onboarding HTML, and the 20 dub entries (with `durationMs`).
- `dub.json` — 20 Persian dub clips (total 70.7 s) as base64 MP3s. Base64,
  not plain files, because the GitHub connector only pushes text files.
  The loader prefers a plain `public/fa/audio/<file>.mp3` when one exists.
- `../scripts/fa/generate-dub.mjs` — regenerates `audio/*.mp3`, `dub.json`
  and the `durationMs` fields. Requires espeak-ng + ffmpeg (see below).

## Dub engine

espeak-ng 1.51, voice `fa` (Persian, male), speed 150, pitch 50, MP3 VBR q5.
Robotic but intelligible — v1. A neural re-record can replace the files
without code changes: same filenames, then run the generator.

## Regenerate the dub

```sh
node scripts/fa/generate-dub.mjs   # needs: espeak-ng, ffmpeg
```

## Limits (v1)

- Cutscene lines (`INT1A…`/`INT1B…`, the home and cemetery scenes) are
  subtitled only: their audio is one continuous cutscene stream, not
  per-line samples, so there is nothing to swap per line.
- The airport/Tenpenny-scene lines are matched by English text, not by key;
  if upstream ever changes that wording, those lines fall back to English.
- Help lines with `~k~` control tokens (`Press ~k~~PED_SPRINT~ …`) stay
  English unless their GXT key was translated — the token is stripped before
  the text lookup.
- Persian subtitles are one colour per line (first colour token honoured);
  the native renderer can colour individual words.
- Dub is espeak-ng, not a human/neuronal voice.
