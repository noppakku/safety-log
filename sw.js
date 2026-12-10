/* © 2026 NOPPAKKU. 건설현장 안전일지 생성기 오프라인 서비스워커 */
var APP_VERSION = 'v1.5';
var BUILD_HASH = '653acdc91276';
var CACHE_PREFIX = 'safety-log-cache-';
var CACHE_NAME = CACHE_PREFIX + APP_VERSION + '-' + BUILD_HASH;

var PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return Promise.all(
        PRECACHE_URLS.map(function(url) {
          return fetch(new Request(url, { cache: 'reload' })).then(function(res) {
            if (!res || !res.ok) throw new Error('프리캐시 응답 오류: ' + url + ' (' + (res ? res.status : 'none') + ')');
            return cache.put(url, res);
          });
        })
      );
    })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(key) {
          return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME;
        }).map(function(oldKey) {
          return caches.delete(oldKey);
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function(event) {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function matchCachedAppFallback(req) {
  return caches.match(req, { ignoreSearch: true }).then(function(hit) {
    if (hit) return hit;
    return caches.match('./index.html');
  }).then(function(hit2) {
    return hit2 || caches.match('./');
  });
}

self.addEventListener('fetch', function(event) {
  var req = event.request;
  if (!req || req.method !== 'GET') return;

  var reqUrl;
  try {
    reqUrl = new URL(req.url);
  } catch (e) {
    return;
  }
  if (reqUrl.origin !== self.location.origin) return;

  var isNavigate = req.mode === 'navigate' ||
    (req.headers && (req.headers.get('accept') || '').indexOf('text/html') !== -1);

  if (isNavigate) {
    event.respondWith(
      fetch(req).then(function(res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put('./index.html', copy.clone());
            cache.put('./', copy);
          }).catch(function() {});
          return res;
        }
        // 503 등 서버 오류 응답 시 캐시된 오프라인 앱 화면으로 복귀
        return matchCachedAppFallback(req).then(function(cached) {
          return cached || res;
        });
      }).catch(function() {
        return matchCachedAppFallback(req);
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function(cached) {
      if (cached) return cached;
      return fetch(req).then(function(res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(req, copy);
          }).catch(function() {});
        }
        return res;
      });
    })
  );
});
