// pro pocet u ovladace, stav zaznamu patri do Badge
export function CountIndicator({
  count,
  label,
  muted = false,
  hasMore = false,
}: {
  count?: number | null;
  label?: string;
  muted?: boolean;
  hasMore?: boolean;
}) {
  if (!count || count < 1) return null;
  return (
    <span
      className="ui-count-indicator"
      role="status"
      aria-label={label}
      data-muted={muted || undefined}
    >
      {count}
      {hasMore && "+"}
    </span>
  );
}
