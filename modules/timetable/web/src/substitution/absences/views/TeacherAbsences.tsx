import {
  EmptyState,
  ErrorState,
  LoadingState,
  ResourceManager,
  usePermissions,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";

import { useTeachingResources } from "../../hooks/useTeachingResources";
import { AffectedLessons } from "../components/AffectedLessons";
import { useAbsenceNavigation } from "../hooks/useAbsenceNavigation";

export function TeacherAbsences({ day, onOpenLesson }: { day: string; onOpenLesson: () => void }) {
  const { t } = useTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const can = usePermissions();
  const { selection, openLesson } = useAbsenceNavigation();
  const { years, resources } = useTeachingResources(day, { teachersOnly: true, refresh: true });
  const resource = getResource("teacher_unavailability");
  const showLessons = can("timetable.read") && can("timetable.substitute");
  const teachers = resources.data?.teachers ?? [];
  const names = new Map(teachers.map((teacher) => [teacher.id, teacher.name]));
  const active = teachers.filter((teacher) => teacher.is_active).map((teacher) => teacher.id);
  const failed = years.isError ? years : resources.isError ? resources : null;
  if (!resources.data && !failed && (years.isPending || resources.isFetching))
    return <LoadingState>{t("review.loading")}</LoadingState>;

  return (
    <div className="ui-stack">
      {failed ? (
        <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
      ) : !active.length ? (
        <EmptyState title={t(years.data?.length ? "absence.noTeachers" : "absence.noYear")} />
      ) : null}
      <ResourceManager
        resource={{
          ...resource,
          description: showLessons ? t("absence.hint") : resource.description,
          permission: can("timetable.substitute") ? "timetable.substitute" : "timetable.edit",
          canCreate: active.length > 0 && !failed,
          fields: resource.fields.map((field) =>
            field.name === "teacher_id"
              ? { ...field, options: active, optionLabels: Object.fromEntries(names) }
              : field,
          ),
          canEditField: (row, field) =>
            field.name !== "teacher_id" || (!failed && active.includes(String(row.teacher_id))),
          getValue: (field, row) =>
            field.name === "teacher_id"
              ? { label: names.get(String(row.teacher_id)) ?? t("daily.unavailableName") }
              : undefined,
        }}
        detailSelection={selection}
        showDetailAfterSave={showLessons}
        detailContent={
          showLessons
            ? (row) => (
                <AffectedLessons
                  key={String(row.id)}
                  absence={row}
                  onOpenLesson={(lesson) => {
                    onOpenLesson();
                    openLesson(lesson);
                  }}
                />
              )
            : undefined
        }
      />
    </div>
  );
}
