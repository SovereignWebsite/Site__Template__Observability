/* sg-obs v1.1.0: anonymous page views, reading and named usage events, with a panel that shows the reader every
 * note exactly as it was before sealing.
 *
 * From SovereignWebsite/Site__Template__Observability (cl-1.observability@dinis). Read it before you load it; it is
 * short. v1.1.0 adds to v1.0.0, and changes nothing v1.0.0 sends:
 *   - SGObs.event(name, value): a named usage event, for example SGObs.event('quiz.finished') or
 *     SGObs.event('drive.read', '1-3s'). name matches ^[a-z][a-z0-9_.-]{0,39}$; value, if given, matches
 *     ^[a-z0-9_.-]{1,24}$ (a bucket or a state, never free text). Anything else is refused and nothing is sent.
 *     At most `event_cap` events per page load (default 20).
 *   - The transparency panel: put <span data-sg-obs-panel></span> where the button should be. Pressing it opens a
 *     side panel that lists every note this page has sent, as plain text, exactly as it was before it was sealed,
 *     plus the note that will be sent when the page is left. Links to `about_url` and `privacy_url` from the config.
 *     The list lives in this page's memory only: nothing is stored on the device.
 *   - SGObs.sent(): the same list, for a site's own panel or debug view; and an `sg:obs.sent` event on document
 *     with each note as its detail.
 *
 * What a note holds, and nothing else:
 *   view   on load: v, type, site, path (no query, no fragment), pv (a random id for this page load, in memory only),
 *          ref (the referring host only, "self" or empty), screen (phone, tablet, desktop), and if present ver, via
 *          (a link tag from ?via= or utm_campaign) and agent (a declared bot class).
 *   read   on leaving: the same, plus visible_s and scroll, and where the site has the newsroom's reading tools,
 *          scrolled, read, sections and meter (see v1.0.0).
 *   event  on SGObs.event: the same as view, plus name and, if given, value.
 * Never: a cookie, an IP address, a user-agent string, a fingerprint, a time zone, a language, a place, form
 * contents, an identifier that outlives the page load, or a request to any host but the vault host in the config.
 * Nothing on hosts not listed in the config, nothing with Do Not Track or Global Privacy Control on, nothing after
 * the reader presses Pause (one flag in localStorage, written only then). The panel still shows what would have
 * been sent, marked "not sent".
 *
 * Each note is sealed in the browser to the drain's public key (sgit hybrid envelope v2: AES-256-GCM, the key
 * wrapped with RSA-OAEP-SHA256) and appended to a write-only SG/Send lane. Config: an inline
 * <script type="application/json" id="sg-obs-config"> or window.SG_OBS_CONFIG; shape in config/site.example.json.
 */
