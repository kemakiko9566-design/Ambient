export function DockOutline() {
  return <svg className="dock-outline" aria-hidden="true">
    <defs>
      <linearGradient id="ambient-dock-fill" x2="1" y2="1"><stop stopColor="#17121f" /><stop offset="1" stopColor="#0e0e11" /></linearGradient>
      <filter id="ambient-dock-goo" x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="1.4" />
        <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10" />
      </filter>
    </defs>
    <path className="dock-body-outline" fill="url(#ambient-dock-fill)" />
    <path className="dock-ripple-fill" fill="#0e0e11" />
    <path className="dock-ripple" fill="none" stroke="#b9a1e2" strokeWidth="1" />
    <rect className="dock-line" y="2" height="2" rx="1" fill="#aaa3b6" />
  </svg>;
}
