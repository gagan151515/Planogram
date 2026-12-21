import {block} from './kit.js';
import {caps} from './endcap-data.js';
// small endcap render, both caps
export function mini(k, signH=22, titles=null, sh=0){
  const EW=121.92,SH=26.4;
  return `<div style="display:flex;gap:${6*k}px;align-items:flex-start">${caps.map(c=>`<div><div style="height:${signH}px;background:#8a2a2a;color:#fff;font:${signH*.55}px Gloock;display:grid;place-items:center;border-radius:4px 4px 0 0;width:${EW*k+8}px">${titles?titles[caps.indexOf(c)]:c.sign}</div><div style="background:#3d3633;padding:0 4px;width:${EW*k+8}px">${c.shelves.map((r0,ri)=>c.shelves[(ri+sh)%7]).map(row=>`<div style="height:${(SH+4)*k}px;display:flex;align-items:flex-end;overflow:hidden;border-bottom:${Math.max(2,4*k)}px solid #d8d2c8;background:#2e2826">${row.filter(i=>i[0]!=='GAP').map(([id,n,s])=>block(id,n,k,s)).join('')}</div>`).join('')}<div style="height:${18*k}px;background:#c8a67a"></div></div></div>`).join('')}</div>`;
}
