// pro znamy postup vuci cili, pri nezname delce pouzij LoadingState.
export function ProgressMeter({
  value,
  max,
  label,
}: {
  value: number;
  max: number;
  label: string;
}) {
  return (
    <progress
      className="ui-progress-meter"
      aria-label={label}
      value={Math.max(0, Math.min(value, max))}
      max={Math.max(1, max)}
    />
  );
}
