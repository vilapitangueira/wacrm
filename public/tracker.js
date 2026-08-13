/*!
 * WACRM tracker.js — first-party visitor/session tracking + WhatsApp
 * click-to-track link enrichment.
 *
 * Install:
 *   <script src="https://YOUR_WACRM_DOMAIN/tracker.js" data-account="ACCOUNT_ID" async></script>
 *
 * WhatsApp CTAs must be plain anchors pointing at a tracking link
 * created in the CRM, marked with data-wa-track:
 *   <a href="https://YOUR_WACRM_DOMAIN/l/abc123..." data-wa-track>Falar no WhatsApp</a>
 *
 * Design constraint (non-negotiable): a WhatsApp click must ALWAYS
 * work, even if this script fails to load, fails to run, or the
 * network is down. Every enrichment here is best-effort and
 * synchronous-only on the click path — nothing here ever calls
 * preventDefault() and waits on a network response.
 */
(function () {
  "use strict";

  var scriptEl =
    document.currentScript ||
    (function () {
      var scripts = document.getElementsByTagName("script");
      return scripts[scripts.length - 1];
    })();

  var ACCOUNT_ID = scriptEl && scriptEl.getAttribute("data-account");
  if (!ACCOUNT_ID) {
    console.warn("[wacrm-tracker] missing data-account attribute — tracking disabled");
    return;
  }

  var COLLECT_URL = (function () {
    var explicit = scriptEl.getAttribute("data-collect-url");
    if (explicit) return explicit;
    var src = scriptEl.src || "";
    var origin = src ? src.split("/tracker.js")[0] : "";
    return origin + "/api/tracking/collect";
  })();

  var VISITOR_COOKIE = "wacrm_vid";
  var VISITOR_KEY = "wacrm_visitor_id";
  var SESSION_KEY = "wacrm_session_id";

  function uuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    // Fallback for older browsers — not cryptographically strong, but
    // only used as a tracking identifier, never a security token.
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function readCookie(name) {
    var match = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function writeCookie(name, value, days) {
    try {
      var expires = new Date(Date.now() + days * 864e5).toUTCString();
      document.cookie =
        name + "=" + encodeURIComponent(value) + "; expires=" + expires + "; path=/; SameSite=Lax";
    } catch {
      /* cookie write can fail under strict privacy settings — localStorage is the primary store */
    }
  }

  function getOrCreateVisitorId() {
    try {
      var stored = window.localStorage.getItem(VISITOR_KEY) || readCookie(VISITOR_COOKIE);
      if (stored) {
        window.localStorage.setItem(VISITOR_KEY, stored);
        writeCookie(VISITOR_COOKIE, stored, 365);
        return stored;
      }
    } catch {
      /* localStorage may be unavailable (privacy mode) — fall through to cookie-only */
    }
    var fresh = uuid();
    try {
      window.localStorage.setItem(VISITOR_KEY, fresh);
    } catch {}
    writeCookie(VISITOR_COOKIE, fresh, 365);
    return fresh;
  }

  function getOrCreateSessionId() {
    try {
      var stored = window.sessionStorage.getItem(SESSION_KEY);
      if (stored) return stored;
      var fresh = uuid();
      window.sessionStorage.setItem(SESSION_KEY, fresh);
      return fresh;
    } catch {
      return uuid();
    }
  }

  function paramsFromUrl() {
    var out = {};
    try {
      var url = new URL(window.location.href);
      [
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_term",
        "utm_content",
        "gclid",
        "fbclid",
        "gbraid",
        "wbraid",
      ].forEach(function (key) {
        var v = url.searchParams.get(key);
        if (v) out[key] = v;
      });
    } catch {}
    return out;
  }

  var visitorId = getOrCreateVisitorId();
  var sessionId = getOrCreateSessionId();

  function collectPayload() {
    var payload = {
      account_id: ACCOUNT_ID,
      visitor_id: visitorId,
      session_id: sessionId,
      url: window.location.href,
      title: document.title,
      referrer: document.referrer || null,
      user_agent: navigator.userAgent,
      vendor: navigator.vendor || null,
      language: navigator.language,
      timezone: (function () {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return null;
        }
      })(),
      screen_width: window.screen ? window.screen.width : null,
      screen_height: window.screen ? window.screen.height : null,
      landing_page: window.location.href,
    };
    var utms = paramsFromUrl();
    for (var k in utms) payload[k] = utms[k];
    return payload;
  }

  function sendCollect() {
    var payload = collectPayload();
    try {
      var body = JSON.stringify(payload);
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: "application/json" });
        var sent = navigator.sendBeacon(COLLECT_URL, blob);
        if (sent) return;
      }
      fetch(COLLECT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body,
        keepalive: true,
        mode: "cors",
      }).catch(function () {
        /* network failure — page views are best-effort, never block anything on this */
      });
    } catch {
      /* tracking must never throw into the host page */
    }
  }

  // Fire the page-view collect as soon as the visitor/session IDs
  // exist — never gates on, or is gated by, any WhatsApp CTA.
  sendCollect();

  // Enrich WhatsApp CTAs with visitor/session context. This mutates
  // the href SYNCHRONOUSLY before the browser navigates — no
  // preventDefault, no async wait, so the link works identically to a
  // plain <a href> even if this handler never ran at all.
  function enrichLink(anchor) {
    try {
      var href = anchor.getAttribute("href");
      if (!href) return;
      var url = new URL(href, window.location.href);
      url.searchParams.set("vid", visitorId);
      url.searchParams.set("sid", sessionId);
      anchor.setAttribute("href", url.toString());
    } catch {
      /* malformed href — leave it untouched, the link still works */
    }
  }

  function enrichAllLinks() {
    var links = document.querySelectorAll("a[data-wa-track]");
    for (var i = 0; i < links.length; i++) enrichLink(links[i]);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", enrichAllLinks);
  } else {
    enrichAllLinks();
  }

  // Also enrich just-in-time on click, in case a link was added to
  // the DOM dynamically after the initial pass (SPA navigation, etc.)
  // — still synchronous, still never blocks the click.
  document.addEventListener(
    "click",
    function (evt) {
      var target = evt.target;
      while (target && target !== document) {
        if (target.tagName === "A" && target.hasAttribute("data-wa-track")) {
          enrichLink(target);
          break;
        }
        target = target.parentNode;
      }
    },
    true,
  );

  window.wacrmTracker = { visitorId: visitorId, sessionId: sessionId };
})();
