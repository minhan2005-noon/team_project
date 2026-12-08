import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildWeeklyPdf } from "@/lib/weeklyPdf";
import { buildWeeklyReport, formatVnDateStamp } from "@/lib/weeklyReport";

/* GET /api/admin/weekly-report — Xuất báo cáo tuần ra PDF (08/12/2026).
   Chỉ quản trị viên mới gọi được: chưa đăng nhập -> 401, tài khoản
   thường -> 403. Không gửi PDF đi đâu cả — chỉ trả file để trình
   duyệt tải về khi admin bấm nút "Xuất báo cáo tuần (PDF)".
   Số liệu thật từ DB: báo cáo tạo trong 7 ngày qua (tính từ lúc xuất),
   gồm cả báo đang chờ duyệt / bị từ chối để admin đối chiếu. */

export const dynamic = "force-dynamic";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
  if (!session?.user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }
  const role = (session.user as { role?: unknown } | undefined)?.role;
  if (role !== "ADMIN") {
    return NextResponse.json({ error: "Bạn không có quyền xuất báo cáo này." }, { status: 403 });
  }

  const to = new Date();
  const from = new Date(to.getTime() - WEEK_MS);
  const rows = await prisma.floodReport.findMany({
    where: { createdAt: { gte: from, lte: to } },
    select: { id: true, address: true, waterLevelCm: true, status: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const data = buildWeeklyReport(rows, from, to);
  const pdf = buildWeeklyPdf(data);
  const stamp = formatVnDateStamp(to);
  return new NextResponse(pdf, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="bao-cao-ngap-tuan-${stamp}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
