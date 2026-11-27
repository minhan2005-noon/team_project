/* Service worker PWA cho Ban do diem ngap.
   - Chi cache tile ban do Esri / OpenStreetMap theo kieu stale-while-revalidate:
     tra tile trong cache ngay (ban do mo nhanh khi offline), dong thoi tai
     ban moi o nen de lan sau dung.
   - GIOI HAN DUNG LUONG: toi da 200 tile trong cache (MAX_TILE_ENTRIES).
     Moi lan them tile moi ma vuot gioi han thi xoa tile cu nhat truoc, nen
     cache khong phi to vo han tren may nguoi dung. Uoc tinh 200 tile
     khoang vai MB tuy muc zoom.
   - Khong cache API, khong cache trang HTML: du lieu bao cao phai luon moi,
     neu mat mang thi app hien trang thai "Mat ket noi" nhu cu. */

const TILE_CACHE = "flood-tiles-v1";
const MAX_TILE_ENTRIES = 200;
const TILE_HOSTS = ["server.arcgisonline.com", "tile.openstreetmap.org"];

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n !== TILE_CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

async function trimTileCache(cache) {
  const keys = await cache.keys();
  let excess = keys.length - MAX_TILE_ENTRIES;
  let i = 0;
  while (excess > 0 && i < keys.length) {
    await cache.delete(keys[i]);
    i++;
    excess--;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(TILE_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(async (response) => {
      if (response && response.ok) {
        await cache.put(request, response.clone());
        await trimTileCache(cache);
      }
      return response;
    })
    .catch(() => undefined);
  if (cached) {
    void network;
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }
  if (!TILE_HOSTS.includes(url.hostname)) return;
  event.respondWith(staleWhileRevalidate(event.request));
});
