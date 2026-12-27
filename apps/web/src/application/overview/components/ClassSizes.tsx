import type { useSchoolSetup } from "../hooks/useSchoolSetup";

import { Link, Panel, PanelHeader, SectionLink, useTranslation } from "@bod/core";

import { useModuleLink } from "../../hooks/useModuleLink";

export function ClassSizes({ model }: { model: ReturnType<typeof useSchoolSetup> }) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const { sizes, year } = model;
  const peak = sizes[0]?.size;
  if (model.pending || model.error || !peak || !year) return null;
  const href = link("school", `evidence=classes&schoolYear=${encodeURIComponent(String(year.id))}`);
  return (
    <Panel stack="compact">
      <PanelHeader
        title={t(sizes.length > 5 ? "school.largest" : "school.classSizes")}
        actionLayout="inline"
        actions={<SectionLink href={href}>{t("school.open")}</SectionLink>}
      />
      <ul className="ui-flat-list overview-sizes">
        {sizes.slice(0, 5).map(({ id, name, size }) => (
          <li key={id}>
            <Link
              href={`${href}&record=${encodeURIComponent(id)}`}
              aria-description={t("school.classCount")}
            >
              <span>{name}</span>
              <span aria-hidden="true">
                <span style={{ width: `${(size / peak) * 100}%` }} />
              </span>
              <strong>{size}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
