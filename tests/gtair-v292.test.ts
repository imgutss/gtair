import {describe,expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Scene} from 'three';
import {readCutsceneFile,readCutsceneCameraPaths} from '../src/assets/cutscene';
import {decodeCutsceneBundle} from '../src/assets/cutsceneBundle';
import {CutscenePlayer} from '../src/render/CutscenePlayer';
import {QUALITY_PRESETS,lowerPreset,qualityChanged,qualitySettingsFor} from '../src/core/autoQuality';
import {DEFAULT_TOUCH,parseEffects,parseTouchSettings} from '../src/input/touchSettings';

const published=(name:string)=>readFileSync(`public/play/cuts/${name}`);
const files=(name:string)=>{const b=decodeCutsceneBundle(gunzipSync(published(`${name}.csb`)));return {cut:Buffer.from(b.cut).toString('latin1'),dat:Buffer.from(b.dat).toString('latin1')};};

// --- Bug 1: the Visual Effects level sticks, and Ultra/Extreme are visibly different from High ---
describe('v2.9.2: the graphics mode sticks',()=>{
 test('parseEffects keeps every offered level and falls back to high for anything else',()=>{
  expect(parseEffects('low')).toBe('low');
  expect(parseEffects('medium')).toBe('medium');
  expect(parseEffects('high')).toBe('high');
  // v2.9 offered these in the select while the handler only kept low and medium, so tapping either wrote high
  // and the dropdown showed High again.
  expect(parseEffects('ultra')).toBe('ultra');
  expect(parseEffects('extreme')).toBe('extreme');
  expect(parseEffects('veryHigh')).toBe('high');
  expect(parseEffects(undefined)).toBe('high');
  expect(parseEffects('')).toBe('high');
 });
 test('the stored settings keep ultra and extreme too (the one validator serves both)',()=>{
  expect(parseTouchSettings({effects:'ultra'}).effects).toBe('ultra');
  expect(parseTouchSettings({effects:'extreme'}).effects).toBe('extreme');
  expect(parseTouchSettings({effects:'veryHigh'}).effects).toBe('high');
 });
 test('the extreme preset exists and draws to the furthest distance, like ultra',()=>{
  expect(QUALITY_PRESETS.extreme).toEqual({effects:'extreme',drawDistance:100});
  expect(QUALITY_PRESETS.ultra).toEqual({effects:'ultra',drawDistance:100});
  expect(QUALITY_PRESETS.high).toEqual({effects:'high',drawDistance:70});
  // Stepping down from extreme still goes to ultra, not straight to high.
  expect(lowerPreset({effects:'extreme'})).toBe('ultra');
 });
 test('picking a level takes its preset: ultra and extreme draw furthest, extreme is sharpest too',()=>{
  // Ultra and Extreme differ from High in draw distance (100 vs 70) as well as exposure (1.2/1.25 vs 1.15),
  // so the change is visible; Extreme differs from Ultra in resolution, the one knob left once the draw
  // distance is already at its furthest.
  expect(qualitySettingsFor('ultra')).toEqual({effects:'ultra',drawDistance:100});
  expect(qualitySettingsFor('extreme')).toEqual({effects:'extreme',drawDistance:100,resolution:'high'});
  expect(qualitySettingsFor('high')).toEqual({effects:'high',drawDistance:70});
  expect(qualitySettingsFor('medium')).toEqual({effects:'medium',drawDistance:55});
  expect(qualitySettingsFor('low')).toEqual({effects:'low',drawDistance:20,resolution:'low',density:'low',carReflections:false,shadows:false});
 });
 test('a quality change is recognised, a non-quality change is not (the measure stops for the first)',()=>{
  const base=DEFAULT_TOUCH;
  expect(qualityChanged(base,{...base,effects:'ultra'})).toBe(true);
  expect(qualityChanged(base,{...base,drawDistance:100})).toBe(true);
  expect(qualityChanged(base,{...base,resolution:'high'})).toBe(true);
  expect(qualityChanged(base,{...base,density:'low'})).toBe(true);
  expect(qualityChanged(base,{...base,carReflections:false})).toBe(true);
  expect(qualityChanged(base,{...base,shadows:false})).toBe(true);
  expect(qualityChanged(base,{...base,dynamicResolution:false})).toBe(true);
  expect(qualityChanged(base,{...base,steering:'arrows'})).toBe(false);
  expect(qualityChanged(base,{...base,lookSpeed:1.5})).toBe(false);
  expect(qualityChanged(base,{...base,aimAssist:false})).toBe(false);
  expect(qualityChanged(base,base)).toBe(false);
 });
});

