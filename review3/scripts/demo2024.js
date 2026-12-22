// D20 (whole aisle + mini-map) and D24 (no dotted background) demos: page changes in the browser only.
const { chromium } = require('playwright');
const ec = require('/tmp/seed/ec.json');
const ANN = `.ann{position:fixed;z-index:60;background:#1f3a5a;color:#fff;border-radius:12px;padding:8px 12px;font-size:13px;max-width:300px;box-shadow:0 8px 20px rgba(0,0,0,.2)}.ann b{color:#ffd9a0}`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  // ---------- D24 on the endcap screen ----------
  await p.goto('http://localhost:8855/#/endcap'); await p.waitForTimeout(1200);
  await p.evaluate(ec => { const k = 'planogram.v1'; const s = JSON.parse(localStorage.getItem(k)); s.endcap = Object.assign(s.endcap, ec); localStorage.setItem(k, JSON.stringify(s)); }, ec);
  await p.goto('about:blank'); await p.goto('http://localhost:8855/#/endcap'); await p.waitForTimeout(2500);
  await p.screenshot({ path: '/tmp/shots4/d24-before-endcap.png' });
  await p.addStyleTag({ content: `body{background-image:none!important;background-color:#F3EFE8!important}.ec-stage{background:#ECE7DE!important}` + ANN });
  await p.evaluate(() => document.body.insertAdjacentHTML('beforeend', `<div class="ann" style="left:40px;bottom:30px"><b>D24</b> Plain warm page, no dots. The endcap is the only pattern on screen, so the shelves stand out.</div>`));
  await p.waitForTimeout(300);
  await p.screenshot({ path: '/tmp/shots4/d24-after-endcap.png' });
  await p.goto('about:blank'); await p.goto('http://localhost:8855/#/'); await p.waitForTimeout(2000);
  await p.screenshot({ path: '/tmp/shots4/d24-before-home.png' });
  await p.addStyleTag({ content: `body{background-image:none!important;background-color:#F3EFE8!important}` });
  await p.waitForTimeout(300);
  await p.screenshot({ path: '/tmp/shots4/d24-after-home.png' });

  // ---------- D20 on an aisle (D21 bands branch copy) ----------
  await p.goto('http://localhost:8866/#/'); await p.waitForTimeout(1200);
  await p.evaluate(() => { const k = 'planogram.v1'; const S = JSON.parse(localStorage.getItem(k)); const A = S.stores[0].aisles[0].sides.A;
    const sets = [[['c73',4],['c74',4],['c75',4],['c77',3]],[['c85',5],['c79',4],['c80',4]],[['c87',5],['c83',4],['c84',4]],[['c88',4],['c89',4],['c90',4],['c96',3]],[['c109',8],['c110',8],['c94',4]]];
    const sets2 = [[['c129',10],['c130',10],['c128',10]],[['c136',8],['c137',8],['c139',8]],[['c147',10],['c148',10],['c126',10]],[['c140',10],['c141',10],['c142',10]],[['c144',6],['c145',6],['c143',8]]];
    A[1].shelves.forEach((sh,i)=> sh.blocks = sets[i%5].map(([id,f])=>({id,f})));
    A[2].shelves.forEach((sh,i)=> sh.blocks = sets2[i%5].map(([id,f])=>({id,f})));
    localStorage.setItem(k, JSON.stringify(S)); });
  await p.goto('about:blank'); await p.goto('http://localhost:8866/#/store/s1/aisle/1/A'); await p.waitForTimeout(2500);
  await p.screenshot({ path: '/tmp/shots4/d20-before.png' });
  await p.addStyleTag({ content: ANN + `
    .mm{display:flex;align-items:center;gap:12px;margin:0 0 10px}
    .mm .seg2{display:flex;gap:3px;position:relative;width:420px;height:34px;padding:3px;background:#F4EFE8;border-radius:10px}
    .mm .seg2 span{flex:1;border-radius:6px;font-size:10.5px;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600}
    .mm .vp{position:absolute;top:0;bottom:0;border:2.5px solid #8A2A2A;border-radius:10px;box-shadow:0 0 0 999px rgba(255,255,255,0)}
    .mm .tg{display:flex;background:#F4EFE8;border-radius:99px;padding:3px}.mm .tg span{padding:6px 14px;border-radius:99px;font-size:13px}.mm .tg .on{background:#8A2A2A;color:#fff}
    .mm small{color:#7a6f66;font-size:12px}` });
  const mm = (whole, vpL, vpW) => `<div class="mm"><div class="tg"><span class="${whole ? 'on' : ''}">Whole aisle</span><span class="${whole ? '' : 'on'}">Close up</span></div><div class="seg2"><span style="background:#C9A227">1 · Pasta / oils</span><span style="background:#C46A2B">2 · Snacks</span><span style="background:#3F7C93">3 · Drinks</span><div class="vp" style="left:${vpL}%;width:${vpW}%"></div></div><small>${whole ? 'All 3 sections (9.1 m) on one screen' : 'Drag the red box to move along the aisle'}</small></div>`;
  // Close-up with mini-map
  await p.evaluate(h => { document.querySelector('.secs').insertAdjacentHTML('beforebegin', h); }, mm(false, 0, 40));
  await p.evaluate(() => document.body.insertAdjacentHTML('beforeend', `<div class="ann" style="right:60px;top:600px"><b>D20</b> A mini-map shows where you are in the aisle. Click a section or drag the red box to jump there.</div>`));
  await p.waitForTimeout(300);
  await p.screenshot({ path: '/tmp/shots4/d20-closeup-minimap.png' });
  // Whole aisle
  await p.evaluate(h => { document.querySelector('.mm').outerHTML = h; document.querySelectorAll('.ann').forEach(a => a.remove());
    document.querySelectorAll('.sec').forEach(s => { s.style.flex = '1 1 0'; s.style.minWidth = '0'; });
    const secs = document.querySelector('.secs'); secs.style.overflowX = 'hidden';
    document.body.insertAdjacentHTML('beforeend', `<div class="ann" style="right:60px;top:600px"><b>D20</b> "Whole aisle" fits every section on one screen, like walking past it. Click any section to zoom in.</div>`);
  }, mm(true, 0, 100));
  await p.waitForTimeout(600);
  await p.screenshot({ path: '/tmp/shots4/d20-whole-aisle.png' });
  await b.close();
})();
