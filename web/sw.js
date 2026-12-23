'use strict';

var CACHE = 'eta-v1';
var WAIT  = 2000;

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(['./']); })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE; })
            .map(function (k) { return caches.delete(k); })
      );
    })
  );
  self.clients.claim();
});

// Network first. With a poor signal the network may take very long, so after WAIT ms the
// offline copy is shown; the download goes on and the new version appears at the next start.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var cached  = caches.match(e.request);
  var network = fetch(e.request).then(function (res) {
    // Never keep an error page: it would replace the working offline copy.
    if (!res.ok) return res;
    var clone = res.clone();
    return caches.open(CACHE)
      .then(function (c) { return c.put(e.request, clone); })
      .catch(function () {})
      .then(function () { return res; });
  });
  var late = new Promise(function (resolve) { setTimeout(resolve, WAIT); })
    .then(function () { return cached; })
    .then(function (hit) { return hit || network; });

  e.waitUntil(network.catch(function () {}));
  e.respondWith(
    Promise.race([network, late]).catch(function () {
      return cached.then(function (hit) { return hit || Response.error(); });
    })
  );
});
