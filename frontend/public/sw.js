// Service worker tam thoi KHONG chan request tile ban do.
// Ly do: ban SW cu (cai duoi CSP connect-src 'self') bi CSP chan fetch tile
// tu Esri/OSM nen ban do trang xoa; tile tai truc tiep qua <img> (img-src
// da cho phep) thi hien binh thuong. File nay thay the SW cu (doi byte de
// trinh duyet cai lai), xoa cache tile cu va chiem quyen ngay.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});
