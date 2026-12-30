// Editorial medallion mark for Lira — geometric lyre inside an engraved
// radio-dial seal. Zero raster AI portraits; crisp at 28px–88px.
const DIAL_TICKS = Array.from({ length: 12 }, (_, idx) => idx * 30);

export function CalmLiraFace({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      width="100%"
      height="100%"
      fill="none"
      aria-hidden="true"
      data-lira-medallion
    >
      <circle cx="32" cy="32" r="32" fill="#2c2420" />
      <circle cx="32" cy="32" r="28" fill="none" stroke="#e9c893" strokeOpacity="0.34" strokeWidth="0.9" />
      <circle cx="32" cy="32" r="23.5" fill="#9f432c" />
      <circle cx="32" cy="32" r="23.5" fill="none" stroke="#f7e8ca" strokeOpacity="0.52" strokeWidth="0.9" />
      <circle cx="32" cy="32" r="19" fill="none" stroke="#f7e8ca" strokeOpacity="0.2" strokeWidth="0.7" strokeDasharray="1.5 2.5" />
      <g stroke="#f0d2a0" strokeOpacity="0.55" strokeWidth="0.9" strokeLinecap="round">
        {DIAL_TICKS.map((deg) => (
          <line
            key={deg}
            x1="32"
            y1="2.8"
            x2="32"
            y2={deg % 90 === 0 ? '6.2' : '5.1'}
            transform={`rotate(${deg} 32 32)`}
          />
        ))}
      </g>
      {/* Approved geometric lyre centered in seal */}
      <g transform="translate(15.5 14.5) scale(1.375)">
        <path
          d="M9.7 9.6v6.7M12 9.6v7.4M14.3 9.6v6.7"
          fill="none"
          stroke="#fff5e2"
          strokeWidth="0.95"
          strokeLinecap="round"
          opacity="0.82"
        />
        <path
          d="M6.8 9h10.4"
          fill="none"
          stroke="#fff5e2"
          strokeWidth="1.45"
          strokeLinecap="round"
        />
        <path
          d="M8.7 19C6.5 15.3 5.5 11.9 5.5 8.7c0-2.1 1.1-3.4 2.8-3.4"
          fill="none"
          stroke="#fff5e2"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15.3 19c2.2-3.7 3.2-7.1 3.2-10.3 0-2.1-1.1-3.4-2.8-3.4"
          fill="none"
          stroke="#fff5e2"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
