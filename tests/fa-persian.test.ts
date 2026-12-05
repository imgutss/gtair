import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  dubDurationMs,
  dubEntryForSample,
  hasPersian,
  isPersianEnabled,
  isSpcBank,
  persianTextFor,
  persianZoneText,
  playPersianDubForSample,
  prefetchPersianDubForSample,
  setDictionary,
  setSpcLines,
  spcLineFor,
  spcLineForSeed,
  stripGxtTags,
  type FaDictionary,
  type SpcLine,
} from '../src/fa/persian';

const fa = JSON.parse(readFileSync('public/fa/fa.json', 'utf8')) as FaDictionary;
const dub = JSON.parse(readFileSync('public/fa/dub.json', 'utf8')) as {
  entries: Record<string, { sample: number; file: string; durationMs: number; bytes: number; base64: string }>;
};
setDictionary(fa);

describe('GTAIR Persian layer', () => {
  test('GXT tokens strip to plain text for lookup', () => {
    expect(stripGxtTags('~z~Hello ~n~world')).toBe('Hello world');
    expect(stripGxtTags('~s~Walk into the marker to buy a pizza.')).toBe('Walk into the marker to buy a pizza.');
    expect(stripGxtTags('Press ~k~~PED_SPRINT~ to run')).toBe('Press to run');
  });
  test('Persian detection is Arabic-script only', () => {
    expect(hasPersian('سلام کارل')).toBe(true);
    expect(hasPersian('Hello Carl')).toBe(false);
    expect(hasPersian('')).toBe(false);
  });
  test('Persian is on by default', () => {
    expect(isPersianEnabled()).toBe(true);
  });
  test('intro subtitles resolve by GXT key', () => {
    expect(persianTextFor('INT1_AA', "You know me. It's not cut. Keep the value in it. Keep it real.")).toContain('منو که می‌شناسی');
    expect(persianTextFor('INT1A07', 'anything')).toContain('سی‌جی');
    expect(persianTextFor('INT2_NA', 'anything')).toContain('سهم توئه');
  });
  test('airport-scene lines resolve by their English text (keys unmapped)', () => {
    expect(persianTextFor('UNKNOWN_KEY', '~z~Welcome home, Carl. Glad to be back?')).toContain('به خونه خوش اومدی');
    expect(persianTextFor('UNKNOWN_KEY', '~z~Get out of the car.')).toBe('از ماشین پیاده شو.');
  });
  test('UI keys resolve, unknown keys fall back to English', () => {
    expect(persianTextFor('FES_NGA', 'New Game')).toBe('بازی جدید');
    expect(persianTextFor('FESZ_QR', 'Are you sure?')).toContain('مطمئنی');
    expect(persianTextFor('NO_SUCH_KEY', 'Something English')).toBeUndefined();
    expect(persianTextFor('NO_SUCH_KEY', '')).toBeUndefined();
  });
  test('~1~ number placeholders survive in Persian UI strings', () => {
    expect(persianTextFor('REWARD', 'REWARD $~1~')).toContain('~1~');
    expect(persianTextFor('TAG_ONE', 'Tags sprayed~n~~1~ out of ~1~')).toContain('~1~');
  });
  test('fa.json covers the intro missions', () => {
    expect(Object.keys(fa.subtitles).length).toBeGreaterThanOrEqual(180);
    expect(Object.keys(fa.subtitlesByText).length).toBeGreaterThanOrEqual(80);
    expect(Object.keys(fa.ui).length).toBeGreaterThanOrEqual(20);
    // Full real-dub: 20 intro lines + every other mission-dialogue sample
    // the Persian pack contains (6,845 total).
    expect(fa.dub.length).toBeGreaterThanOrEqual(6800);
    const intro = fa.dub.filter((d) => d.sample >= 20000 && d.sample <= 20019);
    expect(intro).toHaveLength(20);
    for (const [key, text] of Object.entries(fa.subtitles)) {
      expect(text.length, key).toBeGreaterThan(0);
      expect(hasPersian(text), key).toBe(true);
    }
  });
  test('v3: the merged GXT dictionary is the whole game text', () => {
    // gxtFa is the full merged GXT dictionary (MAIN + all 124 mission tables),
    // flattened to hash -> Persian: 15,583 entries of the game's 16,588 strings
    // (94.6%). Latin-only entries (model names such as FCR-900, key labels such
    // as PGUP, bare ~1~ placeholders) are left out on purpose, as are the arcade
    // glyph tables DUAL/GRAV/SHTR, which no code path reads.
    expect(Object.keys(fa.gxtFa ?? {}).length).toBeGreaterThanOrEqual(15000);
    expect(Object.keys(fa.zones ?? {}).length).toBeGreaterThanOrEqual(150);
    // subtitlesByText gained the merged dictionary's by-English entries (was 92).
    expect(Object.keys(fa.subtitlesByText).length).toBeGreaterThanOrEqual(120);
    for (const [hash, text] of Object.entries(fa.gxtFa ?? {})) {
      expect(Number(hash), hash).toBeGreaterThan(0);
      expect(hasPersian(text), hash).toBe(true);
    }
  });
  test('v2.7: a key with no by-key entry resolves through the gxtFa hash dictionary', () => {
    // SAVE is a MAIN key with no fa.json subtitles/ui entry; its hash is in gxtFa.
    // The wording uses the hamze form «ذخیرهٔ بازی», so fold the hamze and the ZWNJ
    // away before comparing.
    const save = persianTextFor('SAVE', 'anything')?.replace(/[\u0654\u200c]/g, '') ?? '';
    expect(save).toContain('ذخیره بازی');
    expect(save).toContain('۶ ساعت');
  });
  test('v2.7: the by-key intro translation wins over the gxtFa hash entry (dub match)', () => {
    // INT1_AA exists in BOTH: fa.json's version is translated to match the real
    // Persian dub audio ("جنس خالصه"), the merged dictionary's hash entry is a
    // different translation from the English ("اصه"). The by-key entry must win so
    // the subtitle stays in sync with what CJ actually says.
    const text = persianTextFor('INT1_AA', "You know me. It's not cut. Keep the value in it. Keep it real.");
    expect(text).toContain('جنس خالصه');
    expect(text).not.toContain('اصه');
  });
  test('v3: lookups stay safe outside the dictionary', () => {
    // A key no GXT table has resolves to nothing, so the caller keeps its English.
    expect(persianTextFor('ZZZ_NO_SUCH_KEY_9', 'Some untranslated line')).toBeUndefined();
    // A key that does exist still resolves even when the English passed in is not
    // the one the dictionary was built from (the by-key entry wins).
    expect(persianTextFor('INT1_AA', 'A line nobody translated')).toBeDefined();
  });
  test('v2.7: zone labels resolve to Persian names', () => {
    expect(persianZoneText('SAN_AND')).toBe('سن آندریاس');
    expect(persianZoneText('san_and')).toBe('سن آندریاس');
    expect(persianZoneText('NO_SUCH_ZONE')).toBeUndefined();
  });
  test('v2.7: Vazirmatn Bold/Regular ship in public/fonts and are the default UI font', () => {
    expect(readFileSync('public/fonts/Vazirmatn-Bold.woff2').subarray(0, 4).toString('ascii')).toBe('wOF2');
    expect(readFileSync('public/fonts/Vazirmatn-Regular.woff2').subarray(0, 4).toString('ascii')).toBe('wOF2');
    const css = readFileSync('src/style.css', 'utf8');
    expect(css).toContain("font-family:Vazirmatn;src:url('/fonts/Vazirmatn-Regular.woff2')");
    expect(css).toContain("font-family:Vazirmatn;src:url('/fonts/Vazirmatn-Bold.woff2')");
    expect(css).toContain('font-family:Vazirmatn,Arial,Helvetica,sans-serif');
    // The old variable-font subset (fa/fonts) is gone; there must be exactly one Vazirmatn family.
    expect(css).not.toContain('fa/fonts');
    expect(readFileSync('index.html', 'utf8')).not.toContain('fa/fonts/vazirmatn');
  });
  test('dub samples follow the script-audio enum (INT1_AA = 20000)', () => {
    expect(dubEntryForSample(20000)?.key).toBe('INT1_AA');
    expect(dubEntryForSample(20019)?.key).toBe('INT1_BB');
    expect(dubEntryForSample(19999)).toBeUndefined();
    // Sample 20020 (bank 237 sound 20) is dubbed from the real pack now.
    expect(dubEntryForSample(20020)?.key).toBe('S20020');
    // Sample 21000 has no Persian sound in the pack (empty slot), so it
    // stays undubbed and the English bank sound plays.
    expect(dubEntryForSample(21000)).toBeUndefined();
    for (const entry of fa.dub) {
      expect(dubDurationMs(entry.sample)).toBeGreaterThan(0);
      expect(entry.text.length).toBeGreaterThan(0);
    }
  });
  test('embedded dub audio decodes to real MP3', () => {
    for (const [key, entry] of Object.entries(dub.entries)) {
      const bytes = Buffer.from(entry.base64, 'base64');
      expect(bytes.length, key).toBe(entry.bytes);
      expect(bytes.length, key).toBeGreaterThan(1000);
      const isMp3 = bytes.subarray(0, 3).toString() === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
      expect(isMp3, key).toBe(true);
      // Two-word replies ("آره، خوبه." / "مترو.") are naturally ~0.4s in
      // neural TTS; the check only guards against empty/corrupt clips.
      expect(entry.durationMs, key).toBeGreaterThan(300);
    }
  });
  test('a non-dubbed sample never claims a dub', () => {
    expect(playPersianDubForSample(20004)).toBe(false); // no Audio in node; must not throw
    expect(playPersianDubForSample(12345)).toBe(false);
  });
  test('dub prefetch is a safe no-op without Audio (node)', () => {
    expect(() => prefetchPersianDubForSample(20000)).not.toThrow();
    expect(() => prefetchPersianDubForSample(20001)).not.toThrow();
    expect(() => prefetchPersianDubForSample(12345)).not.toThrow();
    // Still no Audio element here, so play claims nothing and never throws.
    expect(playPersianDubForSample(20000)).toBe(false);
  });
  test('busted/wasted help lines resolve to Persian', () => {
    expect(
      persianTextFor(
        'UNKNOWN_KEY',
        'To help put your health back up to normal you can eat food, use health pick-ups or you can protect yourself by wearing body armor.',
      ),
    ).toContain('سلامتیت');
    expect(
      persianTextFor(
        'UNKNOWN_KEY',
        'If your health reaches zero, you will pass out and you will be treated at the local medical center.',
      ),
    ).toContain('بیهوش');
  });
  test('SPC ped-line pool picks deterministically from the seed', () => {
    const pool: SpcLine[] = [
      { bank: 365, sound: 0, file: 'spc-365-0.mp3', durationMs: 1200 },
      { bank: 429, sound: 5, file: 'spc-429-5.mp3', durationMs: 900 },
      { bank: 690, sound: 2, file: 'spc-690-2.mp3', durationMs: 1500 },
    ];
    setSpcLines(pool);
    // Same (seed, salt) always picks the same line: one ped keeps its voice.
    expect(spcLineForSeed(42, 2)).toEqual(spcLineForSeed(42, 2));
    expect(spcLineForSeed(42, 2)).toBeDefined();
    expect(spcLineForSeed(42, 3)).toBeDefined();
    // Exact lookup for the loader's otherSound hook.
    expect(spcLineFor(429, 5)?.file).toBe('spc-429-5.mp3');
    expect(spcLineFor(429, 6)).toBeUndefined();
    // SPC bank ids (BankLkup.dat): EA 365-410, FA 411-428, GA 429-637, NA 638-689, PA 690-709.
    expect(isSpcBank(365)).toBe(true);
    expect(isSpcBank(709)).toBe(true);
    expect(isSpcBank(364)).toBe(false);
    expect(isSpcBank(710)).toBe(false);
    expect(isSpcBank(143)).toBe(false);
    setSpcLines(undefined);
    expect(spcLineForSeed(42, 2)).toBeUndefined();
    expect(spcLineFor(429, 5)).toBeUndefined();
  });
});