// --- Bug 2: the cutscene picture follows the audio clock ---
describe('v2.9.2: CutscenePlayer drives its picture from the audio clock',()=>{
 /** A player loaded with the real intro1a definition and camera paths, cast unloaded. */
 const player=()=>{
  const p=new CutscenePlayer(new Scene(),'http://127.0.0.1:9/','http://127.0.0.1:9/',async()=>undefined);
  p.state='loaded';p.definition=readCutsceneFile(files('intro1a').cut);
  (p as any).paths=readCutsceneCameraPaths(files('intro1a').dat);
  expect(p.start()).toBe(true);
  return p;
 };
 const say=()=>{};
 test('on a slow device the picture keeps up with the voices, not the game timer',()=>{
  const p=player();
  // A slow device: each frame the game timer advances 1/60 s, but the audio (real time) is 100 ms in per frame
  // (the device draws ~10 frames a second). After 100 frames the game timer is ~1.7 s in, the audio ~10 s.
  for(let i=1;i<=100;i++)p.update(1/60,50/60,say,()=>{},i*100);
  // The picture is at the audio time (~10 s), not the game timer (~1.7 s).
  expect(p.timerSeconds).toBeCloseTo(10,5);
  expect(p.timerSeconds).toBeGreaterThan(5);
  expect(p.camera!.positionAlongSpline).toBeGreaterThan(0.05);
 });
 test('without a track the game timer still drives the picture',()=>{
  const p=player();
  for(let i=0;i<60;i++)p.update(1/60,50/60,say,()=>{},undefined);
  expect(p.timerSeconds).toBeCloseTo(1,5);
  expect(p.camera!.positionAlongSpline).toBeGreaterThan(0);
 });
 test('a far-ahead audio fast-forwards the picture instead of jumping it',()=>{
  const p=player();
  // One frame with the audio already 20 s in: the picture advances at most half a second toward it.
  p.update(1/60,50/60,say,()=>{},20000);
  expect(p.timerSeconds).toBeCloseTo(0.5,5);
  expect(p.timerSeconds).toBeLessThan(1);
 });
 test('a track that starts late snaps the picture back instead of freezing it for seconds',()=>{
  const p=player();
  // No audio for 120 frames: the picture advances on the game timer to ~2 s.
  for(let i=0;i<120;i++)p.update(1/60,50/60,say,()=>{},undefined);
  expect(p.timerSeconds).toBeCloseTo(2,5);
  // The track starts now, at 0: the picture goes back to the audio rather than freezing at 2 s until it catches up.
  p.update(1/60,50/60,say,()=>{},0);
  expect(p.timerSeconds).toBeCloseTo(0,5);
 });
 test('skipping is not undone by a still-playing track',()=>{
  const p=player();
  for(let i=1;i<=10;i++)p.update(1/60,50/60,say,()=>{},i*100);
  p.skip();
  expect(p.finished).toBe(true);
  const atSkip=p.timerSeconds;
  // The audio is still mid-track (1.1 s); another frame must not rewind the picture to the audio.
  p.update(1/60,50/60,say,()=>{},1100);
  expect(p.timerSeconds).toBeGreaterThanOrEqual(atSkip);
  expect(p.finished).toBe(true);
 });
});
