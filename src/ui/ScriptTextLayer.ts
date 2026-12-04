import type {ScmIntroRectangle,ScmIntroTextLine,ScmSpriteBinding} from '../engine/ScmMessages';
import {RECT_MONOCOLOR,RECT_TEXT} from '../engine/ScmMessages';
import type {NativeScriptFonts} from './NativeScriptFonts';
import {NativeScriptFontLoader} from './NativeScriptFontLoader';
import type {NativeScriptSprites} from './NativeScriptSprites';
import {scriptTextSuppressed} from './nativeScriptTextTokens';
import {hasPersian} from '../fa/persian';
import {scriptFontLineHeight,scriptFontBackgroundBounds,scriptRasterLayout,scriptFontAdvance} from './nativeScriptFontLayout';
import {scriptWindowHeaderLine} from './nativeScriptWindow';
import {HUD_COLOURS,HUD_COLOUR_BLACK,HUD_COLOUR_CREAM,HUD_COLOUR_DARK_BLUE,HUD_COLOUR_GREEN,HUD_COLOUR_LIGHT_GRAY,HUD_COLOUR_PURPLE,HUD_COLOUR_RED} from './nativeHudColours';
/* CHud::DrawScriptText: the script's DISPLAY_TEXT lines and DRAW_RECT boxes for the frame, in two passes. CHud::Draw
 * draws the ones marked SET_TEXT_DRAW_BEFORE_FADE (and SET_SPRITES_DRAW_BEFORE_FADE) under the screen fade; DoFade
 * covers them; CHud::DrawAfterFade draws the rest over it, which is how INTRO's title cards ("Francis INTL. Airport,
 * Liberty City, 1992.") show on the black screen. Neither pass draws while a STYLE_MIDDLE big message is up, and the
 * user pause stops both.
 *
 * CFont draws a glyph cell 20 x m_fHeight tall and its proportional width x m_fWidth wide, with m_fHeight the line's
 * y scale halved and both stretched from the 640x448 design space to the screen (SCREEN_SCALE_X, SCREEN_SCALE_Y). The
 * PC atlas renderer uses the native glyph masks and proportional advances. A web font is retained while the
 * atlas resource is unavailable; native UV insets, filtering and full token semantics remain unverified.
 * Textured sprites use the packaged PC dictionary bound by LOAD_SPRITE. */
/** CFont's font styles: FONT_GOTHIC, FONT_SUBTITLES, FONT_MENU, FONT_PRICEDOWN. */
const FONTS=['700 {px}px Unifraktur,Georgia,serif','700 {px}px Arial,Helvetica,sans-serif','900 {px}px \'Arial Black\',Arial,sans-serif','400 {px}px Impact,\'Arial Narrow\',sans-serif'];
/** An average glyph's proportional width in CFont's 32-unit cells over the web font's advance per em. */
const WIDTH_RATIO=14/.6;
type Resolve=(key:string,number1:number,number2:number)=>string;
const rgba=(c:readonly number[])=>`rgba(${c[0]},${c[1]},${c[2]},${(c[3]/255).toFixed(3)})`;
/** Whether the self-hosted Vazirmatn Arabic subset (the one Persian glyphs need)
 * is loaded yet. The Pass redraws once this flips, so early subtitles drawn
 * with the Tahoma fallback are re-rendered in Vazirmatn instead of staying
 * stuck in the fallback. Checked with Persian text so the Arabic subset —
 * not just the Latin one — is what counts. */
const vazirmatnReady=()=>{try{return document.fonts?.check('700 20px Vazirmatn','چطوری')&&document.fonts?.check('800 20px Vazirmatn','چطوری')?1:0;}catch{return 0;}};
/* GTAIR v2.7 — Persian script-text renderer, ported from web-gta-persian's
 * drawPersianScriptText (src/i18n/persian.ts). It preserves cursive Persian
 * shaping, the GTA HUD colour tags (~b~ ~y~ ~r~ ~g~ ~s~), and the game's own
 * textEdge/dropShadow, with crisp Vazirmatn sizing that matches the vertical
 * cell instead of squishing the glyphs horizontally. The old renderer only
 * honoured the first colour token, always centred, and used a fixed thin
 * edge; this one lays multi-colour runs out right-to-left so every Persian
 * word stays joined, and respects the line's own alignment and edge. */
