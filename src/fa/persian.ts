/* GTAIR Persian layer (v1): Persian text + Persian dub for the INTRO missions.
 *
 * How it works, and what it deliberately does NOT do:
 * - All game text flows through gxtText() (src/assets/gxt.ts). That function asks
 *   persianTextFor() first: a GXT key in public/fa/fa.json wins, otherwise the
 *   resolved English text (GXT colour tokens stripped) is looked up. Anything
 *   without a Persian entry falls back to the original English, so the game
 *   never shows a blank string because of this layer.
 * - The native bitmap font (models/fonts.txd) has no Persian glyphs, so Persian
 *   subtitle lines are NOT drawn through it. ScriptTextLayer renders Persian
 *   lines with the browser canvas + Vazirmatn, which shapes Arabic script and
 *   lays it out right-to-left; every other line keeps the native renderer.
 * - The HUD and menus are DOM, so Persian there renders with the browser's
 *   shaping automatically; initPersian() translates the static menu labels and
 *   adds the FA/EN toggle (choice in localStorage, page reloads on change).
 * - Dub: mission dialogue samples are named after their GXT keys
 *   (AE_SCRIPT_SLOT_INT1_AA = sample 20000, INT1_AB = 20001, ...). The host's
 *   playMissionAudio hook in main.ts asks playPersianDubForSample() first: a
 *   dubbed sample plays the Persian MP3 and the original English line is
 *   skipped; the engine's timing still comes from the script, and lengthMs is
 *   the Persian clip's length when one is dubbed.
 * - Dub audio: the real human Persian dub from the PC audio pack (6,845
 *   mission-dialogue samples). The 20 intro lines ship base64 inside
 *   public/fa/dub.json; everything else is a plain MP3 under
 *   public/fa/audio/<file>.mp3 (see scripts/fa/build_fa_full.py).
 *   Nothing is fetched at play time: LOAD_MISSION_AUDIO prefetches the
 *   sample (and the lines after it play in order), so a line never waits
 *   on the network at the moment it should speak — on a slow connection
 *   that wait was seconds per line and the whole cutscene drifted late.
 */
import {gxtKeyHash} from '../assets/gxtKeyHash';
export const PERSIAN_RE = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-ﻼ]/;
/** A GXT colour/position token (~z~, ~n~, ~k~~ACTION~) and friends.
 * The ~k~ form must come first: it contains a single-char token as a prefix. */
const GXT_TOKEN = /~k~~[A-Z0-9_]+~|~[a-zA-Z0-9]~/g;
export function stripGxtTags(text: string): string {
  return text.replace(GXT_TOKEN, ' ').replace(/~n~/gi, ' ').replace(/\s+/g, ' ').trim();
}
export function hasPersian(text: string): boolean {
  return PERSIAN_RE.test(text);
}
export interface FaDubEntry {
  key: string;
  sample: number;
  file: string;
  text: string;
  speaker: string;
  durationMs?: number;
}
export interface FaDictionary {
  version: number;
  subtitles: Record<string, string>;
  subtitlesByText: Record<string, string>;
  ui: Record<string, string>;
  uiByText: Record<string, string>;
  controlsParagraphs: Record<string, string>;
  onboardingHtml: string;
  dub: FaDubEntry[];
  /** GTAIR v2.7: web-gta-persian's full GXT dictionary, flattened to hash -> Persian
   * (its tables never disagree on a hash, so no information is lost by flattening).
   * Keyed by the GXT key hash as a decimal string. */
  gxtFa?: Record<string, string>;
  /** GTAIR v2.7: zone info-label -> Persian name (e.g. SAN_AND -> سن آندریاس). */
  zones?: Record<string, string>;
  /** GTAIR v2.9.1: the intro cutscenes' text cues re-timed to the Persian dub audio (per-line transcription of the
   * Persian cutscene tracks), keyed by cutscene name (lowercase, e.g. intro1a). Only the timing changes — the
   * subtitle text stays the by-key entry. English mode keeps the .cut's own times. */
  cutsceneCues?: Record<string, FaCutsceneCue[]>;
}
/** One re-timed cutscene text cue: the .cut's key with its start/duration in the Persian audio's time. */
export interface FaCutsceneCue { key: string; start: number; duration: number }
interface DubManifest {
  entries: Record<string, { sample: number; file: string; durationMs: number; bytes: number; base64: string }>;
}
let dictionary: FaDictionary | undefined;
let dubManifest: DubManifest | undefined;
/** Test seam / synchronous lookup source; the runtime fills it from fa.json. */
export function setDictionary(dict: FaDictionary | undefined): void {
  dictionary = dict;
}
export function getDictionary(): FaDictionary | undefined {
  return dictionary;
}
const LANG_KEY = 'gtair-lang';
/** On/off for the Persian dub, separate from the language: a player may want
 * Persian text with the original English voices (or the reverse dub check).
 * The menu's dub chip writes this; playPersianDubForSample honours it. */
