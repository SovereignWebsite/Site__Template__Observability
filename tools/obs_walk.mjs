// obs_walk.mjs: a synthetic visitor that walks a whole site, so its pages, its counting and its journeys are tested
// end to end. Every page is opened with ?via=synthetic-<name>, which tools/obs_lib.py (v1.5) classes as "synthetic"
// and keeps apart from people (its own journeys and page coverage in the report).
//
//   node tools/obs_walk.mjs https://mykneescore.health.sovereignweb.site/ [--name walk] [--max 60] [--dwell 2500]
//
// One browser, one tab, so one anonymous visitor id and one journey: it starts at the URL given, follows same-host links
// breadth first (no query strings or fragments, no files that are not pages), stays on each page for --dwell ms,
// scrolls to the end, then moves on (leaving a page sends its "read" note). It types nothing, signs in to nothing and
// presses no button. Prints only the pages it opened. Made by cl-8.omkneehealth.observability@dinis, 17 Dec 2026, at
// Dinis Cruz's word ("the ability to detect synthetic users (which we also need to add which will start going through
// the entire site)").
import { createRequire } from 'module'
const { chromium } = createRequire(import.meta.url)('playwright')   // CommonJS lookup: finds a global install too

const args = process.argv.slice(2)
const start = new URL(args.find(a => /^https?:\/\//.test(a)) || 'https://mykneescore.health.sovereignweb.site/')
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const name = String(opt('name', 'walk')).replace(/[^A-Za-z0-9._-]/g, '').slice(0, 30) || 'walk'
const max = Math.max(1, Math.min(500, +opt('max', 60))), dwell = Math.max(500, Math.min(30000, +opt('dwell', 2500)))
const via = 'synthetic-' + name
const base = start.pathname.replace(/[^/]*$/, '')          // stay under the start folder (a fork lives under /<repo>/)
const tag = u => { const x = new URL(u); x.search = ''; x.hash = ''; x.searchParams.set('via', via); return x.href }
const key = u => { const x = new URL(u); return x.host + x.pathname.replace(/index\.html$/, '') }

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined
const browser = await chromium.launch(proxy ? { proxy } : {})
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const queue = [start.href], seen = new Set(), walked = []
try {
  while (queue.length && walked.length < max) {
    const u = queue.shift(), k = key(u)
    if (seen.has(k)) continue
    seen.add(k)
    const r = await page.goto(tag(u), { waitUntil: 'load', timeout: 30000 }).catch(e => null)
    if (!r || !r.ok() || !/text\/html/.test(r.headers()['content-type'] || '')) { walked.push([new URL(u).pathname, r ? r.status() : 'error']); continue }
    await page.waitForTimeout(dwell / 2)
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {})
    await page.waitForTimeout(dwell / 2)
    walked.push([new URL(u).pathname, r.status()])
    const links = await page.$$eval('a[href]', as => as.map(a => a.href)).catch(() => [])
    for (const h of links) {
      let x; try { x = new URL(h) } catch { continue }
      if (x.host !== start.host || !x.pathname.startsWith(base) || /\.(pdf|png|jpe?g|svg|webp|gif|zip|json|xml|txt|js|css|ico)$/i.test(x.pathname)) continue
      if (/\/admin\//.test(x.pathname)) continue                        // the site's admin section is not counted
      x.search = ''; x.hash = ''
      if (!seen.has(key(x.href))) queue.push(x.href)
    }
  }
  await page.goto('about:blank').catch(() => {})                  // leave the last page, so it sends its read note
  await page.waitForTimeout(1500)
} finally { await browser.close() }
console.log(`obs_walk ${start.host}: ${walked.length} page(s) as via=${via}`)
for (const [p, s] of walked) console.log(`  ${s}  ${p}`)
