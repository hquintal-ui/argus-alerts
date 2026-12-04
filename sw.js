const API = 'https://hughes-quintal.app.n8n.cloud/webhook/argus-alert/api';
const VAPID = 'BAV-JJrsOC-OuJXGbslsnKK3-GK8Kl0gtFp1VL91bTVXwiGSuITKXMR9kFnHHFmy-M00Ccsw7xeVA8SoYpVrvQo';
const SCOPE = self.registration.scope;
const ICON = SCOPE + 'icon-192.png';
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

function appUrl(d) {
  return SCOPE + '?t=' + encodeURIComponent(d.t || '') + (d.alert_id ? '&a=' + encodeURIComponent(d.alert_id) : '');
}

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Argus alert', body: e.data ? e.data.text() : '' }; }
  var opts = {
    body: d.body || '',
    tag: d.tag || 'argus',
    renotify: true,
    requireInteraction: !!d.actions,
    icon: ICON,
    vibrate: [500, 200, 500, 200, 500],
    data: d,
    timestamp: Date.now()
  };
  if (d.actions) {
    opts.actions = [
      { action: 'on_it', title: "Yes, I'm on it" },
      { action: 'cant', title: "No, I can't" }
    ];
  }
  e.waitUntil(self.registration.showNotification(d.title || 'Argus alert', opts));
});

function openApp(d) {
  var url = appUrl(d);
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(SCOPE) === 0 && 'focus' in c) {
        if ('navigate' in c) { c.navigate(url).catch(function () {}); }
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  });
}

self.addEventListener('notificationclick', function (e) {
  var n = e.notification;
  var d = n.data || {};
  n.close();
  if ((e.action === 'on_it' || e.action === 'cant') && d.alert_id && d.t) {
    e.waitUntil(
      fetch(API, {
        method: 'POST',
        body: new URLSearchParams({ payload: JSON.stringify({ t: d.t, action: 'respond', alert_id: d.alert_id, answer: e.action }) })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          // Short confirmation that clears itself, so it doesn't sit in the tray or the icon badge.
          var tag = d.tag || 'argus';
          return self.registration.showNotification(res.title || 'Argus', {
            body: res.message || '', tag: tag, icon: ICON, silent: true,
            data: { t: d.t, alert_id: d.alert_id, tag: d.tag }
          }).then(function () { return new Promise(function (ok) { setTimeout(ok, 6000); }); })
            .then(function () { return self.registration.getNotifications({ tag: tag }); })
            .then(function (ns) { ns.forEach(function (x) { if (!(x.data && x.data.actions)) x.close(); }); });
        })
        .catch(function () { return openApp(d); })
    );
  } else {
    e.waitUntil(openApp(d));
  }
});

function b64ToBytes(s) {
  var pad = '='.repeat((4 - s.length % 4) % 4);
  var raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  var out = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

self.addEventListener('pushsubscriptionchange', function (e) {
  e.waitUntil(
    caches.open('argus-alert').then(function (c) { return c.match(SCOPE + 'token'); })
      .then(function (r) { return r ? r.text() : ''; })
      .then(function (t) {
        if (!t) return;
        return self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID) })
          .then(function (sub) {
            return fetch(API, {
              method: 'POST',
              body: new URLSearchParams({ payload: JSON.stringify({ t: t, action: 'subscribe', subscription: sub.toJSON(), device: 'renewed' }) })
            });
          });
      })
  );
});
