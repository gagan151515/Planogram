import {done} from '../review/kit.js';
// cfg: {title, sub, img, pins:[[id,x,y,kind,text]], note}
export function annot(c){
  const S=1080/1440;
  const kinds={add:['add','ADD'],chg:['chg','CHANGE'],rem:['rem','REMOVE']};
  document.body.innerHTML=`<div class="ribbon"><b>${c.title}</b><span>${c.sub}</span><span class="tagx">Live site today (Dec 21) · annotated</span></div>
  <div style="position:absolute;left:28px;top:80px;width:1080px;height:675px;border-radius:14px;overflow:hidden;box-shadow:var(--shadow)"><img src="${c.img}" style="width:1080px;height:675px;display:block"></div>
  ${c.pins.map(([id,x,y])=>`<div class="pin${id[0]=='C'?' c':''}" style="left:${28+x*S-15}px;top:${80+y*S-15}px">${id}</div>`).join('')}
  <div class="card" style="position:absolute;left:1128px;top:80px;width:444px;height:896px;padding:20px 22px;overflow:hidden">
   <div style="font-family:Gloock;font-size:24px;margin-bottom:4px">What to fix here</div><div class="mut" style="font-size:12.5px;margin-bottom:8px">Red = designer · Blue = CEO · numbers match the round 2 boards</div>
   ${c.pins.map(([id,x,y,k,t])=>`<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--soft);font-size:13.5px;line-height:1.35"><span class="pin${id[0]=='C'?' c':''}" style="position:static;flex:none;width:28px;height:28px;font-size:11px;box-shadow:none">${id}</span><span><span class="chip ${kinds[k][0]}">${kinds[k][1]}</span> ${t}</span></div>`).join('')}
  </div>
  <div style="position:absolute;left:28px;top:772px;width:1080px;height:204px;display:flex;gap:14px">${c.boxes.map(([h,t,col])=>`<div class="card" style="flex:1;padding:16px 18px;border-top:5px solid ${col}"><div style="font-weight:700;font-size:18px;margin-bottom:8px;font-family:Gloock;font-weight:400;font-size:24px">${h}</div><div style="font-size:16px;line-height:1.5;color:#4b3f3a">${t}</div></div>`).join('')}</div>`;
  done();
}
