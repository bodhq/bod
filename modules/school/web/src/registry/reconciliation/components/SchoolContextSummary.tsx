import type { SchoolContext } from "@bod/api-client";

import { addDays, DateText, useTranslation } from "@bod/core";

export function SchoolContextSummary({
  account,
  context,
}: {
  account: string;
  context: SchoolContext;
}) {
  const { t } = useTranslation("school");
  const sections = [
    { title: t("admin.contextClasses"), rows: context.class_enrollments },
    { title: t("admin.contextGroups"), rows: context.explicit_group_memberships },
    { title: t("admin.contextDerived"), rows: context.derived_class_memberships },
  ];
  return (
    <div className="ui-stack">
      <p>{t("admin.contextHint")}</p>
      {sections.map((section) => {
        const rows = section.rows.filter((row) => row.account_id === account);
        return rows.length ? (
          <div key={section.title}>
            <p>{section.title}</p>
            <ul className="ui-plain-list">
              {rows.map((row) => (
                <li key={row.id}>
                  {row.target_name}
                  {": "}
                  <DateText value={row.valid_from} />
                  {row.valid_to && (
                    <>
                      {" – "}
                      <DateText value={addDays(row.valid_to, -1)} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null;
      })}
      {!sections.some((section) => section.rows.some((row) => row.account_id === account)) && (
        <p>{t("admin.contextEmpty")}</p>
      )}
    </div>
  );
}