const DUB_KEY = 'gtair-dub';
export function isPersianEnabled(): boolean {
  try {
    return (localStorage.getItem(LANG_KEY) ?? 'fa') !== 'en';
  } catch {
    return true;
  }
}
export function isPersianDubEnabled(): boolean {
  try {
    return (localStorage.getItem(DUB_KEY) ?? 'on') !== 'off';
  } catch {
    return true;
  }
}
export function setPersianDubEnabled(on: boolean): void {
  try {
    localStorage.setItem(DUB_KEY, on ? 'on' : 'off');
  } catch {
    /* Storage unavailable: the chip still toggles for this session's label. */
  }
  if (!on) stopPersianDub();
}
export function setPersianEnabled(on: boolean): void {
  try {
    localStorage.setItem(LANG_KEY, on ? 'fa' : 'en');
  } catch {
    /* Storage unavailable (private mode): the toggle still reloads to English. */
  }
  location.reload();
}
/** Persian for a GXT key (or, failing that, for its resolved English text).
 * Precedence is deliberate (GTAIR v2.7): the by-key `subtitles` entry wins, because
 * the intro lines there are translated to match the real Persian dub audio, while
 * the merged web-gta-persian dictionary (gxtFa, keyed by GXT hash) translates the
 * same keys differently from the English. Only keys with no by-key entry fall
 * through to the hash dictionary, then to the by-English-text lookup. */
export function persianTextFor(key: string, english: string): string | undefined {
  if (!isPersianEnabled() || !dictionary) return undefined;
  const byKey = dictionary.subtitles[key] ?? dictionary.ui[key];
  if (byKey) return byKey;
  const byHash = dictionary.gxtFa?.[String(gxtKeyHash(key))];
  if (byHash) return byHash;
  const stripped = stripGxtTags(english);
  if (!stripped) return undefined;
  return dictionary.subtitlesByText[stripped] ?? dictionary.uiByText[stripped];
}
/** The Persian re-timing for a cutscene's text cues, or undefined (English mode, or no re-timing for it). */
export function cutsceneCueTiming(name: string): FaCutsceneCue[] | undefined {
  if (!isPersianEnabled() || !dictionary) return undefined;
  const cues = dictionary.cutsceneCues?.[name.toLowerCase()];
  return cues && cues.length ? cues : undefined;
}
/** Persian for a plain UI string (a DOM label, not a GXT key), from fa.json's
 * uiByText. The English back when Persian is off, the dictionary is not
 * loaded, or the string has no entry — so a caller can use it at the point
 * a label is written and never shows a blank. */
export function persianUiText(english: string): string {
  if (!isPersianEnabled() || !dictionary) return english;
  return dictionary.uiByText[stripGxtTags(english)] ?? english;
}
/** Translate the text nodes under `root` through fa.json's uiByText, for
 * panels built after initPersian (the touch settings, the map) that the
 * one-time static walk never sees. A node's normalized text is looked up
 * exactly, so a label that shares its line with a control ("Steering
 * <select>…") still translates — the dictionary match, not the node's
 * shape, is the gate — and anything without an entry is left alone. The
 * node's own leading/trailing space is kept, so a label keeps its gap
 * from the control beside it. */
export function translateElement(root: Element): void {
  if (!dictionary) return;
  const normalise = (s: string): string => s.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walk.nextNode()) nodes.push(walk.currentNode as Text);
  for (const node of nodes) {
    const raw = node.textContent ?? '';
    const text = normalise(raw);
    if (!text) continue;
    const hit = dictionary.uiByText[text];
    if (!hit) continue;
    const leading = raw.match(/^\s*/)?.[0] ?? '';
    const trailing = raw.match(/\s*$/)?.[0] ?? '';
    node.textContent = leading + hit + trailing;
  }
}
/** Persian name for a zone info-label (e.g. SAN_AND), or undefined. */
export function persianZoneText(label: string): string | undefined {
  if (!isPersianEnabled() || !dictionary) return undefined;
  return dictionary.zones?.[label.toUpperCase()];
}
export function dubEntryForSample(sample: number): FaDubEntry | undefined {
  return dictionary?.dub.find((d) => d.sample === sample);
}
export function dubDurationMs(sample: number): number | undefined {
  const fromManifest = dubManifest?.entries
    ? Object.values(dubManifest.entries).find((e) => e.sample === sample)?.durationMs
    : undefined;
  return fromManifest ?? dubEntryForSample(sample)?.durationMs;
}
let dubAudio: HTMLAudioElement | undefined;
/** Prefetched dub players, by sample: filled at LOAD_MISSION_AUDIO time and
 * for the next few lines after each play, so a line never waits on a network
 * fetch at the moment it should speak. Capped so a long session does not
 * pile up Audio elements. */
