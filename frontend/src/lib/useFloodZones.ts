"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchFloodZones, type FloodZone } from "./reports";

/* Vung hay ngap (05/12/2026): tai 1 lan khi mo ban do roi dong bo lai
   moi 5 phut — vung chi doi khi co bao cao moi duoc duyet nen khong can
   dong bo 15 giay nhu danh sach bao cao. */
export function useFloodZones(live: boolean) {
  const [zones, setZones] = useState<FloodZone[]>([]);
  const [loadError, setLoadError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const { zones } = await fetchFloodZones();
      setZones(zones);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Chưa tải được vùng hay ngập.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    let timer: number;
    async function tick() {
      await refresh();
      if (active && live) timer = window.setTimeout(tick, 300000);
    }
    if (live) void tick();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [live, refresh]);

  return { zones, loadError, refresh };
}
