// sg-obs v1.6.4: reads and steps say input "yes" only after a trusted input of the person; "no" for a script that never
// touches the page. Usage: node tools/test_client_input.js client/v1.6.4/sg-obs.js (local page; other requests intercepted)
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const client = fs.readFileSync(process.argv[2] || 'client/v1.6.4/sg-obs.js', 'utf8');
const cfg = Object.assign(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sites/send.sgit.ai/site.json'), 'utf8')), { enabled: true, hosts: ['127.0.0.1:8769'] });
const html = '<!doctype html><html><body><p style="height:2000px">x</p><script type="application/json" id="sg-obs-config">' + JSON.stringify(cfg).replace(/</g, '\\u003c') + '</script><script src="/sg-obs.js"></script></body></html>';
const srv = http.createServer((q, r) => { r.setHeader('content-type', q.url.startsWith('/sg-obs.js') ? 'text/javascript' : 'text/html'); r.end(q.url.startsWith('/sg-obs.js') ? client : html) }).listen(8769, '127.0.0.1');
(async () => {
  const b = await chromium.launch(); let fails = 0;
  const check = (what, cond) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) fails++ };
  const run = async (act) => {
    const page = await (await b.newContext()).newPage();
    await page.route(u => !u.href.startsWith('http://127.0.0.1'), r => r.fulfill({ status: 200, body: '{}' }));
    await page.goto('http://127.0.0.1:8769/'); await page.waitForTimeout(150);
    await page.evaluate(() => { window.__n = []; document.addEventListener('sg:obs.sent', e => window.__n.push(e.detail.note)) });
    await act(page);
    await page.evaluate(() => { SGObs.event('secret.read'); SGObs.alone('signin.done', 'browser'); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')) });
    const n = await page.evaluate(() => window.__n); await page.close(); return n;
  };
  const none = await run(async p => { await p.evaluate(() => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); window.scrollTo(0, 900) }) });
  const real = await run(async p => { await p.mouse.click(10, 10); await p.keyboard.press('ArrowDown') });
  const ev = (ns, name) => ns.find(n => n.type === 'event' && n.name === name);
  check('a script that only dispatches untrusted events stays at input "no"', ev(none, 'secret.read').input === 'no' && ev(none, 'signin.done').input === 'no');
  check('a real click and key give input "yes" on steps', ev(real, 'secret.read').input === 'yes' && ev(real, 'signin.done').input === 'yes');
  check('alone() notes still carry no vid with input', !('vid' in ev(real, 'signin.done')));
  const rd = real.find(n => n.type === 'read'); check('the read note carries input when it is sent', !rd || rd.input === 'yes');
  check('only one word: no position, key or time is sent', Object.keys(ev(real, 'secret.read')).every(k => !/x|y|key|time|at/i.test(k) || ['type', 'path', 'agent'].includes(k)));
  await b.close(); srv.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
