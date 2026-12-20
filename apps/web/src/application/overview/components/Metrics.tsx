import { formatLocale, useTranslation } from "@bod/core";

export type Metric = { label: string; value: number };

export function Metrics({ items }: { items: Metric[] }) {
  const { i18n } = useTranslation("overview");
  const numbers = new Intl.NumberFormat(formatLocale(i18n.language));
  return (
    <dl className="overview-metrics">
      {items.map(({ value, label }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{numbers.format(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