const dubCache = new Map<number, HTMLAudioElement>();
const DUB_CACHE_MAX = 32;
const PREFETCH_AHEAD = 4;
function dubUrl(key: string): string | undefined {
  const entry = dubManifest?.entries[key];
  if (entry) return `data:audio/mpeg;base64,${entry.base64}`;
  return undefined;
}
function dubFileUrl(entry: FaDubEntry): string {
  const url = dubUrl(entry.key);
  if (url) return url;
  // No embedded audio: the plain .mp3 the pipeline writes.
  try {
    return `${import.meta.env.BASE_URL}fa/audio/${entry.file}`;
  } catch {
    return `fa/audio/${entry.file}`;
  }
}
function storeDub(sample: number, audio: HTMLAudioElement): void {
  dubCache.set(sample, audio);
  if (dubCache.size > DUB_CACHE_MAX) {
    // Evict the oldest entry that is neither this sample nor playing now.
    for (const key of dubCache.keys()) {
      if (key !== sample && dubCache.get(key) !== dubAudio) {
        dubCache.delete(key);
        break;
      }
    }
  }
}
/** Start downloading a dubbed sample's audio now (no-op without Audio, in
 * tests/SSR, or for samples with no dub). The player is kept so play is
 * instant when the script reaches the line. */
export function prefetchPersianDubForSample(sample: number): void {
  if (!isPersianEnabled() || !isPersianDubEnabled() || dubCache.has(sample)) return;
  const entry = dubEntryForSample(sample);
  if (!entry) return;
  try {
    const audio = new Audio(dubFileUrl(entry));
    audio.preload = 'auto';
    audio.load();
    storeDub(sample, audio);
  } catch {
    // No Audio element here: prefetching is a no-op, play falls back the
    // same way it always did.
  }
}
/** GTAIR debug: when the page is opened with ?dubdebug=1, every dub decision
 * is written to a small on-screen overlay (and to window.__gtairDubLog) so a
 * real browser run shows exactly why a line did or did not speak Persian.
 * Off by default; normal play is untouched. */
const DUB_DEBUG = (() => {
  try {
    return new URLSearchParams(location.search).has('dubdebug');
  } catch {
    return false;
  }
})();
const dubLog: string[] = [];
function logDub(msg: string): void {
  dubLog.push(msg);
  if (dubLog.length > 40) dubLog.shift();
  try {
    (window as unknown as { __gtairDubLog?: string[] }).__gtairDubLog = dubLog;
  } catch {
    /* ignore */
  }
  if (!DUB_DEBUG) return;
  try {
    let el = document.getElementById('gtair-dub-debug');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gtair-dub-debug';
      el.style.cssText =
        'position:fixed;left:8px;top:8px;z-index:99999;max-width:70vw;max-height:40vh;overflow:auto;background:rgba(0,0,0,0.75);color:#0f0;font:11px/1.4 monospace;padding:6px 8px;border-radius:6px;direction:ltr;text-align:left;pointer-events:none;white-space:pre-wrap;';
      document.body.appendChild(el);
    }
    el.textContent = dubLog.slice(-12).join('\n');
  } catch {
    /* ignore */
  }
}
/** Play the Persian dub for a mission-audio sample. True when a dub was started.
 * If the player cannot start at all (autoplay block, or the MP3 never
 * arrived), onError runs so the caller can fall back to the English line
 * instead of leaving the line silent; an AbortError means the line was
 * interrupted by the next one, which is normal and never falls back. */
