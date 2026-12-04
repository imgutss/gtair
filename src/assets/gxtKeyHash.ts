/* CKeyGen (gta-reversed): the JAM CRC of the upper-cased key — a CRC-32 without its final
 * inversion. Kept in its own module so both the GXT reader and the Persian dictionary can
 * hash a key without a circular import (gxt.ts already imports persianTextFor from fa/persian). */
const CRC_TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^c>>>1:c>>>1;t[n]=c>>>0;}return t;})();
/** CKeyGen::GetUppercaseKey: the JAM CRC of the key in upper case. */
export function gxtKeyHash(key:string){
 let c=0xffffffff;
 for(const ch of key.toUpperCase())c=CRC_TABLE[(c^ch.charCodeAt(0))&255]^c>>>8;
 return c>>>0;
}
