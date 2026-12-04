import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {serviceWorkerSource} from '../scripts/serviceWorker.mjs';

test('v2.9.3: the repo is in GTAIR / imgutss name — package identity',()=>{
 const pkg=JSON.parse(readFileSync('package.json','utf8'));
 expect(pkg.name).toBe('gtair');
 expect(pkg.author).toBe('imgutss');
 expect(pkg.repository.url).toBe('https://github.com/imgutss/gtair.git');
});

test('v2.9.3: no other person or old project name in the README',()=>{
 const readme=readFileSync('README.md','utf8');
 expect(readme).not.toMatch(/sir-?teo/i);
 expect(readme).not.toContain('web-gta-persian');
 expect(readme).not.toContain('web-san-andreas');
 // The only web-gta left is GTAIR's own live URL (badges + play link).
 const withoutLiveUrl=readme.replaceAll('web-gta-fa','').replaceAll('web--gta--fa','');
 expect(withoutLiveUrl).not.toMatch(/web-gta/i);
 expect(readme).toContain('imgutss');
});

test('v2.9.3: dev scripts point at GTAIR, not the old project',()=>{
 expect(readFileSync('.claude/launch.json','utf8')).toContain('"name": "gtair"');
 const verify=readFileSync('scripts/verify-world-content.mjs','utf8');
 expect(verify).not.toMatch(/sir-?teo/i);
 expect(verify).toContain('https://web-gta-fa.vercel.app/play/world/');
 for(const file of ['scripts/verify-pages.mjs','scripts/verify-world-pages.mjs']){
  const source=readFileSync(file,'utf8');
  expect(source).not.toContain('/web-gta/');
  expect(source).toContain('/gtair/');
 }
});

test('v2.9.3: the save key and cache names stay put on purpose (existing saves/caches)',()=>{
 // Renaming these would orphan every existing player's save and cached world
 // data, so they are functional identifiers, not attribution — pinned here so a
 // future cleanup does not break them.
 expect(readFileSync('src/simulation/Progression.ts','utf8')).toContain("const KEY='web-gta.progress.v1';");
 expect(readFileSync('src/assets/staticWorldArchive.ts','utf8')).toContain("export const WORLD_CACHE='web-gta-world-v1';");
 const source=serviceWorkerSource(['index.html']);
 expect(source).toContain("CACHE='web-gta-shell-");
 expect(source).toContain("PLAY_CACHE='web-gta-play-v1'");
});
