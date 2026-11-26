/* Lồng đèn phát sáng kiểu video mẫu: mái ngói 2 tầng + lồng nan + lõi sáng
   ở giữa, treo ở góc dưới trang auth, đung đưa nhẹ, lõi sáng thở theo nhịp.
   Ánh sáng trong đèn chuyền màu vàng rồi búng ra màu xanh (chu kỳ 4s):
   lõi vàng → chớp xanh + vòng sáng xanh bung ra ngoài → trở lại vàng.
   Khi nhả thẻ (leaving = false), vòng xung kích bung ra từ lồng đèn 1 lần. */
export default function LanternCage({ leaving }: { leaving: boolean }) {
  return (
    <div className="lantern-cage" aria-hidden="true">
      <svg viewBox="0 0 120 170" className="lantern-cage-svg">
        <defs>
          <radialGradient id="lanternCoreYellow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#F59E0B" />
          </radialGradient>
          <radialGradient id="lanternCoreBlue" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#BAE6FD" />
            <stop offset="100%" stopColor="#38BDF8" />
          </radialGradient>
        </defs>
        {/* móc treo */}
        <circle cx="60" cy="10" r="6" fill="none" stroke="#93C5FD" strokeWidth="2" />
        <line x1="60" y1="16" x2="60" y2="26" stroke="#93C5FD" strokeWidth="2" />
        {/* mái ngói 2 tầng */}
        <polygon points="48,28 72,28 78,40 42,40" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="1.5" />
        <polygon points="38,42 82,42 92,56 28,56" fill="#BFDBFE" stroke="#93C5FD" strokeWidth="1.5" />
        {/* hào quang quanh lõi (đổi màu theo chu kỳ vàng → xanh) */}
        <circle className="lantern-halo" cx="60" cy="92" r="22" fill="rgba(253,230,138,0.22)" />
        {/* lõi sáng: vàng rồi búng ra xanh */}
        <g className="lantern-core">
          <circle className="lantern-core-yellow" cx="60" cy="92" r="14" fill="url(#lanternCoreYellow)" />
          <circle className="lantern-core-blue" cx="60" cy="92" r="14" fill="url(#lanternCoreBlue)" />
        </g>
        {/* nan lồng */}
        <g stroke="#93C5FD" strokeWidth="2">
          <line x1="32" y1="58" x2="32" y2="122" />
          <line x1="46" y1="58" x2="46" y2="122" />
          <line x1="60" y1="58" x2="60" y2="122" />
          <line x1="74" y1="58" x2="74" y2="122" />
          <line x1="88" y1="58" x2="88" y2="122" />
        </g>
        {/* vành ngang */}
        <g fill="none" stroke="#93C5FD" strokeWidth="1.5">
          <ellipse cx="60" cy="72" rx="29" ry="6" />
          <ellipse cx="60" cy="92" rx="29" ry="6" />
          <ellipse cx="60" cy="112" rx="29" ry="6" />
        </g>
        {/* đế */}
        <polygon points="30,124 90,124 84,136 36,136" fill="#BFDBFE" stroke="#93C5FD" strokeWidth="1.5" />
        {/* tua rua */}
        <line x1="60" y1="136" x2="60" y2="150" stroke="#93C5FD" strokeWidth="2" />
        <circle cx="60" cy="155" r="4" fill="#F59E0B" />
      </svg>
      <span className="lantern-burst-ring" />
      {!leaving && <span className="lantern-release-ring" />}
    </div>
  );
}
