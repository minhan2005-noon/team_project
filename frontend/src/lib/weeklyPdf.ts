/* Vẽ báo cáo tuần ra PDF bằng jsPDF + font Noto Sans đã nhúng
   (xem pdfFont.ts) để hiển thị đúng dấu tiếng Việt.
   Chỉ nhận số liệu đã tổng hợp sẵn — không truy cập DB hay mạng. */

import { jsPDF } from "jspdf";
import { NOTO_SANS_BOLD_BASE64, NOTO_SANS_REGULAR_BASE64 } from "./pdfFont";
import {
  formatVnDate,
  formatVnDateTime,
  statusLabel,
  type WeeklyReportData,
} from "./weeklyReport";

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN_X = 16;
const MARGIN_TOP = 16;
const MARGIN_BOTTOM = 18;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const NAVY: [number, number, number] = [11, 36, 71];
const MUTED: [number, number, number] = [90, 100, 115];
const ROW_ALT: [number, number, number] = [240, 247, 255];
const LINE: [number, number, number] = [200, 210, 220];

function createDoc(): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  doc.addFileToVFS("NotoSans-Regular.ttf", NOTO_SANS_REGULAR_BASE64);
  doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
  doc.addFileToVFS("NotoSans-Bold.ttf", NOTO_SANS_BOLD_BASE64);
  doc.addFont("NotoSans-Bold.ttf", "NotoSans", "bold");
  doc.setFont("NotoSans", "normal");
  return doc;
}

