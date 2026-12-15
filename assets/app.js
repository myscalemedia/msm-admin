// My Scale Media admin: the small amount of browser code. Everything works without it; this adds the theme
// switch, the collapsible sidebar, popovers, live updates, toasts, charts and browser notifications.
(function () {
  "use strict";
  var d = document, root = d.documentElement;
  var $ = function (s, el) { return (el || d).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || d).querySelectorAll(s)); };
  var csrf = function () { var m = $('meta[name="csrf"]'); return m ? m.content : ""; };
  var setCookie = function (k, v) { d.cookie = k + "=" + v + "; path=/; max-age=31536000; samesite=lax" + (location.protocol === "https:" ? "; secure" : ""); };
  var PATHS = {
    monitor: "M3.5 5h17v11h-17zM9 20h6M12 16v4",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4",
    moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
    mail: "M4 6h16v12H4zM4.5 6.5l7.5 6 7.5-6",
    instagram: "M7 3.8h10A3.2 3.2 0 0 1 20.2 7v10a3.2 3.2 0 0 1-3.2 3.2H7A3.2 3.2 0 0 1 3.8 17V7A3.2 3.2 0 0 1 7 3.8zM12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2zM17.1 6.9h.01",
    facebook: "M14.5 20.5v-7h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4a20 20 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.1H8.6v3h2.7v7",
    form: "M6 3.5h9l3.5 3.5v13.5H6zM14.5 3.5V7.5h4M9 11.5h6M9 15h6",
    calendar: "M4.5 6h15v14h-15zM4.5 10h15M8.5 3.5v4M15.5 3.5v4",
    user: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.6-3.8 3.5-6 7.5-6s6.9 2.2 7.5 6",
    plug: "M9 3.5v5M15 3.5v5M6.5 8.5h11v3a5.5 5.5 0 0 1-11 0zM12 17v3.5",
    bell: "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5zM10 20.5a2.2 2.2 0 0 0 4 0"
  };
  var KIND_ICON = { email: "mail", instagram: "instagram", facebook: "facebook", inquiry: "form", meeting_request: "calendar", meeting: "calendar", client: "user", integration: "plug" };
  function svg(name) { return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (PATHS[name] || PATHS.bell) + '"/></svg>'; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function post(url, data) {
    var body = new URLSearchParams(data || {});
    body.set("_csrf", csrf());
    return fetch(url, { method: "POST", body: body, credentials: "same-origin", headers: { Accept: "application/json" }, keepalive: true });
  }

  // ---------------------------------------------------------------- theme: follows the device, light, dark
  var NEXT = { system: "light", light: "dark", dark: "system" };
  var LABEL = { system: "Theme: follows your device", light: "Theme: light", dark: "Theme: dark" };
  function themeMode() { return root.dataset.auto === "1" ? "system" : root.dataset.theme || "system"; }
  function paintThemeButton() {
    var b = $("[data-theme-toggle]"); if (!b) return;
    var m = themeMode();
    b.innerHTML = svg(m === "system" ? "monitor" : m === "light" ? "sun" : "moon");
    b.setAttribute("aria-label", LABEL[m] + ". Change theme");
    b.title = LABEL[m];
  }
  function applyTheme(m) {
    if (m === "system") { root.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; root.dataset.auto = "1"; }
    else { root.dataset.theme = m; delete root.dataset.auto; }
    setCookie("msm_theme", m);
    paintThemeButton();
  }
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function (e) { if (root.dataset.auto === "1") root.dataset.theme = e.matches ? "dark" : "light"; });

  // ---------------------------------------------------------------- shell: sidebar, drawer, popovers
  var shell = $(".shell");
  function setNav(open) {
    if (!shell) return;
    shell.dataset.nav = open ? "open" : "";
    var b = $("[data-nav-open]"); if (b) b.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function closePops(except) {
    $$(".pop").forEach(function (p) { if (p !== except) p.hidden = true; });
    $$("[data-pop]").forEach(function (b) { if (!except || b.dataset.pop !== except.id.slice(4)) b.setAttribute("aria-expanded", "false"); });
  }

  d.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target : e.target.parentElement;
    if (!t) return;
    var el;
    if ((el = t.closest("[data-theme-toggle]"))) { applyTheme(NEXT[themeMode()]); return; }
    if ((el = t.closest("[data-collapse]"))) {
      var v = shell.dataset.collapsed !== "1";
      shell.dataset.collapsed = v ? "1" : "0";
      setCookie("msm_sb", v ? "1" : "0");
      el.setAttribute("aria-pressed", v ? "true" : "false");
      el.setAttribute("aria-label", v ? "Expand sidebar" : "Collapse sidebar");
      $$(".nav__item").forEach(function (a) { if (v) a.title = a.dataset.label; else a.removeAttribute("title"); });
      return;
    }
    if (t.closest("[data-nav-open]")) { setNav(true); return; }
    if (t.closest("[data-nav-close]")) { setNav(false); return; }
    if ((el = t.closest("[data-pop]"))) {
      var pop = $("#pop-" + el.dataset.pop);
      var open = pop.hidden;
      closePops(open ? pop : null);
      pop.hidden = !open;
      el.setAttribute("aria-expanded", open ? "true" : "false");
      return;
    }
    if ((el = t.closest("[data-note]")) && el.dataset.unread) { post("/notifications", { "do": "read", id: el.dataset.note }); }
    if ((el = t.closest("[data-copy]"))) {
      var src = el.dataset.copy.charAt(0) === "#" ? $(el.dataset.copy) : null;
      var text = src ? (src.value || src.textContent) : el.dataset.copy;
      navigator.clipboard.writeText(text).then(function () { var o = el.innerHTML; el.textContent = "Copied"; setTimeout(function () { el.innerHTML = o; }, 1600); });
      return;
    }
    if ((el = t.closest("[data-reveal]"))) {
      var inp = $(el.dataset.reveal);
      if (inp) { inp.type = inp.type === "password" ? "text" : "password"; el.textContent = inp.type === "password" ? "Show" : "Hide"; }
      return;
    }
    if (t.closest("[data-flash-close]")) { t.closest(".flash").remove(); return; }
    if (shell && shell.dataset.nav === "open" && t.closest(".sidebar a")) setNav(false);
  });
  d.addEventListener("pointerdown", function (e) {
    if (!e.target.closest(".popwrap")) closePops(null);
  });
  d.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { closePops(null); setNav(false); }
    // Ctrl or Cmd + Enter sends a reply
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.target.matches && e.target.matches("textarea[data-send]")) {
      e.preventDefault();
      var f = e.target.form; if (f) (f.requestSubmit ? f.requestSubmit() : f.submit());
    }
  });

  // ---------------------------------------------------------------- forms: confirm, busy buttons, autosave, dirty
  var dirty = false;
  d.addEventListener("input", function (e) { if (e.target.closest && e.target.closest("#content form:not([data-autosave])")) dirty = true; });
  d.addEventListener("submit", function (e) {
    var f = e.target;
    if (f.dataset.confirm && !window.confirm(f.dataset.confirm)) { e.preventDefault(); return; }
    var file = f.querySelector('input[type="file"][data-max]');
    if (file && file.files) {
      var total = 0; for (var i = 0; i < file.files.length; i++) total += file.files[i].size;
      if (total > Number(file.dataset.max)) { e.preventDefault(); window.alert("The files are too big together (the limit is " + Math.round(Number(file.dataset.max) / 1048576 * 10) / 10 + " MB)."); return; }
    }
    dirty = false;
    var b = e.submitter || f.querySelector('button[type="submit"]');
    if (f.dataset.ajax !== undefined) {
      e.preventDefault();
      var fd = new FormData(f);
      if (b && b.name) fd.append(b.name, b.value);
      var label = b ? b.innerHTML : "";
      if (b) { b.disabled = true; if (b.dataset.pending) b.textContent = b.dataset.pending; }
      var box = f.querySelector("[data-form-msg]");
      fetch(f.action || location.href, { method: "POST", body: fd, credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(function (r) { return r.json().catch(function () { return { ok: false, error: "The server did not answer properly (" + r.status + ")." }; }); })
        .then(function (j) {
          if (b) { b.disabled = false; b.innerHTML = label; }
          if (j.redirect && j.ok && j.redirect.split("#")[0] !== location.pathname + location.search) { location.href = j.redirect; return; }
          var text = j.error || j.warning || j.message;
          if (box) box.innerHTML = text ? '<div class="alert alert--' + (j.error ? "bad" : j.warning ? "warn" : "good") + '" role="' + (j.error ? "alert" : "status") + '">' + esc(text) + "</div>" : "";
          if (j.ok) { f.reset(); dirty = false; forceRefresh = true; softRefresh(); }
        })
        .catch(function () { if (b) { b.disabled = false; b.innerHTML = label; } if (box) box.innerHTML = '<div class="alert alert--bad" role="alert">No connection. Check the internet and try again.</div>'; });
      return;
    }
    if (b && b.dataset.pending) {
      setTimeout(function () { b.disabled = true; b.setAttribute("aria-busy", "true"); b.textContent = b.dataset.pending; }, 0);
    }
  });
  d.addEventListener("change", function (e) {
    var f = e.target.closest && e.target.closest("form[data-autosave]");
    if (f && e.target.matches("select")) { f.requestSubmit ? f.requestSubmit() : f.submit(); }
  });

  // ---------------------------------------------------------------- toasts
  function toast(a) {
    var box = $("[data-toasts]"); if (!box) return;
    var el = d.createElement("a");
    el.className = "toast"; el.href = a.link || "/";
    el.innerHTML = svg(KIND_ICON[a.kind] || "bell") + "<div><b>" + esc(a.title) + "</b>" + (a.body ? "<p>" + esc(a.body) + "</p>" : "") + "</div>";
    box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { el.remove(); }, 6500);
  }

  // ---------------------------------------------------------------- live updates (every 20 s while the tab is visible)
  var seq = shell ? Number(shell.dataset.seq || 0) : 0, timer = null, busy = false;
  function setCount(key, n) {
    $$('[data-count="' + key + '"]').forEach(function (el) {
      el.hidden = !(n > 0);
      el.textContent = n > 99 ? "99+" : String(n);
      if (el.classList.contains("nav__count")) el.setAttribute("aria-label", n + " new");
    });
    if (key === "alerts") {
      var b = $('[data-pop="bell"]'); if (b) b.setAttribute("aria-label", "Notifications, " + n + " unread");
      var f = $("[data-markall]"); if (f) f.hidden = !(n > 0);
    }
  }
  var forceRefresh = false;
  function canRefresh() {
    if (forceRefresh) return true;
    var a = d.activeElement;
    if (dirty) return false;
    if (a && a !== d.body && a.closest("#content") && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false;
    if ($$(".pop").some(function (p) { return !p.hidden; })) return false;
    if ($$("#content details[open]:not(.chart-table)").length) return false;
    if (d.querySelector("#content [data-no-live]")) return false;
    return true;
  }
  function softRefresh() {
    if (!canRefresh()) return;
    fetch(location.href, { credentials: "same-origin", headers: { "X-Live": "1" } }).then(function (r) { return r.ok && !r.redirected ? r.text() : null; }).then(function (html) {
      var forced = forceRefresh; forceRefresh = false;
      if (!html || (!forced && !canRefresh())) return;
      var doc = new DOMParser().parseFromString(html, "text/html");
      var next = doc.querySelector("#content"), cur = $("#content");
      if (!next || !cur) return;
      var scrolls = $$("[data-keep-scroll], .inbox__scroll, .thread__body").map(function (el) { return el.scrollTop; });
      var msgs = $$("[data-form-msg]", cur).map(function (m) { return m.innerHTML; });
      cur.innerHTML = next.innerHTML;
      $$("[data-form-msg]", cur).forEach(function (m, i) { if (msgs[i]) m.innerHTML = msgs[i]; });
      $$("[data-keep-scroll], .inbox__scroll, .thread__body").forEach(function (el, i) { if (scrolls[i] != null) el.scrollTop = scrolls[i]; });
      var list = doc.querySelector("[data-bell-list]"); if (list && $("[data-bell-list]")) $("[data-bell-list]").innerHTML = list.innerHTML;
      drawCharts();
    }).catch(function () {});
  }
  function poll() {
    if (busy || d.hidden || !shell) return;
    busy = true;
    fetch("/api/live?since=" + seq, { credentials: "same-origin", headers: { Accept: "application/json" } }).then(function (r) {
      if (r.status === 401) { location.href = "/login"; return null; }
      return r.ok ? r.json() : null;
    }).then(function (j) {
      if (!j || !j.ok) return;
      Object.keys(j.counts).forEach(function (k) { setCount(k, j.counts[k]); });
      var changed = j.seq > seq || (j.stamp && shell.dataset.stamp && j.stamp !== shell.dataset.stamp);
      if (j.alerts && j.alerts.length && seq > 0) j.alerts.forEach(toast);
      seq = Math.max(seq, j.seq);
      if (j.stamp) shell.dataset.stamp = j.stamp;
      if (changed) softRefresh();
    }).catch(function () {}).then(function () { busy = false; });
  }
  function startLive() {
    if (!shell) return;
    clearInterval(timer);
    timer = setInterval(poll, 20000);
    setTimeout(poll, 1500);
  }
  d.addEventListener("visibilitychange", function () { if (!d.hidden) poll(); });

  // ---------------------------------------------------------------- charts (one series, thin columns, 4px rounded tops)
  function niceTicks(max) {
    var m = Math.max(1, max), raw = m / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = Math.max(1, Math.round([1, 2, 5, 10].map(function (k) { return k * mag; }).find(function (x) { return x >= raw; })));
    var out = []; for (var t = 0; t <= Math.ceil(m / step) * step; t += step) out.push(t);
    return out;
  }
  var fmt = function (n) { return new Intl.NumberFormat("en-US").format(n); };
  function barPath(x, y, w, h, base) {
    var r = Math.min(4, w / 2, h); if (h <= 0) return "";
    return "M" + x + "," + base + " V" + (y + r) + " Q" + x + "," + y + " " + (x + r) + "," + y + " H" + (x + w - r) + " Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + " V" + base + " Z";
  }
  function drawChart(el) {
    var data; try { data = JSON.parse(el.dataset.chart); } catch (e) { return; }
    var height = Number(el.dataset.height || 200), unit = el.dataset.unit || "";
    var w = Math.max(260, Math.round(el.getBoundingClientRect().width));
    var padL = 34, padR = 6, padT = 10, padB = 24, iw = w - padL - padR, ih = height - padT - padB, base = padT + ih;
    var max = Math.max.apply(null, [0].concat(data.map(function (x) { return x.value; })));
    var ticks = niceTicks(Math.max(max, 1)), top = ticks[ticks.length - 1] || 1;
    var slot = iw / Math.max(1, data.length), bw = Math.max(3, Math.min(24, slot - 4));
    var every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(iw / 58))));
    var s = '<svg viewBox="0 0 ' + w + " " + height + '" width="' + w + '" height="' + height + '" aria-hidden="true"><g class="grid">';
    ticks.forEach(function (t) { var y = base - (t / top) * ih; s += '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + y + '" y2="' + y + '"/>'; });
    s += '</g><g class="axis">';
    ticks.forEach(function (t) { s += '<text x="' + (padL - 8) + '" y="' + (base - (t / top) * ih + 4) + '" text-anchor="end">' + fmt(t) + "</text>"; });
    data.forEach(function (x, i) { if (i % every === 0) s += '<text x="' + (padL + i * slot + slot / 2) + '" y="' + (height - 6) + '" text-anchor="middle">' + esc(x.label) + "</text>"; });
    s += "</g>";
    data.forEach(function (x, i) {
      var h = (x.value / top) * ih, bx = padL + i * slot + (slot - bw) / 2;
      s += '<g><rect class="hit" data-i="' + i + '" x="' + (padL + i * slot) + '" y="' + padT + '" width="' + slot + '" height="' + ih + '"/><path class="bar" pointer-events="none" d="' + barPath(bx, base - h, bw, h, base) + '"/></g>';
    });
    s += "</svg>";
    el.innerHTML = s + '<div class="tip" hidden></div>';
    var tip = el.querySelector(".tip");
    $$(".hit", el).forEach(function (r) {
      var on = function () {
        var i = Number(r.dataset.i), x = data[i];
        $$(".bar", el).forEach(function (b) { b.classList.remove("is-on"); });
        r.nextSibling.classList.add("is-on");
        tip.hidden = false;
        tip.style.left = (padL + i * slot + slot / 2) + "px";
        tip.style.top = (base - (x.value / top) * ih) + "px";
        tip.innerHTML = "<b>" + fmt(x.value) + "</b> " + esc(unit) + " · " + esc(x.title || x.label);
      };
      var off = function () { tip.hidden = true; r.nextSibling.classList.remove("is-on"); };
      r.addEventListener("mouseenter", on); r.addEventListener("mouseleave", off);
      r.addEventListener("touchstart", on, { passive: true });
    });
    el.dataset.w = String(w);
  }
  var ro = "ResizeObserver" in window ? new ResizeObserver(function (entries) {
    entries.forEach(function (en) { var el = en.target; if (Math.abs(Math.round(en.contentRect.width) - Number(el.dataset.w || 0)) > 4) drawChart(el); });
  }) : null;
  function drawCharts() { $$("[data-chart]").forEach(function (el) { drawChart(el); if (ro) ro.observe(el); }); }

  // ---------------------------------------------------------------- email HTML in a sandboxed frame (no scripts)
  d.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-html-toggle]"); if (!b) return;
    var box = b.parentElement, frame = box.querySelector("iframe");
    if (frame) { frame.remove(); b.textContent = "Show original formatting"; b.setAttribute("aria-expanded", "false"); return; }
    var html = box.dataset.html; if (html == null) return;
    frame = d.createElement("iframe");
    frame.className = "msg__html";
    frame.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox allow-same-origin");
    frame.title = "Email with its original formatting";
    frame.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src \'none\'; object-src \'none\'; form-action \'none\'"><base target="_blank"><style>body{margin:12px;font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#0c0e0d;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>' + html + "</body></html>";
    frame.addEventListener("load", function () { try { frame.style.height = Math.min(1400, frame.contentDocument.body.scrollHeight + 30) + "px"; } catch (x) { frame.style.height = "600px"; } });
    box.appendChild(frame);
    b.textContent = "Hide original formatting"; b.setAttribute("aria-expanded", "true");
  });

  // ---------------------------------------------------------------- browser notifications (Settings page)
  function b64ToBytes(s) { var p = "=".repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, function (c) { return c.charCodeAt(0); }); }
  function pushUI() {
    var box = $("[data-push]"); if (!box) return;
    var key = box.dataset.push, msg = $("[data-push-msg]", box);
    var show = function (state) { $$("[data-push-state]", box).forEach(function (el) { el.hidden = el.dataset.pushState.split(" ").indexOf(state) < 0; }); };
    var say = function (text, bad) { msg.hidden = !text; msg.className = "alert " + (bad ? "alert--bad" : "alert--good"); msg.textContent = text || ""; };
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return show("unsupported");
    if (Notification.permission === "denied") return show("blocked");
    navigator.serviceWorker.getRegistration("/").then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).then(function (sub) { show(sub ? "on" : "off"); }).catch(function () { show("off"); });
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-act]"); if (!b) return;
      var act = b.dataset.act;
      if (act === "on") {
        say("");
        Notification.requestPermission().then(function (perm) {
          if (perm !== "granted") { show(perm === "denied" ? "blocked" : "off"); throw null; }
          return navigator.serviceWorker.register("/sw.js", { scope: "/" });
        }).then(function () { return navigator.serviceWorker.ready; }).then(function (reg) {
          return reg.pushManager.getSubscription().then(function (old) { return old || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }); });
        }).then(function (sub) {
          return fetch("/api/push", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF": csrf() }, body: JSON.stringify(sub.toJSON()) });
        }).then(function (r) { if (!r.ok) throw new Error("Could not save this browser."); show("on"); say("Browser notifications are on for this browser."); })
          .catch(function (err) { if (err) say(err.message || "Could not turn them on.", true); });
      }
      if (act === "off") {
        navigator.serviceWorker.getRegistration("/").then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).then(function (sub) {
          if (!sub) return;
          return fetch("/api/push", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF": csrf() }, body: JSON.stringify({ endpoint: sub.endpoint }) }).then(function () { return sub.unsubscribe(); });
        }).then(function () { show("off"); say("Browser notifications are off for this browser."); });
      }
      if (act === "test") {
        fetch("/api/push", { method: "PUT", credentials: "same-origin", headers: { "X-CSRF": csrf() } }).then(function (r) { return r.json(); })
          .then(function (j) { say(j.ok ? "Test sent. It should appear in a moment." : (j.error || "The test could not be sent."), !j.ok); });
      }
    });
  }

  function init() {
    var fl = $(".flash");
    if (fl && fl.dataset.flash === "good") setTimeout(function () { fl.remove(); }, 7000);
    paintThemeButton();
    drawCharts();
    pushUI();
    startLive();
    // a reply box gets focus back after sending
    var t = $("textarea[data-send]"); if (t && location.hash === "#reply") t.focus();
  }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", init); else init();
})();