const TOKEN_COLOURS:Readonly<Record<string,number>>={r:HUD_COLOUR_RED,g:HUD_COLOUR_GREEN,b:HUD_COLOUR_DARK_BLUE,p:HUD_COLOUR_PURPLE,s:HUD_COLOUR_LIGHT_GRAY,w:HUD_COLOUR_LIGHT_GRAY,y:HUD_COLOUR_CREAM,l:HUD_COLOUR_BLACK};
interface TextRun{text:string;colour:readonly number[];}
function parsePersianParagraphs(raw:string,initialColour:readonly number[]):TextRun[][]{
 const clean=raw.split('\0',1)[0];
 const paragraphs:TextRun[][]=[[]];
 let colour=initialColour,buffer='';
 const flush=()=>{if(buffer){paragraphs[paragraphs.length-1].push({text:buffer,colour});buffer='';}};
 for(let at=0;at<clean.length;){
  if(clean[at]==='~'){
   const end=clean.indexOf('~',at+1);
   if(end<0)break;
   const token=clean[at+1],key=token?.toLowerCase(),id=token==='L'?undefined:TOKEN_COLOURS[key];
   if(id!==undefined){flush();colour=[...HUD_COLOURS[id],colour[3]];}
   else if(key==='h'){flush();colour=[...colour.slice(0,3).map(c=>Math.min(255,Math.trunc(c*1.5))),colour[3]];}
   else if(key==='n'){flush();paragraphs.push([]);}
   at=end+1;continue;
  }
  if(clean[at]==='\n'){flush();paragraphs.push([]);at++;continue;}
  buffer+=clean[at];at++;
 }
 flush();
 return paragraphs;
}
function wrapRuns(ctx:CanvasRenderingContext2D,runs:readonly TextRun[],maxWidthPx:number):TextRun[][]{
 if(!runs.length)return [[]];
 if(!(maxWidthPx>40))return [[...runs]];
 const words:{word:string;spaceAfter:string;colour:readonly number[]}[]=[];
 for(const run of runs){
  const parts=run.text.match(/\S+\s*|\s+/g)??[];
  for(const part of parts){
   const trimmed=part.trimEnd(),space=part.slice(trimmed.length);
   if(!trimmed&&words.length)words[words.length-1].spaceAfter+=space;
   else words.push({word:trimmed,spaceAfter:space,colour:run.colour});
  }
 }
 if(!words.length)return [[]];
 const rows:TextRun[][]=[];
 let current:typeof words=[];
 const mergeWords=(list:typeof words):TextRun[]=>{
  const merged:TextRun[]=[];
  for(let i=0;i<list.length;i++){
   const piece=list[i].word+(i<list.length-1?list[i].spaceAfter||' ':'');
   const last=merged[merged.length-1];
   if(last&&last.colour.every((v,idx)=>v===list[i].colour[idx]))last.text+=piece;
   else merged.push({text:piece,colour:list[i].colour});
  }
  return merged;
 };
 for(const item of words){
  const candidate=[...current,item];
  const candidateText=candidate.map((w,i)=>w.word+(i<candidate.length-1?w.spaceAfter||' ':'')).join('');
  if(current.length>0&&ctx.measureText(candidateText).width>maxWidthPx){rows.push(mergeWords(current));current=[item];}
  else current=candidate;
 }
 if(current.length)rows.push(mergeWords(current));
 return rows;
}
const rgbOpaque=(c:readonly number[])=>`rgb(${c[0]},${c[1]},${c[2]})`;
/* A connected cursive Persian run cannot be outlined with strokeText(): the
 * stroke follows each glyph's own contour, so every cursive join gets a black
 * vertical seam — very visible while an intro card fades (alpha < 255). Instead
 * the run is composited on a scratch canvas as an opaque multi-angle halo
 * silhouette plus an opaque foreground, then blitted once with globalAlpha set
 * to the run's alpha. Same technique as web-gta-persian's drawStyledRun. */
