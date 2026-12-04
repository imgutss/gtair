import {expect,test} from 'vitest';
import {existsSync,readFileSync,statSync} from 'node:fs';

const SHOTS=['grove-street-night.jpg','cutscene-interior.jpg','big-smoke.jpg','tenpenny-sunset.jpg'];

test('v2.9.4: README.md is English-first with a Persian toggle',()=>{
 const readme=readFileSync('README.md','utf8');
 expect(readme).toContain('[فارسی](README.fa.md)');
 expect(readme).toContain('## Screenshots');
 expect(readme).toContain('## About');
 expect(readme).not.toContain('## درباره پروژه');
 expect(readme).not.toContain('## نمایی از بازی');
 expect(readme).toContain('version-2.9.3');
 expect(readme).toContain('https://web-gta-fa.vercel.app');
});

test('v2.9.4: README.fa.md is the Persian mirror with an English toggle',()=>{
 const fa=readFileSync('README.fa.md','utf8');
 expect(fa).toContain('[English](README.md)');
 expect(fa).toContain('## درباره پروژه');
 expect(fa).toContain('## نمایی از بازی');
 expect(fa).not.toContain('## About');
 expect(fa).not.toContain('## Screenshots');
 expect(fa).toContain('version-2.9.3');
 expect(fa).toContain('https://web-gta-fa.vercel.app');
});

test('v2.9.4: both READMEs showcase the same four screenshots',()=>{
 for(const file of SHOTS){
  const path=`docs/screenshots/${file}`;
  expect(existsSync(path),`${path} exists`).toBe(true);
  expect(statSync(path).size).toBeGreaterThan(10000);
  // JPEG magic bytes — the two files the phone saved as .png were JPEG data.
  const head=readFileSync(path).subarray(0,3);
  expect([...head]).toEqual([0xff,0xd8,0xff]);
  expect(readFileSync('README.md','utf8')).toContain(`docs/screenshots/${file}`);
  expect(readFileSync('README.fa.md','utf8')).toContain(`docs/screenshots/${file}`);
 }
});

test('v2.9.4: neither README reintroduces another person or the old project',()=>{
 for(const file of ['README.md','README.fa.md']){
  const text=readFileSync(file,'utf8');
  expect(text).not.toMatch(/sir-?teo/i);
  expect(text).not.toContain('web-gta-persian');
  expect(text).not.toContain('web-san-andreas');
  const withoutLiveUrl=text.replaceAll('web-gta-fa','').replaceAll('web--gta--fa','');
  expect(withoutLiveUrl).not.toMatch(/web-gta/i);
  expect(text).toContain('imgutss');
 }
});
