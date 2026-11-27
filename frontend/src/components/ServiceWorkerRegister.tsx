"use client";

import { useEffect } from "react";

/* Dang ky service worker chi phia client va chi o production: dang ky
   o dev gay rac cache khi sua code. Dang ky that bai (vd mo bang
   file:// hoac trinh duyet cu) thi bo qua, app van chay binh thuong. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      /* Khong dang ky duoc SW: bo qua, app chay nhu cu (khong offline). */
    });
  }, []);
  return null;
}
