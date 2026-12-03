#!/usr/bin/env node
/* Regenerate the GTAIR Persian dub (public/fa/audio/*.mp3 + public/fa/dub.json).
 *
 * SUPERSEDED (v2, 2026-12-03): the dub is now the REAL Persian dub, extracted
 * from the PC GTA SA audio pack (err0r.ir GTA-San-Andreas-Audio.rar) with
 * workspace/gtair-work/extract_real_dub.py + build_fa_full.py. Do NOT run
 * this script: it would re-record the intro with Piper TTS and clobber the
 * real dub. It is kept only as documentation of the v1 pipeline.
 *
 * Engine (v1, retired): Piper neural TTS. CJ = fa_IR-amir-medium, Big Smoke =
 * fa_IR-gyro-medium, MP3 VBR q4 via ffmpeg. The dub lines and their sample
 * numbers come from public/fa/fa.json (`dub`: GXT key -> mission-audio
 * sample). Speaker per line lives in SPEAKERS below (intro cutscene).
 *
 * This script is NOT run by the build: Vercel's build image has no Piper,
 * so the checked-in dub.json (audio embedded as base64) is what ships.
 * Run this locally after editing fa.json's dub lines:
 *   node scripts/fa/generate-dub.mjs
 * Requires: piper, ffmpeg, and the two .onnx voice models (see
 * workspace gtair-work/piper/). Without them it exits 0 with a warning and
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

const MODELS = {
  CJ: 'fa_IR-amir-medium.onnx',
  SMOKE: 'fa_IR-gyro-medium.onnx',
};
const SPEAKERS = {
  INT1_AA: 'SMOKE', INT1_AB: 'SMOKE', INT1_AC: 'CJ', INT1_AD: 'SMOKE',
  INT1_AE: 'CJ', INT1_AF: 'SMOKE', INT1_AG: 'CJ', INT1_AH: 'SMOKE',
  INT1_AI: 'CJ', INT1_AJ: 'SMOKE', INT1_AK: 'SMOKE', INT1_AL: 'CJ',
  INT1_AM: 'CJ', INT1_AN: 'SMOKE', INT1_AO: 'CJ', INT1_AP: 'SMOKE',
  INT1_AQ: 'SMOKE', INT1_AR: 'CJ', INT1_BA: 'SMOKE', INT1_BB: 'SMOKE',
};
const VOICE_NAME = {
  CJ: 'piper fa_IR-amir-medium (CJ)',
  SMOKE: 'piper fa_IR-gyro-medium (Big Smoke)',
};

const have = (cmd) => {
  try {
    execFileSync(cmd, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const modelPath = (who) => {
  const local = join(root, '..', 'piper', MODELS[who]);
  if (existsSync(local)) return local;
  return MODELS[who];
};
if (!have('piper') || !have('ffmpeg')) {
  console.warn('GTAIR dub: piper or ffmpeg not found; keeping the checked-in dub.json.');
  process.exit(0);
}
const fa = JSON.parse(readFileSync(faPath, 'utf8'));
mkdirSync(audioDir, { recursive: true });
const entries = {};
let totalMs = 0;
for (const line of fa.dub) {
  const who = SPEAKERS[line.key] ?? 'CJ';
  const wav = join(audioDir, `${line.key}.wav`);
  const mp3 = join(audioDir, line.file);
  execFileSync('piper', ['--model', modelPath(who), '--output_file', wav], { input: line.text, stdio: ['pipe', 'ignore', 'ignore'] });
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-q:a', '4', mp3], { stdio: 'ignore' });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', mp3], { encoding: 'utf8' }));
  const durationMs = Math.round(Number(probe.format.duration) * 1000);
  const bytes = readFileSync(mp3);
  if (bytes[0] !== 0xff && bytes.subarray(0, 3).toString() !== 'ID3') throw new Error(`${line.file} is not MP3 audio.`);
  entries[line.key] = { sample: line.sample, file: line.file, speaker: who, durationMs, bytes: bytes.length, base64: bytes.toString('base64') };
  totalMs += durationMs;
  console.log(`${line.key} ${who} sample ${line.sample}: ${durationMs}ms, ${bytes.length} bytes`);
  line.speaker = VOICE_NAME[who];
  line.durationMs = durationMs;
}
writeFileSync(faPath, `${JSON.stringify(fa, null, 1)}\n`, 'utf8');
writeFileSync(
  dubPath,
  `${JSON.stringify(
    {
      version: 2,
      engine: 'Piper neural TTS, fa_IR-amir-medium (CJ) + fa_IR-gyro-medium (Big Smoke), MP3 VBR q4',
      note: 'Persian dub audio embedded as base64; the same bytes are also plain .mp3 files under public/fa/audio/. The loader prefers the .mp3 file when present and falls back to this embedded copy.',
      totalDurationMs: totalMs,
      entries,
    },
    null,
    1,
  )}\n`,
  'utf8',
);
console.log(`GTAIR dub: ${fa.dub.length} lines, ${totalMs}ms total.`);
