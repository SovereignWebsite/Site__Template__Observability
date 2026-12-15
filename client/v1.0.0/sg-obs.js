/* sg-obs v1.0.0: anonymous page views and reading, for a site to inline in its pages.
 *
 * From Site__Template__Observability (cl-1.observability@dinis, December 2026). Read it before you inline it; it is short.
 *
 * What it sends, per page load, and nothing else:
 *   view  once the page has loaded:  the site, the path, the referring site (host only, or "self"), a screen class
 *         (phone, tablet, desktop), a link tag if the URL carried ?via= or utm_campaign, an automation class if the
 *         browser declares itself a bot, and a random page-load id (held in memory only, so the view and the read of
 *         the same page load can be paired; it is never stored and is gone when the page is left).
 *   read  the first time the page is hidden or left: the same, plus the seconds it was visible (capped at an hour),
 *         the deepest scroll (in 5% steps), and, where the page has them, what the site's reading tools already
 *         measured on this page: the share scrolled and the share read (sgit-reading events), the section ids read
 *         (the reading strip's own record for this page only), and the meter's rating and decline reason for this
 *         page (sg:meter.rated and sg:meter.declined). Never the meter's balance, costs, personas or payments.
 *
 * How: each event is sealed in this browser to the drain's public key (sgit hybrid envelope v2: AES-256-GCM, the key
 * wrapped with RSA-OAEP-SHA256) and written to a write-only SG/Send append lane. The lane token and the key in the
 * config are public on purpose: a token can only append to its lane, the key can only encrypt.
 *
 * Never: a cookie, an IP address (we never see it; the vault host does, as any host a browser talks to), a
 * user-agent string, a fingerprint, a time zone, a language, a place lookup, an identifier that outlives the page
 * load, or a request to any host but the vault host in the config. It sends nothing on a host not listed in the
 * config (so previews and local builds are silent), nothing with Do Not Track or Global Privacy Control on, nothing
 * after the reader pauses it on this device (one flag in localStorage, written only when they press Pause), and at
 * most `cap` events per page load. It never blocks, never shows an error.
 *
 * Config: a <script type="application/json" id="sg-obs-config"> in the page, or window.SG_OBS_CONFIG. Shape in
 * config/site.example.json. A control for readers: put <span data-sg-obs-switch></span> where it should appear
 * (the meter and about pages); this script fills it with the state and a Pause or Resume button.
 */
