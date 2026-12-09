/* 운동 기록장 서비스 워커
 * 전략: Network-first — 온라인이면 항상 최신 파일(index.html·styles.css·app.js)을 받고 캐시를 갱신,
 *       오프라인이면 마지막으로 받은 화면을 캐시에서 연다.
 * 화면은 index.html + styles.css + app.js 세 파일로 나뉘어 있어 셋 다 사전 캐시한다.
 * supabase-js(CDN)는 따로 캐시에 담아 두어, 오프라인이어도 스크립트가 없어 앱이 깨지지 않게 한다.
 */
const CACHE = "sports-log-v1.1.1";
const RUNTIME = "sports-log-runtime-v1.1.1";
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "./icon-v2-180.png",
  "./icon-v2-192.png",
  "./icon-v2-512.png"
];
// 오프라인에서도 다시 쓸 수 있게 담아 두는 외부 스크립트(스타일) 호스트
const CDN_HOSTS = ["cdn.jsdelivr.net"];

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
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // 같은 앱 파일: 네트워크 우선, 실패하면 캐시
  if (sameOrigin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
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
    return;
  }

  // CDN 스크립트·스타일: 네트워크 우선, 실패하면 담아 둔 사본
  if (CDN_HOSTS.includes(url.host)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches
              .open(RUNTIME)
              .then((cache) => cache.put(req, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error()))
    );
    return;
  }

  // Supabase API·Realtime 등 나머지 요청은 서비스 워커가 손대지 않는다.
});
