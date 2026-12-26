import { useId } from "react";

// prurez prstenci meni sklon i vysku, odlesk zustava na stejne strane
const rings = Array.from({ length: 29 }, (_, i) => {
  const t = i / 28;
  const x = 122 + 265 * t;
  const y = 147 - 57 * t - 28 * Math.sin(t * Math.PI * 2);
  return { x, y, angle: -35 + 74 * t, radius: 86 + 18 * Math.cos(2 * Math.PI * t) };
});

export function AccentSculpture() {
  const id = useId();
  return (
    <svg className="gallery-sculpture" viewBox="0 0 510 242" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="0.7">
          <stop stopColor="var(--color-brand-accessible)" />
          <stop offset=".18" stopColor="var(--color-brand-base)" />
          <stop offset=".38" stopColor="var(--bod-brand-white)" />
          <stop offset=".52" stopColor="var(--color-brand-base)" />
          <stop offset=".84" stopColor="var(--color-brand-accessible)" />
          <stop offset="1" stopColor="var(--color-brand-base)" />
        </linearGradient>
        <radialGradient id={`${id}-bead`} cx=".3" cy=".2" r=".83">
          <stop stopColor="var(--bod-brand-white)" />
          <stop offset=".38" stopColor="var(--color-brand-base)" />
          <stop offset=".74" stopColor="var(--color-brand-base)" />
          <stop offset="1" stopColor="var(--color-brand-accessible)" />
        </radialGradient>
      </defs>
      {rings.map(({ x, y, angle, radius }) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${angle})`}>
          <ellipse
            rx="53"
            ry={radius}
            fill="none"
            stroke="var(--bod-brand-ink)"
            opacity=".15"
            strokeWidth="8"
          />
          <ellipse rx="53" ry={radius} fill="none" stroke={`url(#${id})`} strokeWidth="6" />
          <ellipse rx="54" ry={radius + 1} fill="none" stroke="white" opacity=".58" />
        </g>
      ))}
      <circle cx="388" cy="90" r="31" fill={`url(#${id}-bead)`} />
    </svg>
  );
}
