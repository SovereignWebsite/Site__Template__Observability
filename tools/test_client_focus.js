// Issues__Send #648: after Enter or Space on Pause/Resume, focus stays on the same switch (page and panel).
// Usage: node tools/test_client_focus.js client/v1.6.2/sg-obs.js   (serves a local page; every other request is intercepted)
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const client = fs.readFileSync(process.argv[2] || 'client/v1.6.2/sg-obs.js', 'utf8');
const cfg = Object.assign(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sites/send.sgit.ai/site.json'), 'utf8')), { enabled: true, hosts: ['127.0.0.1:8767'] });
const html = '<!doctype html><html><body><p data-sg-obs-switch></p><div data-sg-obs-panel></div><script type="application/json" id="sg-obs-config">' + JSON.stringify(cfg).replace(/</g, '\\u003c') + '</script><script src="/sg-obs.js"></script></body></html>';
const srv = http.createServer((q, r) => { r.setHeader('content-type', q.url === '/sg-obs.js' ? 'text/javascript' : 'text/html'); r.end(q.url === '/sg-obs.js' ? client : html) }).listen(8767, '127.0.0.1');
(async () => {
  const b = await chromium.launch(); const page = await (await b.newContext()).newPage(); let fails = 0;
  await page.route(u => !u.href.startsWith('http://127.0.0.1'), r => r.fulfill({ status: 200, body: '{}' }));
  await page.goto('http://127.0.0.1:8767/'); await page.waitForTimeout(200);
  const where = () => page.evaluate(() => { const a = document.activeElement; return a.className === 'sg-obs-btn' ? (a.closest('aside') ? 'panel:' : 'page:') + a.textContent : a.tagName });
  const check = async (what, want) => { const got = await where(); console.log((got === want ? 'ok   ' : 'FAIL ') + what + ' -> ' + got); if (got !== want) fails++ };
  await page.focus('[data-sg-obs-switch] .sg-obs-btn');
  await page.keyboard.press('Enter'); await check('page Enter', 'page:Resume');
  await page.keyboard.press('Space'); await check('page Space', 'page:Pause');
  await page.click('.sg-obs-panel-btn'); await page.focus('aside .sg-obs-btn');
  await page.keyboard.press('Enter'); await check('panel Enter', 'panel:Resume');
  await page.keyboard.press('Space'); await check('panel Space', 'panel:Pause');
  await b.close(); srv.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
