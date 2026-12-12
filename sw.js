/* © 2026 NOPPAKKU. 건설현장 안전일지 생성기 오프라인 서비스워커 */
var APP_VERSION = 'v1.19';
var BUILD_HASH = 'cee21b60fbf9';
var CACHE_PREFIX = 'safety-log-cache-';
var CACHE_NAME = CACHE_PREFIX + APP_VERSION + '-' + BUILD_HASH;
var NAV_TIMEOUT_MS = 3000;

var PRECACHE_URLS = [
  './',
  './index.html',
  './guide.html',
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

function isGuidePath(pathname) {
  return /(?:^|\/)guide\.html$/i.test(pathname || '');
}

function matchCachedAppFallback(req, isGuide) {
  return caches.match(req, { ignoreSearch: true }).then(function(hit) {
    if (hit) return hit;
    if (isGuide) return caches.match('./guide.html');
    return caches.match('./index.html');
  }).then(function(hit2) {
    if (hit2) return hit2;
    return isGuide ? caches.match('./guide.html') : caches.match('./');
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

  var isGuide = isGuidePath(reqUrl.pathname);
  var isNavigate = req.mode === 'navigate' ||
    (req.headers && (req.headers.get('accept') || '').indexOf('text/html') !== -1);

  if (isNavigate) {
    var cacheTaskPromise = Promise.resolve();
    var netPromise = fetch(req).then(function(res) {
      if (res && res.ok) {
        var copy = res.clone();
        cacheTaskPromise = caches.open(CACHE_NAME).then(function(cache) {
          if (isGuide) {
            return cache.put('./guide.html', copy);
          }
          return Promise.all([
            cache.put('./index.html', copy.clone()),
            cache.put('./', copy)
          ]);
        }).catch(function() {});
        return { ok: true, res: res };
      }
      return { ok: false, res: res };
    }).catch(function() {
      return { ok: false, res: null };
    });

    // 늦게 도착한 네트워크 응답도 캐시에 저장될 때까지 서비스워커 유지
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(netPromise.then(function() { return cacheTaskPromise; }, function() {}));
    }

    event.respondWith(
      new Promise(function(resolve) {
        var settled = false;
        var timerId = null;
        var finish = function(response) {
          if (settled) return;
          settled = true;
          if (timerId !== null) {
            clearTimeout(timerId);
            timerId = null;
          }
          resolve(response);
        };

        timerId = setTimeout(function() {
          timerId = null;
          if (settled) return;
          matchCachedAppFallback(req, isGuide).then(function(cached) {
            if (cached) {
              finish(cached);
            }
          }).catch(function() {});
        }, NAV_TIMEOUT_MS);

        netPromise.then(function(outcome) {
          if (settled) return;
          if (outcome.ok && outcome.res) {
            finish(outcome.res);
            return;
          }
          // 503 등 서버 오류·네트워크 실패 시 캐시된 오프라인 화면으로 복귀
          matchCachedAppFallback(req, isGuide).then(function(cached) {
            finish(cached || outcome.res || undefined);
          }).catch(function() {
            finish(outcome.res || undefined);
          });
        });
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
