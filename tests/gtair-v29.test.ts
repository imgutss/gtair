import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {hasPersian,persianUiText,setDictionary,setPersianEnabled,translateElement,type FaDictionary} from '../src/fa/persian';
import {ScmRuntime} from '../src/engine/ScmRuntime';
import {AUDIO_LOADED} from '../src/engine/ScmMissionAudio';

const fa = JSON.parse(readFileSync('public/fa/fa.json','utf8')) as FaDictionary;
setDictionary(fa);

// --- Task 1 (v2.9): the remaining English UI — touch panel, map, pause menu, Skip — is Persian ---
test('v2.9: the touch, map and pause screens translate through uiByText',()=>{
  expect(Object.keys(fa.uiByText)).toHaveLength(114);
  const entries:Record<string,string>={
    'Touch':'لمسی','Steering':'فرمان','Aim':'نشانه‌گیری',
    'Arrow buttons':'دکمه‌های جهت','Free aim':'نشانه‌گیری آزاد',
    'Steering sensitivity':'حساسیت فرمان','Look speed':'سرعت چرخش دوربین',
    'Invert look':'معکوس کردن نگاه','Gyro aiming':'نشانه‌گیری با ژیروسکوپ',
    'Button size':'اندازه دکمه‌ها','Vibration':'لرزش',
    'Destination':'مقصد','Choose a place':'یک مکان انتخاب کنید',
    'Aircraft':'هواپیما','Dodo':'دودو','Fly from Verdant Meadows':'پرواز از وردانت میدوز',
    'Clear waypoint':'پاک کردن نقطه مقصد','Close':'بستن',
    'Resume game':'ادامه بازی','Skip':'رد کردن',
    'Visual effects':'جلوه‌های بصری','Ultra':'اولترا','Extreme':'اکستریم',
    'Grove Street':'خیابان گروو',
    // The rest of the touch screens: steering popup, layout editor, rotate card, context buttons, motion notes.
    'How do you want to steer?':'چطور می‌خواهی فرمان بدهی؟',
    'Arrows':'دکمه‌های جهت','Tilt':'کج کردن گوشی',
    'Drag the buttons where your thumbs want them.':'دکمه‌ها را به جایی بکشید که انگشتانتان راحت است.',
    'On foot':'پیاده','Driving':'رانندگی','Flying':'پرواز','Reset':'بازنشانی','Done':'تمام',
    'Turn your phone sideways to play':'برای بازی گوشی را افقی بگیرید',
    'Play anyway':'به هر حال بازی کن',
    'Yes':'بله','No':'خیر','Action':'عمل','Mission':'ماموریت',
    'Follow':'دنبال کن','Stay':'بمان','Recruit':'جذب کن','Look back':'نگاه به عقب','Gear':'دنده',
    'Up':'بالا','Down':'پایین','Left':'چپ','Right':'راست','Back':'بازگشت','Select':'انتخاب',
    'Camera view':'نمای دوربین',
  };
  for(const [en,per] of Object.entries(entries))expect(fa.uiByText[en]).toBe(per);
  // Every UI string has Persian in it (the desktop map hint keeps its PgUp/PgDn/Home key names in Latin).
  for(const [en,value] of Object.entries(fa.uiByText))expect(hasPersian(value),en).toBe(true);
  expect(persianUiText('Steering sensitivity')).toBe('حساسیت فرمان');
  expect(persianUiText('Destination')).toBe('مقصد');
  // A string with no entry comes back in English, never blank.
  expect(persianUiText('Something not translated')).toBe('Something not translated');
  // In English mode the English comes back (setPersianEnabled reloads the page, so the
  // browser globals are stubbed for this check and restored after).
  const savedStorage=(globalThis as any).localStorage,savedLocation=(globalThis as any).location;
  const store=new Map<string,string>();
  (globalThis as any).localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);}};
  (globalThis as any).location={reload(){}};
  try{setPersianEnabled(false);expect(persianUiText('Steering sensitivity')).toBe('Steering sensitivity');}finally{
    setPersianEnabled(true);
    if(savedStorage===undefined)delete (globalThis as any).localStorage;else (globalThis as any).localStorage=savedStorage;
    if(savedLocation===undefined)delete (globalThis as any).location;else (globalThis as any).location=savedLocation;
  }
});

