export const P = {};
export async function load(){
  const [n, ph] = await Promise.all([fetch('../data/names.json').then(r=>r.json()), fetch('../data/photos.json').then(r=>r.json())]);
  for (const [id,[name,brand,w,h]] of Object.entries(n)) P[id] = {id,name,brand,w:+w||10,h:+h||20,src:ph[id]||''};
}
// one facing block: n facings, k = px per cm, stack = units high
export function block(id, n, k, stack=1){
  const p=P[id]; const w=p.w*k, h=p.h*k;
  const col=`<span style="display:flex;flex-direction:column-reverse">${`<img class="p" src="${p.src}" style="width:${w}px;height:${h}px">`.repeat(stack)}</span>`;
  return `<span class="blk" data-id="${id}" style="display:inline-flex;align-items:flex-end">${col.repeat(n)}</span>`;
}
export const W = (id,n,k)=>P[id].w*n*k;
export const done = () => { document.body.dataset.ready = '1'; };
