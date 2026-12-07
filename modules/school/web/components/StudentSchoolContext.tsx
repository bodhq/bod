import {
  addDays,
  dateLabel,
  ErrorState,
  LoadingState,
  recordQueries,
  rowLabel,
  usePermissions,
  useRecordCatalog,
} from "@bod/core";
import { useQueries } from "@tanstack/react-query";

export function StudentSchoolContext({ studentId }: { studentId: string }) {
  const { getResource } = useRecordCatalog();
  const can = usePermissions();
  const ids = ["class_enrollments", "classes", "teaching_group_memberships", "teaching_groups"];
  const queries = useQueries({
    queries: ids.map((id) => ({
      ...recordQueries.all(getResource(id)),
      enabled: can("school.manage"),
    })),
  });
  if (!can("school.manage")) return <p>Školní zařazení zobrazí správce evidence školy.</p>;
  if (queries.some((query) => query.isPending))
    return <LoadingState>Načítám školní zařazení…</LoadingState>;
  const failed = queries.find((query) => query.isError);
  if (failed) return <ErrorState error={failed.error} />;
  const [enrollments = [], classes = [], memberships = [], groups = []] = queries.map(
    (query) => query.data ?? [],
  );
  const rows = enrollments.filter((row) => row.student_id === studentId);
  const joined = memberships.filter((row) => row.student_id === studentId);
  return (
    <section className="ui-stack" aria-label="Školní zařazení">
      <h4 className="font-semibold">Třídy a výukové skupiny</h4>
      {!rows.length && <p>Žák zatím není zařazen do třídy.</p>}
      {rows.map((row) => (
        <p key={String(row.id)}>
          <strong>{rowLabel(classes.find((item) => item.id === row.class_id) ?? {})}</strong>, od{" "}
          {dateLabel(String(row.valid_from))} do {dateLabel(addDays(String(row.valid_to), -1))} (den
          ukončení již nepatří do období)
        </p>
      ))}
      <p>
        Skupiny:{" "}
        {joined.length
          ? joined
              .map((row) => rowLabel(groups.find((item) => item.id === row.group_id) ?? {}))
              .join(", ")
          : "Žádné přiřazené skupiny"}
      </p>
    </section>
  );
}