test('v2.9: translateElement translates a panel built after initPersian, keeping the gap beside a control',()=>{
  // No DOM in these tests (vitest runs in node), so a minimal stand-in for
  // document.createTreeWalker over the panel's text nodes.
  const nodes=[{textContent:'Steering '},{textContent:'Free aim'},{textContent:'Rustler'},{textContent:'  '}];
  let index=-1;
  const walker={currentNode:undefined as {textContent:string}|undefined,
    nextNode(){index++;if(index<nodes.length){this.currentNode=nodes[index];return nodes[index];}return null;}};
  const savedDocument=(globalThis as any).document,savedNodeFilter=(globalThis as any).NodeFilter;
  (globalThis as any).document={createTreeWalker:()=>walker};
  (globalThis as any).NodeFilter={SHOW_TEXT:4};
  try{
    translateElement({} as Element);
    expect(nodes[0].textContent).toBe('فرمان '); // the gap beside the select is kept
    expect(nodes[1].textContent).toBe('نشانه‌گیری آزاد');
    expect(nodes[2].textContent).toBe('Rustler'); // no entry: left alone
    expect(nodes[3].textContent).toBe('  ');
  }finally{
    if(savedDocument===undefined)delete (globalThis as any).document;else (globalThis as any).document=savedDocument;
    if(savedNodeFilter===undefined)delete (globalThis as any).NodeFilter;else (globalThis as any).NodeFilter=savedNodeFilter;
  }
});

// --- Task 2 (v2.9): the subtitle follows the Persian dub, not the script's English PRINT time ---
/** A runtime whose world says a sample has a Persian dub of `dubMs` (or none), with one thread that just ends. */
function syncRuntime(dubMs:(sample:number)=>number|undefined){
  const bytes=new Uint8Array(160);bytes.set([0x4e],128); // END_THREAD
  const runtime=new ScmRuntime(bytes,{missionAudioDubLengthMs:dubMs} as any);
  runtime.start(128);
  return runtime;
}
function playDub(runtime:ScmRuntime,sample:number,remainingMs:number){
  Object.assign(runtime.game.missionAudio.slots[0],{audioEvent:sample,playing:true,finished:false,remainingMs,loadingStatus:AUDIO_LOADED});
}
test('v2.9: a subtitle ends when its Persian dub ends — and stays up when the dub outlasts the PRINT',()=>{
  // INT1_AP: the script prints it for ~3,798 ms (the English line); the Persian dub speaks 788 ms.
  const runtime=syncRuntime(sample=>sample===20010?788:undefined);
  runtime.game.messages.addMessage2('INT1_AP',3798,0,false,true,1000);
  playDub(runtime,20010,788);
  runtime.process(1500,16);
  const brief=runtime.game.messages.briefs[0]!;
  // The audio has 788-16=772 ms left at nowMs 1500, so the brief ends at 1500+772=2272 — not at 1000+3798=4798.
  expect(brief.visibleTime).toBe(1272);
  expect(brief.createdAt+brief.visibleTime).toBe(2272);
  // A longer Persian dub holds the subtitle past the script's time.
  const longer=syncRuntime(sample=>sample===20011?3000:undefined);
  longer.game.messages.addMessage2('INT1_AA',1000,0,false,true,1000);
  playDub(longer,20011,3000);
  longer.process(1500,16);
  const kept=longer.game.messages.briefs[0]!;
  expect(kept.visibleTime).toBe(3484); // ends at 1500+(3000-16)=4484, past the script's 2000
  // An undubbed line is never touched: the script's own time stands.
  const english=syncRuntime(()=>undefined);
  english.game.messages.addMessage2('INT1_AA',3798,0,false,true,1000);
  playDub(english,20012,3798);
  english.process(1500,16);
  expect(english.game.messages.briefs[0]!.visibleTime).toBe(3798);
});
