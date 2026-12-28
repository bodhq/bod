import { DetailList, formatLocale, Panel, PanelHeader, Skeleton, useTranslation } from "@bod/core";

type Metric = { key: string; label: string; value: number };

export function Metrics({ items }: { items: Metric[] }) {
  const { i18n } = useTranslation("overview");
  const numbers = new Intl.NumberFormat(formatLocale(i18n.language));
  return (
    <DetailList
      layout="metrics"
      items={items.map(({ key, label, value }) => ({ key, label, value: numbers.format(value) }))}
    />
  );
}

// stejny prostor pro cisla pri nacitani stranky i dat skoly
export function PendingSchoolSummary() {
  const { t } = useTranslation("overview");
  return (
    <Panel surface="card" className="overview-summary" aria-busy="true">
      <PanelHeader title={t("school.title")} description={<Skeleton variant="value" />} />
      <DetailList
        layout="metrics"
        items={(["enrolled", "classes", "teachers", "rooms"] as const).map((key) => ({
          key,
          label: t(`school.${key}`),
          value: <Skeleton variant="title" />,
        }))}
      />
    </Panel>
  );
}