export function playPersianDubForSample(sample: number, onError?: () => void): boolean {
  if (!isPersianEnabled()) {
    logDub(`sample ${sample}: lang EN, dub skipped`);
    return false;
  }
  if (!isPersianDubEnabled()) {
    logDub(`sample ${sample}: dub chip off, English sample plays`);
    return false;
  }
  const entry = dubEntryForSample(sample);
  if (!entry) {
    logDub(`sample ${sample}: NO DUB ENTRY (dict ${dictionary ? `${dictionary.dub.length} entries` : 'NOT LOADED'})`);
    return false;
  }
  logDub(`sample ${sample}: found ${entry.file} (key ${entry.key})`);
  try {
    // Reuse the prefetched player when the load hook (or an earlier line)
    // already fetched this sample; otherwise start it now.
    let audio = dubCache.get(sample);
    if (!audio) {
      audio = new Audio(dubFileUrl(entry));
      storeDub(sample, audio);
    }
    stopPersianDub();
    audio.currentTime = 0;
    audio
      .play()
      .then(() => logDub(`sample ${sample}: play OK`))
      .catch((error: unknown) => {
        const name = (error as { name?: string } | undefined)?.name;
        logDub(`sample ${sample}: play REJECT ${name ?? '?'} -> fallback EN`);
        if (name !== 'AbortError') onError?.();
      });
    dubAudio = audio;
    // While this line speaks (1-4 s), fetch the lines after it: mission
    // dialogue usually runs sample by sample, so even on a slow connection
    // the next lines are ready by the time the cutscene reaches them.
    for (let next = sample + 1; next <= sample + PREFETCH_AHEAD; next++) prefetchPersianDubForSample(next);
    return true;
  } catch {
    // No Audio element here (tests, SSR): the sample is dubbed, but this
    // environment cannot play it.
    logDub(`sample ${sample}: EXCEPTION -> fallback EN`);
    return false;
  }
}
export function stopPersianDub(): void {
  if (dubAudio) {
    dubAudio.pause();
    dubAudio = undefined;
  }
}

/** GTAIR: Persian ped voices (SPC_* packs). The web port ships no ped-speech
 * banks at all — peds are silent except pain cries, and every other speech
 * event plays a placeholder grunt from the weapons bank. The pool below is a
 * rotating sample of the real Persian ped lines (up to 16 evenly-spread sounds
 * per bank, all 5 voice packs, all 345 banks) converted to MP3s, because the
 * full 54,050 lines are ~20 hours of audio and far too heavy to ship.
 * The native engine picks a line deterministically from the ped's seed, loads
 * it as a single sound through the bank loader's otherSound hook (AudioSystem
 * decodes the MP3), and plays it positioned like any other native sound. */
export interface SpcLine { bank: number; sound: number; file: string; durationMs: number }
export interface SpcManifest { version: number; count: number; lines: SpcLine[] }
let spcLines: SpcLine[] | undefined;
let spcByKey: Map<string, SpcLine> | undefined;
/** Test seam / synchronous pool source; the runtime fills it from spc.json. */
export function setSpcLines(lines: SpcLine[] | undefined): void {
  spcLines = lines;
  spcByKey = undefined;
}
export function getSpcLines(): SpcLine[] | undefined {
  return spcLines;
}
/** SPC bank ids in the PC audio pack (BankLkup.dat): EA 365-410, FA 411-428,
 * GA 429-637, NA 638-689, PA 690-709. */
export function isSpcBank(bank: number): boolean {
  return Number.isInteger(bank) && bank >= 365 && bank <= 709;
}
/** The pool line for one ped-speech event: deterministic in (seed, salt) so
 * the same ped keeps its voice and the loader's slot stays warm. */
export function spcLineForSeed(seed: number, salt = 0): SpcLine | undefined {
  if (!spcLines?.length) return undefined;
  const mixed = Math.abs(((seed | 0) * 2654435761 + (salt | 0) * 97) | 0);
  return spcLines[mixed % spcLines.length];
}
/** Exact pool line for a (bank, sound) the engine asked the loader for. */
export function spcLineFor(bank: number, sound: number): SpcLine | undefined {
  if (!spcLines?.length) return undefined;
  if (!spcByKey) spcByKey = new Map(spcLines.map((l) => [`${l.bank}:${l.sound}`, l]));
  return spcByKey.get(`${bank}:${sound}`);
}
export function spcFileUrl(line: SpcLine): string {
  try {
    return `${import.meta.env.BASE_URL}fa/audio/spc/${line.file}`;
  } catch {
    return `fa/audio/spc/${line.file}`;
  }
}
const base = (): string => {
  try {
    return import.meta.env.BASE_URL ?? '/';
  } catch {
    return '/';
  }
};
async function loadJson<T>(path: string): Promise<T | undefined> {
  try {
    const response = await fetch(new URL(path, location.href).href);
    if (!response.ok) return undefined;
    return (await response.json()) as T;
  } catch {
    return undefined;
  }
}
function translateStaticLabels(): void {
  if (!dictionary) return;
  document.title = 'سن آندریاس · گروو استریت — GTAIR';
  const normalise = (s: string): string => s.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  // Controls paragraphs first: their <b> headings are also leaf nodes, and
  // replacing a heading first would break the paragraph's full-text match.
  const controls = document.querySelectorAll('.controls-panel p:not(.mouse-settings)');
  for (const p of controls) {
    const hit = dictionary.controlsParagraphs[normalise(p.textContent ?? '')];
    if (hit) p.textContent = hit;
  }
  const onboarding = document.querySelector('.onboarding');
  if (onboarding && dictionary.onboardingHtml) onboarding.innerHTML = dictionary.onboardingHtml;
  const root = document.querySelector('.game-ui') ?? document.body;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walk.nextNode()) nodes.push(walk.currentNode as Text);
  for (const node of nodes) {
    const text = normalise(node.textContent ?? '');
    if (!text) continue;
    const hit = dictionary.uiByText[text];
    if (hit && node.parentElement?.children.length === 0) node.textContent = hit;
  }
}
/** Fallback only: the menu's language chip (src/ui/Hud.ts) is the intended
 * switch. This floating button appears when the HUD's menu is not on the page
 * (unit tests, an embedded build), so the language can still be changed. */
