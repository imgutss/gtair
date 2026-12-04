import {describe,expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Scene} from 'three';
import {readCutsceneFile,readCutsceneCameraPaths} from '../src/assets/cutscene';
import {decodeCutsceneBundle} from '../src/assets/cutsceneBundle';
import {CutscenePlayer} from '../src/render/CutscenePlayer';
import {ScmCutsceneTrack,type BeatTrackStream} from '../src/engine/ScmCutsceneTrack';
import {cutsceneCueTiming,setDictionary,setPersianEnabled,type FaDictionary} from '../src/fa/persian';

const fa = JSON.parse(readFileSync('public/fa/fa.json','utf8')) as FaDictionary;
setDictionary(fa);
const published=(name:string)=>readFileSync(`public/play/cuts/${name}`);
const files=(name:string)=>{const b=decodeCutsceneBundle(gunzipSync(published(`${name}.csb`)));return {cut:Buffer.from(b.cut).toString('latin1'),dat:Buffer.from(b.dat).toString('latin1')};};
/** The Persian cutscene tracks' lengths (ms): track-703/704/705. */
const TRACK_MS={intro1a:99174,intro1b:79696,intro2a:33694} as const;
/** Within this of a transcribed timestamp, a re-timed cue counts as matching it. */
const TOL_MS=150;
const close=(actual:number,expected:number)=>expect(Math.abs(actual-expected),`expected ${actual} within ${TOL_MS} of ${expected}`).toBeLessThanOrEqual(TOL_MS);

// --- The re-timed data (v2.9.1): fa.json cutsceneCues, per-line transcription of the Persian tracks ---
describe('v2.9.1: the intro cutscenes carry a Persian re-timing of their text cues',()=>{
 test('cutsceneCues keep the .cut keys in order, re-time most of them, and stay inside the track',()=>{
  for(const name of ['intro1a','intro1b','intro2a'] as const){
   const en=readCutsceneFile(files(name).cut).texts;
   const cues=fa.cutsceneCues?.[name];
   expect(cues,`fa.json cutsceneCues.${name}`).toBeDefined();
   expect(cues!.map(c=>c.key)).toEqual(en.map(c=>c.key));
   expect(cues).toHaveLength(en.length);
   let changed=0;
   for(let i=0;i<cues!.length;i++){
    const c=cues![i];
    expect(c.start,` ${name} ${c.key} start`).toBeGreaterThanOrEqual(0);
    expect(c.duration,` ${name} ${c.key} duration`).toBeGreaterThanOrEqual(300);
    expect(c.duration,` ${name} ${c.key} duration`).toBeLessThanOrEqual(12000);
    expect(c.start+c.duration,` ${name} ${c.key} end`).toBeLessThanOrEqual(TRACK_MS[name]);
    if(i)expect(c.start,` ${name} ${c.key} start`).toBeGreaterThan(cues![i-1].start);
    if(c.start!==en[i].start||c.duration!==en[i].duration)changed++;
   }
   // The re-timing moves most lines (a cue that keeps its English time is a line
   // the transcription heard nothing for, and there are only a few of those).
   expect(changed,` ${name} re-timed cues`).toBeGreaterThan(en.length/2);
  }
 });
 test('the .cut files are untouched: the re-timing lives in fa.json, not in the English cues',()=>{
  const en=readCutsceneFile(files('intro1a').cut).texts;
  expect(en[0]).toEqual({start:19580,duration:4026,key:'INT1A17'});
  const fa0=fa.cutsceneCues!.intro1a[0];
  expect(fa0.key).toBe('INT1A17');
  expect(fa0.start).not.toBe(en[0].start);
 });
 test('pinned re-timed lines match the Persian transcription',()=>{
  const byKey=(name:'intro1a'|'intro1b'|'intro2a')=>new Map(fa.cutsceneCues![name].map(c=>[c.key,c]));
  const a=byKey('intro1a'),b=byKey('intro1b'),c=byKey('intro2a');
  // The first line of each cutscene, and the ones the whisper segments had to be
  // split for (a merged segment spanning two short lines).
  close(a.get('INT1A17')!.start,19460);close(a.get('INT1A17')!.duration,3320);
  close(a.get('INT1A05')!.start,46320);close(a.get('INT1A06')!.start,48480);
  close(a.get('INT1A07')!.start,53540);close(a.get('INT1A08')!.start,63040);
  close(b.get('INT1B25')!.start,1940);close(b.get('INT1B00')!.start,9360);
  close(b.get('INT1B08')!.start,36020);close(b.get('INT1B15')!.start,46780);
  close(b.get('INT1B19')!.start,54500);close(b.get('INT1B21')!.start,59560);
  close(c.get('INT2A02')!.start,3260);close(c.get('INT2A03')!.start,4660);
  close(c.get('INT2A09')!.start,24300);close(c.get('INT2A10')!.start,24880);
  // The lines the transcription heard nothing for keep their English time
  // (INT2A11's duration is capped so it ends with its 33.694 s track, where the
  // English 3,754 ms would run 0.5 s past the audio).
  expect(a.get('INT1A03')).toEqual({key:'INT1A03',start:29490,duration:1774});
  expect(b.get('INT1B07')).toEqual({key:'INT1B07',start:34641,duration:1091});
  expect(b.get('INT1B20')).toEqual({key:'INT1B20',start:57458,duration:766});
  expect(c.get('INT2A11')).toEqual({key:'INT2A11',start:30421,duration:3273});
 });
});

