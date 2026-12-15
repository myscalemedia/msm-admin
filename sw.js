// Service worker: shows push notifications and opens the right page when one is clicked.
self.addEventListener("push", function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: "My Scale Media", body: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(data.title || "My Scale Media", {
    body: data.body || "", icon: "/assets/icon-192.png", badge: "/assets/icon-192.png", data: { link: data.link || "/" }, tag: data.link || undefined, renotify: Boolean(data.link),
  }));
});
self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var link = new URL((event.notification.data && event.notification.data.link) || "/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (all) {
    for (var i = 0; i < all.length; i++) if (all[i].url.indexOf(self.location.origin) === 0) { var c = all[i]; return (c.navigate ? c.navigate(link).catch(function () {}) : Promise.resolve()).then(function () { return c.focus(); }); }
    return self.clients.openWindow(link);
  }));
});