(function () {
  'use strict'
  try {
    var el = document.getElementById('sg-obs-config')
    var c = window.SG_OBS_CONFIG || (el ? JSON.parse(el.textContent) : null)
    if (!c) return
    var nav = navigator
    var OFF = c.pause_key || 'sg.obs.off'
    var dnt = nav.doNotTrack === '1' || window.doNotTrack === '1' || nav.globalPrivacyControl === true
    var live = !!(c.enabled && c.endpoint && c.vault_id && c.lanes && c.lanes.length && c.recipient && c.recipient.encrypt &&
      (c.hosts || []).indexOf(location.host) >= 0 && window.crypto && crypto.subtle && window.fetch)
    var paused = function () { try { return localStorage.getItem(OFF) === '1' } catch (e) { return false } }

    // The reader's control, wherever the page asks for it
    var drawSwitch = function () {
      var spots = document.querySelectorAll('[data-sg-obs-switch]')
      Array.prototype.forEach.call(spots, function (s) {
        s.textContent = ''
        var t = document.createElement('span')
        if (!live) { t.textContent = 'Page counting is off on this copy of the site.'; s.appendChild(t); return }
        if (dnt) { t.textContent = 'Page counting is off for you: your browser sends Do Not Track or Global Privacy Control, so nothing is sent. '; s.appendChild(t); return }
        t.textContent = paused() ? 'Page counting is paused on this device: nothing is sent. ' : 'Page counting is on: opening and leaving a page each send one sealed, anonymous note. '
        var b = document.createElement('button'); b.type = 'button'; b.className = 'sg-obs-btn'
        b.textContent = paused() ? 'Resume' : 'Pause'
        b.onclick = function () { try { if (paused()) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1') } catch (e) { } drawSwitch() }
        s.appendChild(t); s.appendChild(b)
      })
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', drawSwitch); else drawSwitch()
    if (!live || dnt || paused()) return

    var hex = function (n) { return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(n)), function (x) { return ('0' + x.toString(16)).slice(-2) }).join('') }
    var pv = hex(4)                                         // this page load only; never stored
    var cap = Math.min(10, c.cap || 4), sent = 0
    var path = (location.pathname.replace(/index\.html$/, '') || '/').slice(0, 200)
    var ua = nav.userAgent || ''
    var agent = nav.webdriver ? 'webdriver' : /HeadlessChrome|PhantomJS|Lighthouse/.test(ua) ? 'headless' : /Googlebot/i.test(ua) ? 'googlebot' : /bingbot/i.test(ua) ? 'bingbot' : /bot|crawl|spider|slurp/i.test(ua) ? 'bot' : ''
    var w = window.innerWidth || 1024
    var ref = ''; try { if (document.referrer) { var rh = new URL(document.referrer).host; ref = rh === location.host ? 'self' : rh.slice(0, 100) } } catch (e) { }
    var via = ''; try { var q = new URLSearchParams(location.search); via = q.get('via') || q.get('utm_campaign') || q.get('utm_source') || ''; via = /^[A-Za-z0-9._-]{1,40}$/.test(via) ? via.toLowerCase() : '' } catch (e) { }
    var step = function (x) { return Math.round(Math.max(0, Math.min(1, Number(x) || 0)) * 20) / 20 }
    var common = function (type) {
      var e = { v: 1, type: type, site: c.site, path: path, pv: pv, ref: ref, screen: w < 600 ? 'phone' : w < 1000 ? 'tablet' : 'desktop' }
      if (c.version) e.ver = String(c.version).slice(0, 20)
      if (via) e.via = via
      if (agent) e.agent = agent
      return e
    }

    var b64 = function (bytes) { var s = '', a = new Uint8Array(bytes); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s) }
    var der = function (pem) { var b = atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o.buffer }
    var pubP = null
    var seal = function (text) {
      var S = crypto.subtle
      pubP = pubP || S.importKey('spki', der(c.recipient.encrypt), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
      return Promise.all([pubP, S.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])]).then(function (k) {
        var iv = crypto.getRandomValues(new Uint8Array(12))
        return Promise.all([S.encrypt({ name: 'AES-GCM', iv: iv, tagLength: 128 }, k[1], new TextEncoder().encode(text)),
          S.exportKey('raw', k[1]).then(function (raw) { return S.encrypt({ name: 'RSA-OAEP' }, k[0], raw) })]).then(function (r) {
          return btoa(btoa(JSON.stringify({ v: 2, w: b64(r[1]), i: b64(iv), c: b64(r[0]) })))   // the lane takes base64 of the .enc text
        })
      })
    }
    var send = function (ev) {
      if (sent >= cap || paused()) return
      sent++
      seal(JSON.stringify(ev)).then(function (payload) {
        var L = c.lanes, start = Math.floor(Math.random() * L.length), i = 0
        var next = function () {
          if (i >= L.length) return
          var token = L[(start + i++) % L.length]
          return fetch(c.endpoint + '/api/vault/append/write/' + c.vault_id, {
            method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ append_token: token, payload: payload })
          }).then(function (r) { if (r.status === 507 || r.status === 404 || r.status >= 500) return next() })   // that lane is full or gone: the next
        }
        return next()
      }).catch(function () { })
    }

    // What the site's own reading tools already measured on this page
    var reading = null, meter = {}
    window.addEventListener('sgit-reading', function (ev) { var d = ev.detail || {}; if (!d.path || d.path === path || d.path === location.pathname) reading = { scrolled: step(d.scrolled), read: step(d.read) } })
    document.addEventListener('sg:meter.rated', function (ev) { var d = ev.detail || {}; if (/^(useful|more|detail)$/.test(d.field) && d.value >= 1 && d.value <= 5) meter[d.field] = Math.round(d.value) })
    document.addEventListener('sg:meter.declined', function (ev) { var d = ev.detail || {}; if (/^[a-z_-]{1,30}$/.test(String(d.reason || ''))) meter.declined = d.reason })
    var sectionsRead = function () {
      var r = c.reading; if (!r || !r.store) return null
      try {
        if (r.paused && localStorage.getItem(r.paused)) return null       // the reader paused the reading tools: none of their record
        var p = (JSON.parse(localStorage.getItem(r.store) || 'null') || {}).pages || {}
        var rec = p[path] || p[location.pathname]; if (!rec || !rec.sections) return null
        var wpm = r.wpm || 300, out = []
        rec.sections.forEach(function (s) {
          var words = s.words || 0, done = s.mark === 'read' || (words > 0 && ((s.ms || 0) >= words / wpm * 60000 || (s.pw || 0) >= words))
          if (done && /^[A-Za-z0-9_-]{1,64}$/.test(String(s.id))) out.push(String(s.id))
        })
        return { read: out.slice(0, 60), of: Math.min(rec.sections.length, 999) }
      } catch (e) { return null }
    }

    var visibleMs = 0, since = document.visibilityState === 'visible' ? performance.now() : null, maxScroll = 0
    var scrolled = function () { var h = document.documentElement, all = Math.max(1, h.scrollHeight - window.innerHeight); maxScroll = Math.max(maxScroll, Math.min(1, (window.scrollY || h.scrollTop) / all)) }
    window.addEventListener('scroll', scrolled, { passive: true })
    var viewed = false, finished = false
    var view = function () { if (viewed) return; viewed = true; send(common('view')) }
    var finish = function () {
      if (since !== null) { visibleMs += performance.now() - since; since = null }
      if (finished) return
      finished = true; scrolled()
      var ev = common('read')
      ev.visible_s = Math.min(3600, Math.round(visibleMs / 1000)); ev.scroll = step(maxScroll)
      if (reading) { ev.scrolled = reading.scrolled; ev.read = reading.read }
      var s = sectionsRead(); if (s) ev.sections = s
      if (Object.keys(meter).length) ev.meter = meter
      send(ev)
    }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') since = performance.now(); else finish() })
    window.addEventListener('pagehide', finish)
    if (document.readyState === 'complete') setTimeout(view, 0); else window.addEventListener('load', view)
  } catch (e) { }
}())
