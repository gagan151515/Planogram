const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: +(process.env.DSF || 1) });
  for (const f of process.argv.slice(2)) {
    await p.goto('http://localhost:8877/review3/' + f + '.html'); await p.waitForTimeout(1200);
    await p.screenshot({ path: `/tmp/shots4/${f}.png` });
  }
  await b.close();
})();