function sectionTitle(doc: jsPDF, y: number, text: string): number {
  doc.setFont("NotoSans", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  doc.text(text, MARGIN_X, y);
  doc.setDrawColor(14, 165, 233);
  doc.setLineWidth(0.6);
  doc.line(MARGIN_X, y + 2, MARGIN_X + CONTENT_WIDTH, y + 2);
  return y + 8;
}

function bodyLine(doc: jsPDF, y: number, label: string, value: string): number {
  doc.setFont("NotoSans", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  doc.text(label, MARGIN_X, y);
  doc.setFont("NotoSans", "bold");
  doc.text(value, MARGIN_X + doc.getTextWidth(label) + 2, y);
  return y + 7;
}

interface TableColumn {
  header: string;
  width: number;
}

/* Vẽ bảng có bọc dòng + ngắt trang. Trả về y sau bảng. */
function drawTable(
  doc: jsPDF,
  y: number,
  columns: TableColumn[],
  rows: string[][],
): number {
  const fontSize = 10;
  const lineHeight = 5;
  const padY = 2;
  const padX = 2;
  const headerHeight = 8;

  const drawHeader = (atY: number) => {
    doc.setFillColor(...NAVY);
    doc.setDrawColor(...LINE);
    doc.rect(MARGIN_X, atY, CONTENT_WIDTH, headerHeight, "FD");
    doc.setFont("NotoSans", "bold");
    doc.setFontSize(fontSize);
    doc.setTextColor(255, 255, 255);
    let x = MARGIN_X;
    for (const col of columns) {
      doc.text(col.header, x + padX, atY + 5.5);
      x += col.width;
    }
    return atY + headerHeight;
  };

  let cy = drawHeader(y);
  doc.setFont("NotoSans", "normal");
  doc.setFontSize(fontSize);

  rows.forEach((row, rowIndex) => {
    const cells = row.map((cell, i) =>
      doc.splitTextToSize(cell, columns[i].width - padX * 2),
    );
    const lines = Math.max(...cells.map((c) => c.length));
    const rowHeight = lines * lineHeight + padY * 2;
    if (cy + rowHeight > PAGE_HEIGHT - MARGIN_BOTTOM) {
      doc.addPage();
      cy = drawHeader(MARGIN_TOP);
      doc.setFont("NotoSans", "normal");
      doc.setFontSize(fontSize);
    }
    if (rowIndex % 2 === 1) doc.setFillColor(...ROW_ALT);
    else doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...LINE);
    doc.rect(MARGIN_X, cy, CONTENT_WIDTH, rowHeight, "FD");
    doc.setTextColor(...NAVY);
    let x = MARGIN_X;
    cells.forEach((cellLines, i) => {
      doc.text(cellLines, x + padX, cy + padY + 3.5);
      x += columns[i].width;
    });
    cy += rowHeight;
  });
  return cy + 4;
}

function emptyNote(doc: jsPDF, y: number, text: string): number {
  doc.setFont("NotoSans", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...MUTED);
  doc.text(text, MARGIN_X, y);
  return y + 8;
}

export function buildWeeklyPdf(data: WeeklyReportData): ArrayBuffer {
  const doc = createDoc();

  /* Tiêu đề. */
  doc.setFont("NotoSans", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...NAVY);
  doc.text("BÁO CÁO NGẬP TUẦN", MARGIN_X, MARGIN_TOP + 2);
  doc.setFont("NotoSans", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...MUTED);
  doc.text("Bản đồ điểm ngập do người dân báo — TP.HCM", MARGIN_X, MARGIN_TOP + 9);
  doc.text(
    `Kỳ báo cáo: ${formatVnDate(data.from)} – ${formatVnDate(data.to)}`,
    MARGIN_X,
    MARGIN_TOP + 16,
  );
  doc.text(`Xuất lúc: ${formatVnDateTime(data.to)}`, MARGIN_X, MARGIN_TOP + 23);

  let y = MARGIN_TOP + 32;

  /* 1. Tổng quan. */
  y = sectionTitle(doc, y, "1. Tổng quan 7 ngày qua");
  if (data.total === 0) {
    y = emptyNote(doc, y, "Không có báo cáo nào trong 7 ngày qua.");
  } else {
    y = bodyLine(doc, y, "Tổng số báo cáo mới:", String(data.total));
    y = bodyLine(doc, y, "Đã duyệt:", String(data.approved));
    y = bodyLine(doc, y, "Đã rút nước:", String(data.resolved));
    y = bodyLine(doc, y, "Đang chờ duyệt:", String(data.pending));
    y = bodyLine(doc, y, "Bị từ chối:", String(data.rejected));
    y += 2;
  }

  /* 2. Phường ngập nhiều nhất. */
  y = sectionTitle(doc, y, "2. Phường ngập nhiều nhất");
  if (data.topWards.length === 0) {
    y = emptyNote(doc, y, "Không có báo cáo nào trong 7 ngày qua.");
  } else {
    y = drawTable(
      doc,
      y,
      [
        { header: "Phường / Khu vực", width: 108 },
        { header: "Số báo", width: 30 },
        { header: "Sâu nhất", width: 40 },
      ],
      data.topWards.map((w) => [w.name, String(w.count), `${w.maxCm} cm`]),
    );
  }

  /* 3. Đường ngập sâu nhất. */
  y = sectionTitle(doc, y, "3. Đường ngập sâu nhất");
  if (data.topStreets.length === 0) {
    y = emptyNote(doc, y, "Không có báo cáo nào trong 7 ngày qua.");
  } else {
    y = drawTable(
      doc,
      y,
      [
        { header: "Đường", width: 108 },
        { header: "Số báo", width: 30 },
        { header: "Sâu nhất", width: 40 },
      ],
      data.topStreets.map((s) => [s.name, String(s.count), `${s.maxCm} cm`]),
    );
  }

  /* 4. Điểm ngập sâu nhất. */
  y = sectionTitle(doc, y, "4. Điểm ngập sâu nhất");
  if (data.topPoints.length === 0) {
    emptyNote(doc, y, "Không có báo cáo nào trong 7 ngày qua.");
  } else {
    drawTable(
      doc,
      y,
      [
        { header: "Địa chỉ", width: 88 },
        { header: "Mức nước", width: 24 },
        { header: "Thời gian", width: 38 },
        { header: "Trạng thái", width: 28 },
      ],
      data.topPoints.map((p) => [
        p.address,
        `${p.waterLevelCm} cm`,
        formatVnDateTime(p.createdAt),
        statusLabel(p.status),
      ]),
    );
  }

  /* Chân trang mọi trang: ghi chú ước lượng + số trang. */
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("NotoSans", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(
      "Mức nước do người dân ước lượng, không phải số đo cảm biến.",
      MARGIN_X,
      PAGE_HEIGHT - 10,
    );
    doc.text(
      `Trang ${i} / ${totalPages}`,
      PAGE_WIDTH - MARGIN_X,
      PAGE_HEIGHT - 10,
      { align: "right" },
    );
  }

  return doc.output("arraybuffer");
}
