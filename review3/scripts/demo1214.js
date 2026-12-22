// D12 + D14 demo: changes the page in the browser only (nothing saved to the app's code).
const { chromium } = require('playwright');
const ec = require('/tmp/seed/ec.json');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const port = 8855;
  await p.goto(`http://localhost:${port}/#/endcap`); await p.waitForTimeout(1200);
  await p.evaluate(ec => { const k = 'planogram.v1'; const s = JSON.parse(localStorage.getItem(k)); s.endcap = Object.assign(s.endcap, ec); localStorage.setItem(k, JSON.stringify(s)); }, ec);
  await p.goto('about:blank'); await p.goto(`http://localhost:${port}/#/endcap`); await p.waitForTimeout(2500);
  // BEFORE: show the hidden toolbar too
  await p.evaluate(() => { const t = document.querySelector('.toolbar'); t && t.classList.remove('hide'); });
  await p.waitForTimeout(400);
  await p.screenshot({ path: '/tmp/shots4/d1214-before.png' });
  await p.evaluate(() => { const t = document.querySelector('.toolbar'); t && t.classList.add('hide'); });
  // AFTER
  await p.addStyleTag({ content: `
    .sheetbtn{position:relative}.sheetbtn .cnt{background:#C8862A;color:#fff;border-radius:99px;font-size:12px;font-weight:700;padding:2px 8px;margin-left:4px}
    .savebtn.saved{background:#EAF1E4;color:#3F6B33}.savebtn .dot{width:8px;height:8px;border-radius:50%;background:#C8862A;display:inline-block;margin-left:2px}
    .tsep{width:1px;height:28px;background:rgba(0,0,0,.12);margin:0 4px}
    .sheetmenu{position:fixed;z-index:50;background:#fff;border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.18);width:380px;padding:10px;font-size:14px}
    .sheetmenu .mi{display:flex;gap:12px;align-items:flex-start;padding:10px 12px;border-radius:12px}
    .sheetmenu .mi:hover,.sheetmenu .mi.hl{background:#F4EFE8}
    .sheetmenu .mi b{display:block;font-size:14.5px}.sheetmenu .mi small{color:#7a6f66;font-size:12.5px}
    .sheetmenu .chg{margin:4px 12px 8px 46px;font-size:12.5px;line-height:1.8}
    .sheetmenu .chg span{display:inline-block;min-width:58px;font-weight:600}
    .sheetmenu .foot{border-top:1px solid #eee;margin-top:6px;padding:8px 12px 2px;color:#7a6f66;font-size:12px}
    .ann{position:fixed;z-index:60;background:#1f3a5a;color:#fff;border-radius:12px;padding:8px 12px;font-size:13px;max-width:280px;box-shadow:0 8px 20px rgba(0,0,0,.2)}
    .ann b{color:#ffd9a0}` });
  await p.evaluate(() => {
    const bar = document.querySelector('[data-send]').parentElement;
    const svg = sel => (document.querySelector(sel) || {}).querySelector ? document.querySelector(sel).querySelector('svg').outerHTML : '';
    const hist = svg('[data-history]'), sheet = svg('[data-import]'), save = svg('[data-keep]'), undo = svg('.toolbar [data-undo]'), send = svg('[data-send]');
    bar.querySelector('[data-check]').remove(); bar.querySelector('[data-import]').remove();
    bar.querySelector('[data-history]').insertAdjacentHTML('afterend', `<button class="pill sheetbtn" data-demo-sheet>${sheet} Sheet <span class="cnt">3 changes</span> ▾</button><span class="tsep"></span><button class="pill">${undo} Undo</button><button class="pill savebtn" data-demo-save>${save} Save <span class="dot"></span></button>`);
    // Toolbar loses Save + Undo
    document.querySelectorAll('.toolbar [data-keep], .toolbar [data-undo]').forEach(x => x.remove());
  });
  await p.waitForTimeout(300);
  const box = await p.locator('[data-demo-save]').boundingBox();
  await p.evaluate(b => { document.body.insertAdjacentHTML('beforeend', `<div class="ann" style="left:${b.x - 200}px;top:${b.y + b.height + 14}px"><b>D12</b> Save and Undo sit next to Send, always visible. The orange dot means "not saved yet".</div>`); }, box);
  await p.screenshot({ path: '/tmp/shots4/d1214-after-unsaved.png' });
  // Open the sheet menu
  await p.evaluate(() => { document.querySelectorAll('.ann').forEach(a => a.remove()); });
  const sb = await p.locator('[data-demo-sheet]').boundingBox();
  await p.evaluate(b => {
    document.body.insertAdjacentHTML('beforeend', `<div class="sheetmenu" style="left:${b.x + b.width - 380}px;top:${b.y + b.height + 8}px">
      <div class="mi hl"><span style="font-size:20px">↻</span><div><b>Review 3 changes from the form</b><small>Tick the ones to apply. Nothing changes until you do.</small></div></div>
      <div class="chg"><div><span style="color:#3F6B33">+ Add</span> Dan-D Pak Organic Rolled Oats</div><div><span style="color:#A8432F">− Remove</span> Gerolsteiner Sparkling 750ml</div><div><span style="color:#C8862A">✎ Size</span> Poptastic Honey Salt 130g → 150g</div></div>
      <div class="mi"><span style="font-size:20px">⇣</span><div><b>Import a promo from the form</b><small>Start a new endcap from a theme in the Weekly Specials Form.</small></div></div>
      <div class="foot">Form last checked 1 min ago · auto-checks every minute</div></div>
      <div class="ann" style="left:${b.x + b.width - 380 - 300}px;top:${b.y + b.height + 30}px"><b>D14</b> One "Sheet" button replaces "Check for changes" and "Import from Google Sheet". The orange count shows when the form has changed.</div>`);
  }, sb);
  await p.screenshot({ path: '/tmp/shots4/d1214-after-menu.png' });
  // Saved state
  await p.evaluate(() => { document.querySelectorAll('.sheetmenu,.ann').forEach(a => a.remove()); const s = document.querySelector('[data-demo-save]'); s.classList.add('saved'); s.innerHTML = s.innerHTML.replace(/Save\s*<span class="dot"><\/span>/, 'Saved ✓'); });
  const box2 = await p.locator('[data-demo-save]').boundingBox();
  await p.evaluate(b => { document.body.insertAdjacentHTML('beforeend', `<div class="ann" style="left:${b.x - 200}px;top:${b.y + b.height + 14}px">After saving it turns green: <b>Saved ✓</b>. Ctrl+S also saves.</div>`); }, box2);
  await p.screenshot({ path: '/tmp/shots4/d1214-after-saved.png' });
  await b.close();
})();
