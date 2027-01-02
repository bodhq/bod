const colors = ["cyan", "mint", "purple", "orange", "pink"];

export function Ring({ parts }: { parts: { key: string; share: number; color: string }[] }) {
  let offset = 0;
  return (
    <svg data-chart="ring" aria-hidden="true" viewBox="0 0 42 42" className="overview-ring">
      <g transform="rotate(-90 21 21)" fill="none" strokeWidth="6">
        <circle cx="21" cy="21" r="16" stroke="var(--theme-surface-300)" />
        {parts.map(({ key, share, color }) => {
          const start = offset;
          offset += share;
          return (
            <circle
              key={key}
              cx="21"
              cy="21"
              r="16"
              pathLength="100"
              stroke={color}
              strokeDasharray={`${share} ${100 - share}`}
              strokeDashoffset={-start}
            />
          );
        })}
      </g>
    </svg>
  );
}

export function Distribution({
  groups,
  mode,
  total,
}: {
  groups: [string, number][];
  mode: "ring" | "stacked";
  total: number;
}) {
  if (!total) return null;
  const parts = groups.map(([label, count], index) => ({
    key: index === 4 ? "remainder" : `group-${label}`,
    label,
    count,
    share: (100 * count) / total,
    color: `var(--bod-accents-${colors[index]}-base)`,
  }));
  return (
    <div className="overview-distribution" data-mode={mode}>
      {mode === "ring" ? (
        <div className="overview-ring-wrap">
          <Ring parts={parts} />
          <strong>{total}</strong>
        </div>
      ) : (
        <div data-chart="stacked" className="overview-stack-bar" aria-hidden="true">
          {parts.map((part) => (
            <span key={part.key} style={{ flex: part.count, backgroundColor: part.color }} />
          ))}
        </div>
      )}
      <ul className="ui-plain-list">
        {parts.map((part) => (
          <li key={part.key}>
            <span aria-hidden="true" style={{ backgroundColor: part.color }} />
            <span>{part.label}</span>
            <strong>{part.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
