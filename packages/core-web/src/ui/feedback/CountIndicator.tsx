// pro pocet u ovladace, stav zaznamu patri do Badge
export function CountIndicator({
  count,
  label,
  compact = false,
  muted = false,
  hasMore = false,
}: {
  count?: number | null;
  label?: string;
  compact?: boolean;
  muted?: boolean;
  hasMore?: boolean;
}) {
  if (!count || count < 1) return null;
  const capped = compact && count > 99;
  return (
    <span
      className="ui-count-indicator"
      role="status"
      aria-label={label}
      data-capped={capped || undefined}
      data-compact={compact || undefined}
      data-muted={muted || undefined}
    >
      {capped ? 99 : count}
      {(capped || hasMore) && "+"}
    </span>
  );
}
