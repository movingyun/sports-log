/* 운동 기록장 서비스 워커
 * 전략: Network-first — 온라인이면 항상 최신 index.html을 받고 캐시를 갱신,
 *       오프라인이면 마지막으로 받은 화면을 캐시에서 연다.
 * 앱 화면(index.html) 하나에 모든 코드가 들어 있어서 예전 화면이 남지 않는다.
 */
const CACHE = "sports-log-v10";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-v2-180.png",
  "./icon-v2-192.png",
  "./icon-v2-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const sameOrigin = new URL(req.url).origin === self.location.origin;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && sameOrigin) {
          const copy = res.clone();
          caches
            .open(CACHE)
            .then((cache) => cache.put(req, copy))
            .catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then((hit) => {
          if (hit) return hit;
          if (req.mode === "navigate") return caches.match("./index.html").then((page) => page || Response.error());
          return Response.error();
        })
      )
  );
});
