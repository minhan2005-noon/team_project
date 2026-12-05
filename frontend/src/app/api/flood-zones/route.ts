import { NextRequest } from "next/server";
import { proxyToBackend } from "@/lib/backendProxy";

export const dynamic = "force-dynamic";

/* Vung hay ngap (05/12/2026): xem cong khai, khong can dang nhap —
   giong xem danh sach bao cao. */
export async function GET(request: NextRequest) {
  return proxyToBackend(request, "/api/flood-zones", "", true);
}