// --- The accessor: Persian on gives the override, English mode gives nothing ---
describe('v2.9.1: cutsceneCueTiming',()=>{
 test('Persian on returns the re-timing, an unknown cutscene or English mode returns undefined',()=>{
  const savedStorage=(globalThis as any).localStorage,savedLocation=(globalThis as any).location;
  const store=new Map<string,string>();
  (globalThis as any).localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);}};
  (globalThis as any).location={reload(){}};
  try{
   setPersianEnabled(true);
   const cues=cutsceneCueTiming('intro1a');
   expect(cues).toHaveLength(15);
   expect(cues![0]).toEqual({key:'INT1A17',start:19460,duration:3320});
   expect(cutsceneCueTiming('INTRO1A')).toHaveLength(15);
   expect(cutsceneCueTiming('prolog1')).toBeUndefined();
   setPersianEnabled(false);
   expect(cutsceneCueTiming('intro1a')).toBeUndefined();
  }finally{
   setPersianEnabled(true);
   if(savedStorage===undefined)delete (globalThis as any).localStorage;else (globalThis as any).localStorage=savedStorage;
   if(savedLocation===undefined)delete (globalThis as any).location;else (globalThis as any).location=savedLocation;
  }
 });
});

// --- The player: cues fire on the audio clock, and the override replaces the .cut times ---
describe('v2.9.1: CutscenePlayer fires its text cues on the audio clock',()=>{
 /** A player loaded with the real intro1a definition and camera paths, cast unloaded. */
 const player=()=>{
  const p=new CutscenePlayer(new Scene(),'http://127.0.0.1:9/','http://127.0.0.1:9/',async()=>undefined);
  p.state='loaded';p.definition=readCutsceneFile(files('intro1a').cut);
  (p as any).paths=readCutsceneCameraPaths(files('intro1a').dat);
  expect(p.start()).toBe(true);
  return p;
 };
 const drive=(p:CutscenePlayer,say:(key:string,ms:number)=>void,audioMs?:number,frames=1)=>{
  for(let i=0;i<frames;i++)p.update(1/60,50/60,say,()=>{},audioMs);
 };
 test('with the Persian override, a line fires when the audio reaches it, not the game timer',()=>{
  const p=player();
  p.setTextTiming(fa.cutsceneCues!.intro1a);
  const said:string[]=[];const say=(key:string)=>{said.push(key);};
  // Ten frames at 60 fps: the game timer is only ~166 ms in, the audio is silent.
  drive(p,say,0,10);expect(said).toEqual([]);
  // The audio reaches the first Persian line (19.46 s) while the game timer is still ~0.2 s.
  drive(p,say,19460,1);expect(said).toEqual(['INT1A17']);
  // The next line fires when the audio reaches it, not when the timer does.
  drive(p,say,25400,1);expect(said).toEqual(['INT1A17','INT1A02']);
  // A line the transcription heard nothing for fires at its English time on the audio clock.
  drive(p,say,29490,1);expect(said).toEqual(['INT1A17','INT1A02','INT1A03']);
 });
 test('without the override the English times rule, and without an audio clock the timer does',()=>{
  const p=player();
  const said:string[]=[];const say=(key:string)=>{said.push(key);};
  // The audio clock at the Persian first line is still before the English one.
  drive(p,say,19460,1);expect(said).toEqual([]);
  drive(p,say,19580,1);expect(said).toEqual(['INT1A17']);
  // Clearing the override mid-cutscene puts the .cut times back: the next line
  // fires at its English time, not its Persian one.
  const q=player();q.setTextTiming(fa.cutsceneCues!.intro1a);
  const saidQ:string[]=[];drive(q,(key:string)=>{saidQ.push(key);},19460,1);
  expect(saidQ).toEqual(['INT1A17']);
  q.setTextTiming(undefined);
  drive(q,(key:string)=>{saidQ.push(key);},25343,1);
  expect(saidQ).toEqual(['INT1A17','INT1A02']);
  q.setTextTiming(undefined);
  // The game timer alone (no audio) still fires the lines, at the .cut times.
  const r=player();const saidR:string[]=[];
  drive(r,(key:string)=>{saidR.push(key);},undefined,1175);
  expect(saidR[0]).toBe('INT1A17');
 });
});

// --- The track: the audio clock is the stream's own play time while it plays ---
describe('v2.9.1: ScmCutsceneTrack.audioPlayedMs',()=>{
 /** A host stream whose audio clock the test moves by hand (as in scm-cutscene-track.test.ts). */
 const fakeStream=(track:{beats:[number,number][];lengthMs:number})=>{
  let played:number|undefined,resolve!:(v:typeof track)=>void;
  const stream:BeatTrackStream={
   load:()=>new Promise(r=>{resolve=r;}),
   play:()=>{played=0;},pause:()=>{},stop:()=>{played=undefined;},
   playedMs:()=>played,
  };
  return {stream,arrive:()=>resolve(track),at:(ms:number)=>{played=ms;}};
 };
 const settle=()=>new Promise(r=>setTimeout(r,0));
 test('undefined until the track plays, the stream time while it does, undefined after it stops',async()=>{
  const t=new ScmCutsceneTrack(),host=fakeStream({beats:[],lengthMs:4000});t.stream=host.stream;
  expect(t.audioPlayedMs).toBeUndefined();
  t.preloadBeatTrack(1);t.service(20);t.service(20);t.service(20);
  host.arrive();await settle();t.service(20);
  expect(t.audioPlayedMs).toBeUndefined();
  t.play();t.service(20);
  host.at(1980);t.service(20);
  expect(t.audioPlayedMs).toBe(1980);
  host.at(2500);t.service(20);
  expect(t.audioPlayedMs).toBe(2500);
  t.stop();t.service(20);t.service(20);
  expect(t.audioPlayedMs).toBeUndefined();
 });
});