(function () {
  'use strict'
  var api = { sent: function () { return [] }, event: function () { return false }, version: '1.1.0' }
  window.SGObs = api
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
    var log = []                                            // this page load's notes, in memory only
    var whyNot = function () { return !live ? 'not sent: counting is off on this copy of the site' : dnt ? 'not sent: Do Not Track or Global Privacy Control is on' : paused() ? 'not sent: paused on this device' : '' }

    var hex = function (n) { return Array.prototype.map.call((window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(new Uint8Array(n)) : new Uint8Array(n), function (x) { return ('0' + x.toString(16)).slice(-2) }).join('') }
    var pv = hex(4)
    var cap = Math.min(10, c.cap || 4), ecap = Math.min(50, c.event_cap || 20), sent = 0, events = 0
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
    var record = function (ev, status) {
      var item = { at: new Date().toISOString().slice(11, 19) + 'Z', status: status, note: JSON.parse(JSON.stringify(ev)) }
      log.push(item); if (log.length > 100) log.shift()
      try { document.dispatchEvent(new CustomEvent('sg:obs.sent', { detail: item })) } catch (e) { }
      redraw()
      return item
    }
    var send = function (ev) {
      var no = whyNot()
      if (!no && sent >= cap + ecap) no = 'not sent: the limit for this page load was reached'
      var item = record(ev, no || 'sealing')
      if (no) return false
      sent++
      seal(JSON.stringify(ev)).then(function (payload) {
        var L = c.lanes, start = Math.floor(Math.random() * L.length), i = 0
        var next = function () {
          if (i >= L.length) { item.status = 'not delivered: every lane refused'; redraw(); return }
          var token = L[(start + i++) % L.length]
          return fetch(c.endpoint + '/api/vault/append/write/' + c.vault_id, {
            method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ append_token: token, payload: payload })
          }).then(function (r) {
            if (r.status === 507 || r.status === 404 || r.status >= 500) return next()
            item.status = r.ok ? 'sealed and sent' : 'not delivered (' + r.status + ')'; redraw()
          })
        }
        return next()
      }).catch(function () { item.status = 'not delivered'; redraw() })
      return true
    }

    // Reading: what the site's own tools already measured on this page (the newsroom's strip and meter)
    var reading = null, meter = {}
    window.addEventListener('sgit-reading', function (ev) { var d = ev.detail || {}; if (!d.path || d.path === path || d.path === location.pathname) reading = { scrolled: step(d.scrolled), read: step(d.read) } })
    document.addEventListener('sg:meter.rated', function (ev) { var d = ev.detail || {}; if (/^(useful|more|detail)$/.test(d.field) && d.value >= 1 && d.value <= 5) meter[d.field] = Math.round(d.value) })
    document.addEventListener('sg:meter.declined', function (ev) { var d = ev.detail || {}; if (/^[a-z_-]{1,30}$/.test(String(d.reason || ''))) meter.declined = d.reason })
    var sectionsRead = function () {
      var r = c.reading; if (!r || !r.store) return null
      try {
        if (r.paused && localStorage.getItem(r.paused)) return null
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
    var readNote = function () {
      var ms = visibleMs + (since !== null ? performance.now() - since : 0)
      var ev = common('read'); ev.visible_s = Math.min(3600, Math.round(ms / 1000)); ev.scroll = step(maxScroll)
      if (reading) { ev.scrolled = reading.scrolled; ev.read = reading.read }
      var s = sectionsRead(); if (s) ev.sections = s
      if (Object.keys(meter).length) ev.meter = JSON.parse(JSON.stringify(meter))
      return ev
    }
    var viewed = false, finished = false
    var view = function () { if (viewed) return; viewed = true; send(common('view')) }
    var finish = function () {
      if (since !== null) { visibleMs += performance.now() - since; since = null }
      if (finished) return
      finished = true; scrolled(); send(readNote())
    }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') since = performance.now(); else finish() })
    window.addEventListener('pagehide', finish)
    if (document.readyState === 'complete') setTimeout(view, 0); else window.addEventListener('load', view)

    api.sent = function () { return JSON.parse(JSON.stringify(log)) }
    api.event = function (name, value) {
      if (typeof name !== 'string' || !/^[a-z][a-z0-9_.-]{0,39}$/.test(name)) return false
      if (value != null && (typeof value !== 'string' || !/^[a-z0-9_.-]{1,24}$/.test(value))) return false
      if (events >= ecap) return false
      events++
      var ev = common('event'); ev.name = name; if (value != null) ev.value = value
      return send(ev)
    }

    // The reader's controls: the Pause switch (v1.0.0) and the transparency panel (v1.1.0)
    var panel = null, list = null
    var row = function (label, item) {
      var box = document.createElement('div'); box.style.cssText = 'border-top:1px solid rgba(127,127,127,.35);padding:8px 0'
      var h = document.createElement('div'); h.style.cssText = 'font-weight:600'; h.textContent = label
      var pre = document.createElement('pre'); pre.style.cssText = 'white-space:pre-wrap;word-break:break-word;margin:4px 0 0;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace'
      pre.textContent = JSON.stringify(item, null, 1)
      box.appendChild(h); box.appendChild(pre); return box
    }
    var redraw = function () {
      if (!list) return
      list.textContent = ''
      log.forEach(function (it) { list.appendChild(row(it.at + ' · ' + it.note.type + ' · ' + it.status, it.note)) })
      if (!finished) list.appendChild(row('When you leave this page · read · ' + (whyNot() || 'will be sealed and sent'), readNote()))
      if (!log.length && finished) list.appendChild(document.createTextNode('Nothing has been sent from this page.'))
    }
    var openPanel = function () {
      if (panel) { panel.remove(); panel = null; list = null; return }
      panel = document.createElement('aside'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'What this page sent')
      panel.style.cssText = 'position:fixed;top:0;right:0;bottom:0;width:min(420px,100vw);overflow:auto;z-index:2147483000;padding:16px;box-sizing:border-box;background:Canvas;color:CanvasText;border-left:1px solid rgba(127,127,127,.5);box-shadow:-4px 0 16px rgba(0,0,0,.2);font:14px/1.45 system-ui,sans-serif'
      var close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close'; close.style.cssText = 'float:right;font:inherit'; close.onclick = openPanel
      var h = document.createElement('h2'); h.style.cssText = 'font-size:1.1em;margin:0 0 8px'; h.textContent = 'What this page sent'
      var p = document.createElement('p'); p.style.cssText = 'margin:0 0 8px'
      p.textContent = 'Each note below is shown exactly as it was before your browser sealed it to our key and sent it to a write-only box in an encrypted vault. Nobody but us can open it. There is nothing else: no cookie, no IP address from us, no form contents. This list is kept in this page only and is gone when you leave. '
      var links = document.createElement('p'); links.style.cssText = 'margin:0 0 8px'
      ;[['How it works', c.about_url], ['Privacy', c.privacy_url]].forEach(function (l) { if (typeof l[1] === 'string' && (/^https:\/\//.test(l[1]) || /^\/(?!\/)/.test(l[1]) || !/[:\\]/.test(l[1]))) { var a = document.createElement('a'); a.href = l[1]; a.textContent = l[0]; links.appendChild(a); links.appendChild(document.createTextNode('  ')) } })
      var sw = document.createElement('p'); sw.setAttribute('data-sg-obs-switch', ''); sw.style.cssText = 'margin:0 0 8px'
      list = document.createElement('div')
      panel.appendChild(close); panel.appendChild(h); panel.appendChild(p); panel.appendChild(links); panel.appendChild(sw); panel.appendChild(list)
      document.body.appendChild(panel); drawSwitch(); redraw(); close.focus()
    }
    var drawSwitch = function () {
      Array.prototype.forEach.call(document.querySelectorAll('[data-sg-obs-switch]'), function (s) {
        s.textContent = ''
        var t = document.createElement('span')
        if (!live) { t.textContent = 'Page counting is off on this copy of the site.'; s.appendChild(t); return }
        if (dnt) { t.textContent = 'Page counting is off for you: your browser sends Do Not Track or Global Privacy Control, so nothing is sent. '; s.appendChild(t); return }
        t.textContent = paused() ? 'Page counting is paused on this device: nothing is sent. ' : 'Page counting is on: opening and leaving a page each send one sealed, anonymous note. '
        var b = document.createElement('button'); b.type = 'button'; b.className = 'sg-obs-btn'
        b.textContent = paused() ? 'Resume' : 'Pause'
        b.onclick = function () { try { if (paused()) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1') } catch (e) { } drawSwitch(); redraw() }
        s.appendChild(t); s.appendChild(b)
      })
      Array.prototype.forEach.call(document.querySelectorAll('[data-sg-obs-panel]'), function (s) {
        if (s.querySelector('button')) return
        var b = document.createElement('button'); b.type = 'button'; b.className = 'sg-obs-panel-btn'; b.textContent = c.panel_label || 'What this page sent'
        b.onclick = openPanel; s.appendChild(b)
      })
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', drawSwitch); else drawSwitch()
  } catch (e) { }
}())
