import { NavigationLink, Panel, PanelHeader, useExtension, useTranslation } from "@bod/core";

export function PublishedAttemptGrades({
  number,
  ids,
  link,
}: {
  number: number;
  ids: string[];
  link: (id: string) => string;
}) {
  const { t } = useTranslation("assignments");
  const Preview = useExtension("records.preview.student_grades");
  const grades = [...new Set(ids)]
    .map((id) => ({ id, href: link(id) }))
    .filter(({ href }) => href.startsWith("/app/"));
  if (!grades.length) return null;
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("attempts.publishedGrades", { number })} />
      <ul className="ui-plain-list">
        {grades.map(({ id, href }, index) => {
          const label =
            grades.length === 1
              ? t("attempts.openGrade")
              : t("attempts.openGradeAt", { index: index + 1, total: grades.length });
          return (
            <li key={id}>
              <NavigationLink href={href}>
                {Preview ? <Preview sourceId={id}>{label}</Preview> : label}
              </NavigationLink>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
