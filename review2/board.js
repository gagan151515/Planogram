import {done} from '../review/kit.js';
const REF={D1:'02 06',D2:'02 06',D3:'02 06',D4:'02 06',D5:'06',D6:'02',D7:'06',D8:'06',D9:'02 05 11',D10:'06',D11:'02',D12:'02 06',D13:'06',D14:'02 06',D15:'02 06',D16:'06',D17:'03 07',D18:'03 07',D19:'07 08 10 11',D20:'05 11',D21:'05 11',D22:'05 11',D23:'05 11',D24:'04',C1:'04 09',C2:'07 08 09 10',C3:'03 06 07 09',C4:'07',C5:'03 07 08 09',C6:'03 06 07 09',C7:'03 07 08',C8:'09 10',C9:'10',C10:'04 09',C11:'04 09',C12:'04 09',C13:'04 05 11',C14:'08 09',C15:'10',C16:'',C17:'06',C18:'',C19:'',C20:'02 04 09 10',C21:'03 07 08',C22:'04 09',C23:'',C24:'08'};
export function board(title, sub, color, pre, items){
  const K={add:['add','ADD'],chg:['chg','CHANGE'],rem:['rem','REMOVE']};
  const A={Endcap:'#8a2a2a',Aisle:'#5b7f4c',App:'#4d6766',Stores:'#1f3a5a',Money:'#8a5f12'};
  document.body.innerHTML=`<div class="ribbon" style="background:${color}"><b>${title}</b><span>${sub}</span><span class="tagx">${items.filter(i=>i[1]=='add').length} add · ${items.filter(i=>i[1]=='chg').length} change · ${items.filter(i=>i[1]=='rem').length} remove</span></div>
  <div style="position:absolute;left:28px;right:28px;top:76px;bottom:24px;display:grid;grid-template-columns:repeat(6,1fr);grid-template-rows:repeat(4,1fr);gap:12px">
  ${items.map(([area,k,t,d],i)=>`<div class="card" style="padding:14px 16px;border-radius:16px;display:flex;flex-direction:column;gap:7px;border-top:4px solid ${A[area]}">
    <div style="display:flex;align-items:center;gap:8px"><span class="pin ${pre=='C'?'c':''}" style="position:static;width:30px;height:30px;font-size:11px;box-shadow:none">${pre}${i+1}</span><span class="chip ${K[k][0]}">${K[k][1]}</span><span style="margin-left:auto;font-size:11px;font-weight:600;color:${A[area]};text-transform:uppercase;letter-spacing:.06em">${area}</span></div>
    <div style="font-weight:700;font-size:17px;line-height:1.25">${t}</div><div style="font-size:14px;line-height:1.42;color:#5b4f49">${d}</div>${REF[pre+(i+1)]?`<div class="mono" style="margin-top:auto;font-size:11px;color:var(--mut)">See picture ${REF[pre+(i+1)].split(' ').join(' · ')}</div>`:''}</div>`).join('')}</div>`;
  done();
}
