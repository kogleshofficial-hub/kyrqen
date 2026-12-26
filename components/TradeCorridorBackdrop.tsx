export default function TradeCorridorBackdrop() {
  return (
    <div className="trade-corridor-backdrop" aria-hidden="true">
      <svg viewBox="0 0 1200 560" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="trade-grid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M48 0H0V48" fill="none" stroke="currentColor" strokeOpacity=".22" strokeWidth=".7" />
          </pattern>
          <linearGradient id="trade-corridor" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
            <stop offset="50%" stopColor="#38BDF8" stopOpacity=".85" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="1200" height="560" fill="url(#trade-grid)" />
        <path className="corridor-arc" d="M70 390C230 110 440 80 605 235S930 435 1130 120" />
        <path className="corridor-arc corridor-arc-secondary" d="M80 185C310 420 530 435 730 245S990 110 1130 330" />
        <path className="corridor-route" d="M385 330Q510 205 635 255T900 205" stroke="url(#trade-corridor)" />
        <path className="corridor-route corridor-route-secondary" d="M635 255Q770 85 900 205T1080 355" stroke="url(#trade-corridor)" />
        {[
          { x: 385, y: 330, code: "MYPKG" },
          { x: 505, y: 285, code: "SGSIN" },
          { x: 635, y: 255, code: "CNSHA" },
          { x: 790, y: 230, code: "KRPUS" },
          { x: 900, y: 205, code: "NLRTM" },
          { x: 1080, y: 355, code: "USLAX" }
        ].map((point) => (
          <g key={point.code} className="corridor-waypoint">
            <circle cx={point.x} cy={point.y} r="4" />
            <circle cx={point.x} cy={point.y} r="10" className="corridor-waypoint-ring" />
            <text x={point.x + 12} y={point.y - 10}>{point.code}</text>
          </g>
        ))}
      </svg>
      <span className="corridor-backdrop-label telemetry">GLOBAL TRADE CORRIDORS / ILLUSTRATIVE ROUTE GRAPHIC · NOT LIVE TRACKING</span>
    </div>
  );
}
