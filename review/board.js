import {done} from './kit.js';
const REF={D1:'03 04 05',D2:'03 04',D3:'03 04',D4:'03 04 05',D5:'04',D6:'04',D7:'03 04',D8:'04',D9:'04',D10:'04 05',D11:'02 03',D12:'02 06',D13:'02 06',D14:'02 06',D15:'02 06 08',D16:'02 06',D17:'02 06',D18:'06',D19:'02 06',D20:'',D21:'01',D22:'01',D23:'01',D24:'06',
C1:'01 07',C2:'05 07 08',C3:'07 09',C4:'07',C5:'03 04',C6:'04',C7:'04',C8:'08',C9:'03 04 07 09',C10:'07 08',C11:'09',C12:'05 08',C13:'07 09',C14:'04 08',C15:'03 04 07',C16:'06 07',C17:'01 04 07',C18:'01 07',C19:'01',C20:'01 07',C21:'07',C22:'08',C23:'04',C24:''};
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
