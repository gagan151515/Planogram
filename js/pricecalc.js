// The sums of the price check: every store price turned into LFM's own basis (or $/lb), the gap and the flag. No page, no saving.
// The same code as the first price check page, so both show the same figures.
const ST=[['ss','Superstore'],['wm','Walmart'],['tt','T&T'],['ps','PriceSmart'],['so','Save-On-Foods']];
// The branch each price is read at (its store number is in supabase/functions/price-check)
const BRANCH={ss:'Pitt Meadows',wm:'Port Coquitlam',tt:'Richmond (Lansdowne)',ps:'Richmond (Ackroyd)',so:'Maple Ridge (West)'};
const U={lb:['w',453.592],kg:['w',1000],g:['w',1],oz:['w',28.3495],each:['c',1],ct:['c',1],pack:['c',1],bunch:['c',1],ml:['v',1],L:['v',1000]};
function comp(it,s){
  if(!s||s.price==null||!s.size||!s.unit)return null;
  const a=U[s.unit],b=U[it.unit];if(!a||!b)return null;
  if(a[0]===b[0])return s.price/(s.size*a[1])*(it.size*b[1]);
  if(b[0]==='w'&&a[0]==='c'&&it.estLb)return s.price/(s.size*it.estLb*453.592)*(it.size*b[1]);
  if(b[0]==='c'&&a[0]==='w'&&it.estLb)return s.price/(s.size*a[1])*(it.estLb*453.592);
  return null;
}
function calc(it){
  const c={};let lo=null,at='';
  for(const[k,n]of ST){const v=comp(it,it.stores?.[k]);c[k]=v;if(v!=null&&(lo==null||v<lo-1e-9)){lo=v;at=n}}
  let flag,gap=null;
  if(it.ours==null)flag='No LFM price';else if(lo==null)flag='Not found';
  else{gap=(it.ours-lo)/lo;flag=Math.abs(it.ours-lo)<=0.004?'Tied':it.ours<lo?'Cheapest':'Undercut'}
  return{c,lo,at,gap,flag};
}
const m=v=>v==null?'':'$'+v.toFixed(2);
// Per lb switch. Only changes what is shown: saved prices, checks and the Excel file keep LFM's basis.
const LB=453.592,GW={lb:LB,kg:1000,g:1,oz:28.3495},n=v=>String(+(+v).toFixed(3));
// One price to $/lb. kind: exact, est (needs an average weight) or need (no weight known)
function toLb(price,size,unit,listed,avg,mine){
  if(GW[unit]){const v=price/(size*GW[unit])*LB;
    return{kind:'exact',v,how:unit==='lb'&&size===1?'already per lb':unit==='kg'?`${size===1?m(price):m(price/size)} per kg ÷ 2.2046`:unit==='g'&&size===100?`${m(price)} per 100 g × 4.536`:`${m(price)} ÷ ${n(size*GW[unit]/LB)} lb`}}
  const t=String(listed||'').split(/,?\s*was\b/i)[0];
  let r=t.match(/(\$?)\s*([\d.]+)\s*(¢?)\s*\/\s*(?:1\s*)?(lb|kg|100\s*g)\b/i);
  if(r&&(r[1]||r[3])){const p=+r[2]/(r[3]?100:1),u=r[4].toLowerCase().replace(/\s/g,'');const v=u==='lb'?p:u==='kg'?p/1000*LB:p/100*LB;
    return{kind:'exact',v,how:u==='lb'?'per lb price on the page':u==='kg'?`${m(p)} per kg ÷ 2.2046`:`${m(p)} per 100 g × 4.536`}}
  r=t.match(/([\d.]+)\s*[-–]\s*([\d.]+)\s*(kg|g|lb|oz)\b/i);
  if(r){const w=(+r[1]+ +r[2])/2*GW[r[3].toLowerCase()]/LB;return{kind:'est',v:price/w,how:`${m(price)} ÷ about ${n(w)} lb`}}
  r=t.match(/(?:^|[^\d.$])(\d+(?:\.\d+)?)\s*(kg|g|lb|oz)\b/i);
  if(r){const w=+r[1]*GW[r[2].toLowerCase()]/LB;return{kind:'exact',v:price/w,how:`${m(price)} ÷ ${n(w)} lb pack`}}
  if(avg&&unit!=='pack'||mine){const w=avg*size;return{kind:'est',v:price/w,how:`${m(price)} ÷ about ${n(w)} lb`}}
  return{kind:'need'};
}
function calcLb(it){
  const o=calc(it),avg=it.lbOne||it.estLb,mine=!!it.lbOne,x={},c={};let need=false,lo=null,at='';
  const u=it.ours==null?null:toLb(it.ours,it.size,it.unit,it.name,avg,mine);
  for(const[k,nm]of ST){const s=it.stores?.[k];c[k]=null;if(!s||s.price==null||!s.size||!s.unit)continue;
    x[k]=toLb(s.price,s.size,s.unit,s.listed,avg,mine);if(x[k].kind==='need'){need=true;continue}
    c[k]=x[k].v;if(lo==null||c[k]<lo-1e-9){lo=c[k];at=nm}}
  // Without a weight for our own price, or for any store price, the row stays on its usual basis.
  if(u?.kind==='need'||(lo==null&&(need||u)))return{...o,o,raw:u?.kind==='need'||need,need:need||u?.kind==='need'};
  let flag=o.flag,gap=null;
  if(u&&lo!=null){gap=(u.v-lo)/lo;flag=Math.abs(u.v-lo)<=0.004?'Tied':u.v<lo?'Cheapest':'Undercut'}
  return{c,lo,at,gap,flag,o,x,u,need};
}
// Whether $/lb shows another figure than LFM's own unit does, for at least one store
function converted(it){const a=calc(it),b=calcLb(it);return!b.raw&&ST.some(([k])=>b.c[k]!=null&&m(b.c[k])!==m(a.c[k]))}
// The unit of a price as calc shows it, which is LFM's own. Of a store's price: est. when an average weight stands
// between the two, and unsure when one of them is a pack and nothing says how many are in it
function per(it,s){
  const own=it.unit==='each'&&it.size===1?' each':`/${it.size===1?'':it.size+' '}${it.unit}`;
  if(!s||s.unit===it.unit)return own;
  return U[s.unit][0]!==U[it.unit][0]?own+' est.':U[it.unit][0]==='c'&&(s.unit==='pack'||it.unit==='pack')?' unit unsure':own;
}
const near=s=>!!s?.note&&(s.near??(!s.at||/closest/i.test(s.note)));

export { ST, BRANCH, U, comp, calc, calcLb, m, near, per, converted };