let scratchCanvas:HTMLCanvasElement|undefined;
let scratchCtx:CanvasRenderingContext2D|null|undefined;
const HALO_ANGLES:readonly [number,number][]=Array.from({length:12},(_,i)=>{const a=(i*Math.PI*2)/12;return [Math.cos(a),Math.sin(a)] as [number,number];});
function drawStyledRun(context:CanvasRenderingContext2D,str:string,x:number,y:number,colour:readonly number[],line:ScmIntroTextLine,sx:number,sy:number){
 const alpha=Math.max(0,Math.min(1,(colour[3]??255)/255));
 if(alpha<=.002||!str)return;
 // The game's own edge OR its drop shadow — never both (v2.6's lesson: the
 // double halo swallowed the letterforms). The edge width comes from the
 // line's textEdge, not a fixed fraction of the cell.
 const edgeRadius=line.textEdge>0?Math.max(1.6,line.textEdge*1.15*Math.min(sx,sy)):0;
 const shadowDx=line.dropShadow>0?line.dropShadow*sx:0;
 const shadowDy=line.dropShadow>0?line.dropShadow*sy:0;
 if(typeof document!=='undefined'&&context.canvas){
  scratchCanvas??=document.createElement('canvas');
  scratchCtx??=scratchCanvas.getContext('2d');
 }
 const metrics=context.measureText(str);
 const measuredW=Math.ceil(Math.max(metrics.width,16));
 const pad=Math.ceil(Math.max(edgeRadius,Math.abs(shadowDx),Math.abs(shadowDy))+10);
 const fontMatch=/(\d+(?:\.\d+)?)px/.exec(context.font);
 const fontPx=fontMatch?parseFloat(fontMatch[1]):24;
 const boxW=measuredW+pad*2+16;
 const boxH=Math.ceil(fontPx*1.9)+pad*2;
 if(scratchCanvas&&scratchCtx&&boxW>0&&boxH>0){
  if(scratchCanvas.width<boxW)scratchCanvas.width=Math.max(boxW,512);
  if(scratchCanvas.height<boxH)scratchCanvas.height=Math.max(boxH,128);
  const scratch=scratchCtx;
  scratch.clearRect(0,0,boxW,boxH);
  scratch.font=context.font;
  scratch.textBaseline='top';
  scratch.textAlign=context.textAlign;
  if('direction' in scratch)scratch.direction='rtl';
  if('letterSpacing' in scratch)(scratch as CanvasRenderingContext2D&{letterSpacing?:string}).letterSpacing='0px';
  const align=context.textAlign;
  const localX=align==='center'?boxW/2:align==='right'?boxW-pad:pad;
  const localY=pad;
  const destX=align==='center'?x-boxW/2:align==='right'?x-(boxW-pad):x-pad;
  const destY=y-pad;
  if(edgeRadius>0){
   scratch.fillStyle=rgbOpaque(line.dropShadowColour);
   const inner=edgeRadius*.55;
   for(const [cx,cy] of HALO_ANGLES){
    scratch.fillText(str,localX+cx*edgeRadius,localY+cy*edgeRadius);
    if(edgeRadius>=2.4)scratch.fillText(str,localX+cx*inner,localY+cy*inner);
   }
  }else if(line.dropShadow>0){
   scratch.fillStyle=rgbOpaque(line.dropShadowColour);
   scratch.fillText(str,localX+shadowDx,localY+shadowDy);
  }
  scratch.fillStyle=rgbOpaque(colour);
  scratch.fillText(str,localX,localY);
  const prevAlpha=context.globalAlpha;
  context.globalAlpha=prevAlpha*alpha;
  context.drawImage(scratchCanvas,0,0,boxW,boxH,destX,destY,boxW,boxH);
  context.globalAlpha=prevAlpha;
  return;
 }
 // No DOM scratch canvas (test doubles): fill the halo directly.
 const prevAlpha=context.globalAlpha;
 context.globalAlpha=prevAlpha*alpha;
 if(edgeRadius>0){
  context.fillStyle=rgbOpaque(line.dropShadowColour);
  for(const [cx,cy] of HALO_ANGLES)context.fillText(str,x+cx*edgeRadius,y+cy*edgeRadius);
 }else if(line.dropShadow>0){
  context.fillStyle=rgbOpaque(line.dropShadowColour);
  context.fillText(str,x+shadowDx,y+shadowDy);
 }
 context.fillStyle=rgbOpaque(colour);
 context.fillText(str,x,y);
 context.globalAlpha=prevAlpha;
}
class Pass{
 readonly canvas=document.createElement('canvas');
 private readonly context=this.canvas.getContext('2d');
 private shown:string|undefined='';
 constructor(className:string){this.canvas.className=className;this.canvas.setAttribute('aria-hidden','true');this.canvas.hidden=true;}
 invalidate(){this.shown=undefined;}
 dispose(){this.canvas.remove();this.canvas.width=this.canvas.height=1;}
 draw(lines:readonly {line:ScmIntroTextLine;text:string}[],rectangles:readonly ScmIntroRectangle[],width:number,height:number,ratio:number,fonts?:NativeScriptFonts,sprites?:NativeScriptSprites,headers:readonly string[]=[]){
  const signature=lines.length||rectangles.length?`${width}x${height}@${ratio}|${sprites?.revision??0}|${JSON.stringify(rectangles)}|${JSON.stringify(headers)}|${JSON.stringify(lines)}|vaz:${vazirmatnReady()}`:'';
  if(signature===this.shown)return;
  this.shown=signature;this.canvas.hidden=!signature;
  const context=this.context;if(!signature||!context)return;
  const pixelWidth=Math.max(1,Math.round(width*ratio)),pixelHeight=Math.max(1,Math.round(height*ratio));
  if(this.canvas.width!==pixelWidth||this.canvas.height!==pixelHeight){this.canvas.width=pixelWidth;this.canvas.height=pixelHeight;}
  context.setTransform(ratio,0,0,ratio,0,0);context.clearRect(0,0,width,height);
  const sx=width/640,sy=height/448;
  for(const [index,r] of rectangles.entries()){
   if(sprites?.draw(context,r,sx,sy))continue;
   if(r.type!==RECT_MONOCOLOR&&r.type!==RECT_TEXT)continue;
   // The runtime keeps the corners in the 640x448 design space.
   context.fillStyle=rgba(r.colour);
   context.fillRect(Math.min(r.cornerA.x,r.cornerB.x)*sx,Math.min(r.cornerA.y,r.cornerB.y)*sy,Math.abs(r.cornerB.x-r.cornerA.x)*sx,Math.abs(r.cornerB.y-r.cornerA.y)*sy);
   if(r.type===RECT_TEXT&&headers[index])this.drawText(context,scriptWindowHeaderLine(r),headers[index],sx,sy,fonts);
  }
  for(const {line,text} of lines)this.drawText(context,line,text,sx,sy,fonts);
 }
 private drawText(context:CanvasRenderingContext2D,line:ScmIntroTextLine,text:string,sx:number,sy:number,fonts?:NativeScriptFonts){
   if(scriptTextSuppressed(text))return;
   if(hasPersian(text)){this.drawPersianText(context,line,text,sx,sy);return;}
   if(fonts?.draw(context,line,text,sx,sy))return;
   const cell=10*line.scale.y*sy;if(!(cell>0)||!text)return;
   const stretch=Math.min(3,Math.max(.25,WIDTH_RATIO*line.scale.x*sx/cell));
   context.font=(FONTS[line.fontStyle]??FONTS[1]).replace('{px}',cell.toFixed(2));context.textBaseline='top';
   const y=line.position.y*sy,rows=scriptRasterLayout(text,line);
   if(line.background){const b=scriptFontBackgroundBounds(line,rows.length,sx,sy);context.fillStyle=rgba(line.backgroundColour);context.fillRect(b.left,b.top,b.right-b.left,b.bottom-b.top);}
   rows.forEach((row,i)=>{
    const top=y+i*scriptFontLineHeight(line.scale.y,sy);
    context.save();context.translate(row.x*sx,top);context.scale(stretch,1);context.textAlign='left';
    let pen=0;for(const {character,colour} of row.glyphs){
     const at=pen*sx/stretch;
     if(line.textEdge>0){context.lineJoin='round';context.lineWidth=line.textEdge*2*sx/stretch;context.strokeStyle=rgba(line.dropShadowColour);context.strokeText(character,at,0);}
     else if(line.dropShadow>0){context.fillStyle=rgba(line.dropShadowColour);context.fillText(character,at+line.dropShadow*sx/stretch,line.dropShadow*sy);}
     context.fillStyle=rgba(colour);context.fillText(character,at,0);pen=Math.fround(pen+scriptFontAdvance(character,line));if(character===' ')pen=Math.fround(pen+row.extra);
    }
    context.restore();
   });
 }
 /** GTAIR v2.7: the native bitmap font has no Persian glyphs, so Persian lines are drawn with the browser canvas +
  * Vazirmatn, which shapes Arabic script and lays it out right-to-left. Ported from web-gta-persian's
  * drawPersianScriptText: crisp Vazirmatn sizing matching the vertical cell (baseHeight*0.86, clamped 12-46),
  * weight 800 for the gothic/subtitle styles, the game's own textEdge for the outline, full HUD colour-token
  * support with multi-colour RTL runs, and word wrapping that keeps Persian words joined. */
 private drawPersianText(context:CanvasRenderingContext2D,line:ScmIntroTextLine,text:string,sx:number,sy:number){
  if(scriptTextSuppressed(text))return;
  const baseHeight=scriptFontLineHeight(line.scale.y,sy);
  if(!(baseHeight>0))return;
  // Crisp Vazirmatn sizing matching GTA SA's vertical cell without horizontal squishing.
  const fontPx=Math.max(12,Math.min(46,baseHeight*0.86));
  const weight=line.fontStyle===0||line.fontStyle===2?800:700;
  context.save();
  context.font=`${weight} ${fontPx.toFixed(2)}px Vazirmatn, Tahoma, Arial, sans-serif`;
  context.textBaseline='top';
  if('direction' in context)context.direction='rtl';
  if('letterSpacing' in context)(context as CanvasRenderingContext2D&{letterSpacing?:string}).letterSpacing='0px';
  const maxDesignWidth=line.centred?(line.centreSize>0?line.centreSize:560):line.rightJustify?Math.max(160,line.position.x-24):Math.max(160,(line.wrapX>line.position.x?line.wrapX:608)-line.position.x);
  const maxWidthPx=Math.max(120,maxDesignWidth*sx);
  const paragraphs=parsePersianParagraphs(text,line.colour);
  const wrappedRows:TextRun[][]=[];
  for(const p of paragraphs)for(const r of wrapRuns(context,p,maxWidthPx))wrappedRows.push(r);
  const lineAdvance=Math.max(baseHeight*1.12,fontPx*1.38);
  const y=line.position.y*sy;
  if(line.background){
   const b=scriptFontBackgroundBounds(line,wrappedRows.length,sx,sy);
   const bottom=Math.max(b.bottom,y+wrappedRows.length*lineAdvance+6*sy);
   context.fillStyle=rgba(line.backgroundColour);
   context.fillRect(b.left,b.top,b.right-b.left,bottom-b.top);
  }
  for(let i=0;i<wrappedRows.length;i++){
   const runs=wrappedRows[i];
   if(!runs.length)continue;
   const top=y+i*lineAdvance;
   if(runs.length===1){
    const only=runs[0];
    let anchorX=line.position.x*sx;
    if(line.centred)context.textAlign='center';
    else if(line.rightJustify)context.textAlign='right';
    else{
     // Left-aligned GTA script boxes (like top-left help / window text): align right edge inside box for RTL.
     const boxRight=(line.wrapX>line.position.x&&line.wrapX<=640?line.wrapX:Math.min(616,line.position.x+maxDesignWidth))*sx;
     context.textAlign='right';anchorX=boxRight;
    }
    drawStyledRun(context,only.text,anchorX,top,only.colour,line,sx,sy);
   }else{
    // Multi-colour RTL runs: measure each connected run and lay out from right to left so every Persian word stays joined.
    context.textAlign='right';
    const widths=runs.map(r=>context.measureText(r.text).width);
    const totalWidth=widths.reduce((a,b)=>a+b,0);
    let rightEdge:number;
    if(line.centred)rightEdge=line.position.x*sx+totalWidth/2;
    else if(line.rightJustify)rightEdge=line.position.x*sx;
    else rightEdge=(line.wrapX>line.position.x&&line.wrapX<=640?line.wrapX:Math.min(616,line.position.x+maxDesignWidth))*sx;
    let cursorRight=rightEdge;
    for(let rIdx=0;rIdx<runs.length;rIdx++){drawStyledRun(context,runs[rIdx].text,cursorRight,top,runs[rIdx].colour,line,sx,sy);cursorRight-=widths[rIdx];}
   }
  }
  context.restore();
 }
}
export class ScriptTextLayer{
 private fonts?:NativeScriptFonts;
 private fontLoader?:NativeScriptFontLoader;private disposed=false;
 private sprites?:NativeScriptSprites;
 get spritesReady(){return !!this.sprites;}
 get spriteState(){return this.sprites?.state();}
 setSprites(sprites:NativeScriptSprites){if(this.sprites!==sprites)this.sprites?.dispose();this.sprites=sprites;this.before.invalidate();this.after.invalidate();}
 get nativeFontsReady(){return !!this.fonts;}
 get fontState(){return this.fontLoader?.state()??{pending:false,retrying:false,error:null};}
 /** The layer cancels retries on replacement/teardown; fallback text remains until the atlas arrives. */
 loadFonts(load:()=>Promise<NativeScriptFonts>){if(this.disposed)return;this.fontLoader?.dispose();this.fontLoader=new NativeScriptFontLoader(load,fonts=>this.installFonts(fonts));}
 setFonts(fonts:NativeScriptFonts){this.fontLoader?.dispose();this.fontLoader=undefined;this.installFonts(fonts);}
 private installFonts(fonts:NativeScriptFonts){if(this.disposed){fonts.dispose();return;}if(this.fonts!==fonts)this.fonts?.dispose();this.fonts=fonts;this.before.invalidate();this.after.invalidate();}
 private readonly before=new Pass('script-text before-fade');
 private readonly after=new Pass('script-text after-fade');
 /** `beforeFade` goes where CHud::Draw's layer is (under the fade), the other over it. */
 constructor(beforeFade:HTMLElement,afterFade:HTMLElement){beforeFade.before(this.before.canvas);afterFade.after(this.after.canvas);}
 /** Once a frame: the lines and boxes the scripts left this frame, or none to clear both passes. */
 draw(frame:{lines:readonly ScmIntroTextLine[];count:number;rectangles:readonly ScmIntroRectangle[];rectangleCount:number;sprites?:readonly (ScmSpriteBinding|undefined)[]}|undefined,resolve:Resolve,width:number,height:number,ratio=1){
  if(frame?.sprites)this.sprites?.setBindings(frame.sprites);
  for(const [pass,beforeFade] of [[this.before,true],[this.after,false]] as const){
   const lines=frame?frame.lines.slice(0,frame.count).filter(l=>l.key&&l.drawBeforeFade===beforeFade).map(line=>({line,text:resolve(line.key,line.number1,line.number2)})):[];
   const rectangles=frame?frame.rectangles.slice(0,frame.rectangleCount).filter(r=>r.drawBeforeFade===beforeFade):[];
   const headers=rectangles.map(r=>r.type===RECT_TEXT&&r.header?resolve(r.header,-1,-1):'');
   pass.draw(lines,rectangles,width,height,ratio,this.fonts,this.sprites,headers);
  }
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.fontLoader?.dispose();this.fontLoader=undefined;this.before.dispose();this.after.dispose();this.fonts?.dispose();this.fonts=undefined;this.sprites?.dispose();this.sprites=undefined;}
}
