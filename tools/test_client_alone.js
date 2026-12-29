// Issues__Send #853: SGObs.alone() notes carry nothing that joins them to the visit or to each other.
// Usage: node tools/test_client_alone.js client/v1.6.3/sg-obs.js   (local page; every other request is intercepted)
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const client = fs.readFileSync(process.argv[2] || 'client/v1.6.3/sg-obs.js', 'utf8');
const cfg = Object.assign(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sites/send.sgit.ai/site.json'), 'utf8')), { enabled: true, hosts: ['127.0.0.1:8768'], country: true, visitor: true });
const html = '<!doctype html><html><body><script type="application/json" id="sg-obs-config">' + JSON.stringify(cfg).replace(/</g, '\\u003c') + '</script><script src="/sg-obs.js"></script></body></html>';
const srv = http.createServer((q, r) => { r.setHeader('content-type', q.url.startsWith('/sg-obs.js') ? 'text/javascript' : 'text/html'); r.end(q.url.startsWith('/sg-obs.js') ? client : html) }).listen(8768, '127.0.0.1');
(async () => {
  const b = await chromium.launch(); const page = await (await b.newContext({ extraHTTPHeaders: { Referer: 'https://www.linkedin.com/' } })).newPage(); let fails = 0;
  await page.route(u => !u.href.startsWith('http://127.0.0.1'), r => r.fulfill({ status: 200, body: '{}' }));
  await page.goto('http://127.0.0.1:8768/?via=synthetic-checks'); await page.waitForTimeout(200);
  const r = await page.evaluate(() => {
    const got = []; document.addEventListener('sg:obs.sent', e => got.push(e.detail.note || e.detail.ev || e.detail));
    const ok = [SGObs.alone('file.sent'), SGObs.alone('file.size', '4m'), SGObs.alone('file.type', 'pdf'), SGObs.alone('file.way', 'parts'), SGObs.alone('Bad Name'), SGObs.alone('file.size', 'x y')];
    SGObs.event('secret.read'); return { ok, got: got.map(g => JSON.parse(JSON.stringify(g))) };
  });
  const check = (what, cond) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) fails++ };
  const notes = r.got.map(g => g.event || g.note || g.payload || g).filter(n => n && n.type === 'event');
  const alone = notes.filter(n => /^file\./.test(n.name)), ev = notes.find(n => n.name === 'secret.read');
  check('alone() accepts the four and refuses bad names and values', JSON.stringify(r.ok) === JSON.stringify([true, true, true, true, false, false]));
  check('four alone notes recorded', alone.length === 4);
  check('no visitor id, country, email or account on alone notes', alone.every(n => !('vid' in n) && !('country' in n) && !('email' in n) && !('account' in n)));
  check('an empty referrer on alone notes', alone.every(n => n.ref === ''));
  check('each alone note has its own page-load id, none equal to the visit', new Set(alone.map(n => n.pv)).size === 4 && ev && alone.every(n => n.pv !== ev.pv));
  check('via and agent stay, so scripted visits stay apart', alone.every(n => n.via === 'synthetic-checks' && n.agent === 'webdriver'));
  check('event() is unchanged (visitor id kept)', ev && 'vid' in ev);
  await b.close(); srv.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