function addLanguageToggle(): void {
  if (document.getElementById('gtair-lang-toggle')) return;
  if (document.querySelector('.menu .persian-quick-bar')) return;
  const button = document.createElement('button');
  button.id = 'gtair-lang-toggle';
  button.type = 'button';
  button.textContent = isPersianEnabled() ? 'EN' : 'فارسی';
  button.title = isPersianEnabled() ? 'Switch to English' : 'تغییر به فارسی';
  button.setAttribute('aria-label', button.title);
  button.style.cssText =
    // Below the game's Skip button (top-right in cutscenes): the toggle
    // used to sit at top:10px and overlap it.
    'position:fixed;top:64px;inset-inline-end:10px;z-index:9999;' +
    'font-family:Vazirmatn,Tahoma,sans-serif;font-size:14px;font-weight:700;' +
    'color:#fff;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.4);' +
    'border-radius:999px;padding:6px 12px;cursor:pointer;';
  button.onclick = () => setPersianEnabled(!isPersianEnabled());
  document.body.append(button);
}
/** Start the Persian layer: dictionary + dub manifest, static labels, toggle. */
export async function initPersian(): Promise<void> {
  // The Persian subtitle + typography rules in src/style.css are gated on
  // html[lang=fa] (same gate web-gta-persian uses), so the document has to say
  // it is Persian before the first subtitle is laid out.
  try {
    document.documentElement.lang = isPersianEnabled() ? 'fa' : 'en';
  } catch {
    /* No document (tests): the stylesheet simply stays unapplied. */
  }
  // The ped-voice manifest loads in the background and never holds up the
  // dictionary: ped lines appear when it lands, minutes into free roam.
  void loadJson<SpcManifest>(`${base()}fa/spc.json`).then((spc) => {
    if (spc?.lines) {
      spcLines = spc.lines;
      spcByKey = undefined;
    }
  });
  // The dictionary and the dub manifest land the moment each arrives: on a
  // slow connection neither waits for the other, or the first mission lines
  // play English before Persian is ready at all.
  await Promise.all([
    loadJson<FaDictionary>(`${base()}fa/fa.json`).then((dict) => {
      if (dict) {
        dictionary = dict;
        logDub(`fa.json loaded: ${dict.dub?.length ?? 0} dub entries`);
      } else {
        logDub('fa.json FAILED to load');
      }
    }),
    loadJson<DubManifest>(`${base()}fa/dub.json`).then((manifest) => {
      if (manifest) {
        dubManifest = manifest;
        logDub(`dub.json loaded: ${Object.keys(manifest.entries ?? {}).length} entries`);
      } else {
        logDub('dub.json FAILED to load');
      }
    }),
  ]);
  logDub(`initPersian done: persian=${isPersianEnabled()} dict=${!!dictionary} dubManifest=${!!dubManifest}`);
  if (!isPersianEnabled()) {
    addLanguageToggle();
    return;
  }
  addLanguageToggle();
  try {
    // Kick the self-hosted Vazirmatn off early so canvas subtitles use it
    // from the first frame instead of the fallback font. The Persian sample
    // text matters: without it the browser only fetches the Latin subset,
    // and the Arabic subset (the one Persian glyphs need) loads lazily —
    // after the first subtitles were already drawn in the Tahoma fallback.
    void document.fonts?.load('700 20px Vazirmatn', 'چطوری');
    void document.fonts?.load('800 20px Vazirmatn', 'چطوری');
    void document.fonts?.load('400 16px Vazirmatn', 'چطوری');
  } catch {
    // No fonts API: the stylesheet still applies the font once it loads.
  }
  translateStaticLabels();
}
