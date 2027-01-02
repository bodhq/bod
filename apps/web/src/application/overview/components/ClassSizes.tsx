import type { useSchoolSetup } from "../hooks/useSchoolSetup";

import { DetailSection, Link, Panel, SectionLink, useTranslation } from "@bod/core";

import { useModuleLink } from "../../hooks/useModuleLink";

export function ClassSizes({
  model,
  standalone = false,
}: {
  model: ReturnType<typeof useSchoolSetup>;
  standalone?: boolean;
}) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const { sizes, year } = model;
  const peak = sizes[0]?.size;
  if (model.pending || model.error || !peak || !year) return null;
  const href = link("school", `evidence=classes&schoolYear=${encodeURIComponent(String(year.id))}`);
  const content = (
    <DetailSection title={t(sizes.length > 5 ? "school.largest" : "school.classSizes")}>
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
      <SectionLink href={href}>{t("school.open")}</SectionLink>
    </DetailSection>
  );
  return standalone ? <Panel surface="card">{content}</Panel> : content;
}
