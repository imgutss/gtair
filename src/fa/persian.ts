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
 * - Dub audio: espeak-ng 1.51, voice `fa` (Persian, male), speed 150. Robotic
 *   but intelligible; a neural re-record can replace the files without code
 *   changes. Audio ships as base64 inside public/fa/dub.json because the
 *   GitHub connector only pushes text files; the loader prefers a plain
 *   public/fa/audio/<file>.mp3 when one exists (see scripts/fa/generate-dub.mjs).
 */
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
}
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
export function isPersianEnabled(): boolean {
  try {
    return (localStorage.getItem(LANG_KEY) ?? 'fa') !== 'en';
  } catch {
    return true;
  }
}
export function setPersianEnabled(on: boolean): void {
  try {
    localStorage.setItem(LANG_KEY, on ? 'fa' : 'en');
  } catch {
    /* Storage unavailable (private mode): the toggle still reloads to English. */
  }
  location.reload();
}
/** Persian for a GXT key (or, failing that, for its resolved English text). */
export function persianTextFor(key: string, english: string): string | undefined {
  if (!isPersianEnabled() || !dictionary) return undefined;
  const byKey = dictionary.subtitles[key] ?? dictionary.ui[key];
  if (byKey) return byKey;
  const stripped = stripGxtTags(english);
  if (!stripped) return undefined;
  return dictionary.subtitlesByText[stripped] ?? dictionary.uiByText[stripped];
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
function dubUrl(key: string): string | undefined {
  const entry = dubManifest?.entries[key];
  if (entry) return `data:audio/mpeg;base64,${entry.base64}`;
  return undefined;
}
/** Play the Persian dub for a mission-audio sample. True when a dub was started. */
export function playPersianDubForSample(sample: number): boolean {
  if (!isPersianEnabled()) return false;
  const entry = dubEntryForSample(sample);
  if (!entry) return false;
  try {
    const url = dubUrl(entry.key);
    if (!url) {
      // No embedded audio (yet): try the plain .mp3 the generator writes.
      const audio = new Audio(`${import.meta.env.BASE_URL}fa/audio/${entry.file}`);
      audio.play().catch(() => undefined);
      dubAudio = audio;
      return true;
    }
    stopPersianDub();
    const audio = new Audio(url);
    audio.play().catch(() => undefined);
    dubAudio = audio;
    return true;
  } catch {
    // No Audio element here (tests, SSR): the sample is dubbed, but this
    // environment cannot play it.
    return false;
  }
}
export function stopPersianDub(): void {
  if (dubAudio) {
    dubAudio.pause();
    dubAudio = undefined;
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
function addLanguageToggle(): void {
  if (document.getElementById('gtair-lang-toggle')) return;
  const button = document.createElement('button');
  button.id = 'gtair-lang-toggle';
  button.type = 'button';
  button.textContent = isPersianEnabled() ? 'EN' : 'فارسی';
  button.title = isPersianEnabled() ? 'Switch to English' : 'تغییر به فارسی';
  button.setAttribute('aria-label', button.title);
  button.style.cssText =
    'position:fixed;top:10px;inset-inline-end:10px;z-index:9999;' +
    'font-family:Vazirmatn,Tahoma,sans-serif;font-size:14px;font-weight:700;' +
    'color:#fff;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.4);' +
    'border-radius:999px;padding:6px 12px;cursor:pointer;';
  button.onclick = () => setPersianEnabled(!isPersianEnabled());
  document.body.append(button);
}
/** Start the Persian layer: dictionary + dub manifest, static labels, toggle. */
export async function initPersian(): Promise<void> {
  const [dict, manifest] = await Promise.all([
    loadJson<FaDictionary>(`${base()}fa/fa.json`),
    loadJson<DubManifest>(`${base()}fa/dub.json`),
  ]);
  if (dict) dictionary = dict;
  if (manifest) dubManifest = manifest;
  if (!isPersianEnabled()) {
    addLanguageToggle();
    return;
  }
  addLanguageToggle();
  translateStaticLabels();
}
