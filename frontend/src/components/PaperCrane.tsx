/* Hạc giấy origami trắng bay trong nền vũ trụ (kiểu video mẫu).
   Cánh trên + cánh dưới vỗ bằng CSS (class crane-wing-high/low). */
export default function PaperCrane() {
  return (
    <svg viewBox="0 0 120 90" className="paper-crane-svg" aria-hidden="true">
      {/* đuôi */}
      <polygon points="48,52 12,44 28,60" fill="#E0E7FF" stroke="#BFDBFE" strokeWidth="1" />
      {/* thân */}
      <polygon points="46,52 62,36 84,46 62,64" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="1" />
      {/* cánh dưới */}
      <g className="crane-wing-low">
        <polygon points="58,54 74,76 42,60" fill="#DBEAFE" stroke="#BFDBFE" strokeWidth="1" />
      </g>
      {/* cổ + đầu */}
      <polygon points="66,40 88,14 92,18 74,46" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="1" />
      {/* mỏ */}
      <polygon points="88,14 98,18 89,21" fill="#F8FAFC" stroke="#BFDBFE" strokeWidth="1" />
      {/* cánh trên */}
      <g className="crane-wing-high">
        <polygon points="56,42 44,10 80,36" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="1" />
      </g>
    </svg>
  );
}
