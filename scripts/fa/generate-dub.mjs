#!/usr/bin/env node
/* Regenerate the GTAIR Persian dub (public/fa/audio/*.mp3 + public/fa/dub.json).
 *
 * Engine: espeak-ng 1.51, voice `fa` (Persian, male), speed 150, pitch 50,
 * MP3 VBR q5 via ffmpeg. The dub lines and their sample numbers come from
 * public/fa/fa.json (`dub`: GXT key -> mission-audio sample).
 *
 * This script is NOT run by the build: Vercel's build image has no
 * espeak-ng, so the checked-in dub.json (audio embedded as base64) is what
 * ships. Run this locally after editing fa.json's dub lines:
 *   node scripts/fa/generate-dub.mjs
 * Requires: espeak-ng, ffmpeg. Without them it exits 0 with a warning and
 * leaves the checked-in dub.json untouched.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const faPath = join(root, 'public', 'fa', 'fa.json');
const audioDir = join(root, 'public', 'fa', 'audio');
const dubPath = join(root, 'public', 'fa', 'dub.json');

const have = (cmd) => {
  try {
    execFileSync(cmd, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
if (!have('espeak-ng') || !have('ffmpeg')) {
  console.warn('GTAIR dub: espeak-ng or ffmpeg not found; keeping the checked-in dub.json.');
  process.exit(0);
}
const fa = JSON.parse(readFileSync(faPath, 'utf8'));
mkdirSync(audioDir, { recursive: true });
const entries = {};
let totalMs = 0;
for (const line of fa.dub) {
  const wav = join(audioDir, `${line.key}.wav`);
  const mp3 = join(audioDir, line.file);
  execFileSync('espeak-ng', ['-v', 'fa', '-s', '150', '-p', '50', line.text, '-w', wav], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-q:a', '5', mp3], { stdio: 'ignore' });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', mp3], { encoding: 'utf8' }));
  const durationMs = Math.round(Number(probe.format.duration) * 1000);
  const bytes = readFileSync(mp3);
  if (bytes[0] !== 0xff && bytes.subarray(0, 3).toString() !== 'ID3') throw new Error(`${line.file} is not MP3 audio.`);
  entries[line.key] = { sample: line.sample, file: line.file, durationMs, bytes: bytes.length, base64: bytes.toString('base64') };
  totalMs += durationMs;
  console.log(`${line.key} sample ${line.sample}: ${durationMs}ms, ${bytes.length} bytes`);
  line.durationMs = durationMs;
}
writeFileSync(faPath, `${JSON.stringify(fa, null, 1)}\n`, 'utf8');
writeFileSync(
  dubPath,
  `${JSON.stringify(
    {
      version: 1,
      engine: 'espeak-ng 1.51, voice fa (Persian, male), speed 150, pitch 50, MP3 VBR q5',
      note: 'Persian dub audio embedded as base64 because the GitHub connector only pushes text files. The same bytes are also generated as plain .mp3 files under public/fa/audio/ by this script; the loader prefers the .mp3 file when present and falls back to this embedded copy.',
      totalDurationMs: totalMs,
      entries,
    },
    null,
    1,
  )}\n`,
  'utf8',
);
console.log(`GTAIR dub: ${fa.dub.length} lines, ${totalMs}ms total.`);
