import {block,W} from '../review/kit.js';
import {caps} from '../review/endcap-data.js';
export const EW=121.92, SH=26.4;
export const signs=[['Winter Warmers','Cozy treats','Flyer<br>deals'],['Winter Pantry','Cook tonight','Save<br>20%']];
// k px/cm; opts: tags, chips, hero, gap, base
export function endcaps(k,o={}){
 return caps.map((c,ci)=>`<div class="gunit" style="position:relative"><div class="gsign" style="width:${EW*k+32}px"><span class="s">${signs[ci][1]}</span><span class="t">${signs[ci][0]}</span>${o.roundel!==false?`<div class="groundel">${signs[ci][2]}</div>`:''}</div>
 <div class="gfix" style="width:${EW*k+32}px">${c.shelves.map((row,ri)=>{
  const items=row.map(it=>{if(it[0]==='GAP')return o.gap?`<div class="ggap">Gap · fill<br>to 95%</div>`:'';const [id,n,s]=it;return `<span style="position:relative">${block(id,n,k,s)}${o.chips?`<span class="gfc" style="left:2px">×${n}</span>`:''}</span>`}).join('');
  const tags=o.tags?row.filter(i=>i[0]!=='GAP').map(([id,n,s,pr,ad])=>`<div class="gtag ${ad?'fl':''}" style="width:${W(id,n,k)}px">${ad?'<i>FLYER</i>':''}${pr}</div>`).join(''):'';
  return `<div class="gshelf ${o.hero&&(ri==2||ri==3)?'ghero':''}" style="height:${(SH+3)*k}px">${items}${o.tags?`<div class="tags">${tags}</div>`:''}</div>`}).join('')}
 <div class="gbase">${o.base?c.base.map(b=>`<div class="gcase">${b}</div>`).join(''):''}</div></div>${o.lbl!==false?`<div style="text-align:center;font-size:12px;color:var(--mut);margin-top:6px">Endcap ${ci+1}</div>`:''}</div>`).join(`<div style="width:${o.gapPx||40}px"></div>`);
}
