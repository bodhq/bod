import type { ReactNode } from "react";

import {
  BackButton,
  Button,
  ClearFiltersButton,
  EmptyState,
  ErrorState,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordDialog,
  RowActions,
  rowLabel,
  Skeleton,
  Stack,
  SupportingText,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { BulkEnrollment } from "../components/BulkEnrollment";
import { ClassDirectory } from "../components/ClassDirectory";
import { ClassDirectoryPanel } from "../components/ClassDirectoryPanel";
import { ClassRoster } from "../components/ClassRoster";
import { useSchoolClasses } from "../hooks/useSchoolClasses";

export function SchoolClassesView({ filters }: { filters?: ReactNode }) {
  const { t } = useTranslation("school");
  const model = useSchoolClasses();
  const [plan] = useQueryValue("fromPlan");
  const can = usePermissions();
  const fromPlan = !!plan && can("timetable.edit");
  const groupQuery = new URLSearchParams({ schoolYear: String(model.yearId) });
  if (model.selected) groupQuery.set("groupClass", String(model.selected.id));
  if (fromPlan) groupQuery.set("plan", plan);
  const pending =
    model.classes.isPending || model.enrollments.isPending || !!model.students?.isPending;
  const failed = model.classes.isError || model.enrollments.isError;
  const backToPlan = fromPlan && model.yearId && (
    <NavigationLink href={`/app/timetable?view=manage&step=groups&${groupQuery}`}>
      {t("groups.backToPlan")}
    </NavigationLink>
  );
  return (
    <Stack>
      {model.selected ? (
        <>
          <div>
            <BackButton label={t("classes.back")} onClick={() => model.setRecord("")} />
          </div>
          <Panel stack>
            <PanelHeader
              variant="page"
              title={rowLabel(model.selected)}
              description={
                model.selected.class_teacher_id
                  ? t("classes.formTeacher", {
                      name:
                        model.teacherOptions[String(model.selected.class_teacher_id)] ??
                        t("classes.teacherUnavailable"),
                    })
                  : t("classes.noTeacher")
              }
              actions={
                <>
                  {fromPlan ? (
                    backToPlan
                  ) : (
                    <NavigationLink href={`/app/school?evidence=teaching_groups&${groupQuery}`}>
                      {t("groups.openGroups")}
                    </NavigationLink>
                  )}
                  <RowActions
                    label={rowLabel(model.selected)}
                    primary={{
                      label: t("classes.edit"),
                      onClick: () => model.setEditor(model.selected ?? null),
                    }}
                    actions={[
                      { label: t("classes.remove"), tone: "danger", onClick: model.remove },
                    ]}
                  />
                </>
              }
            />
            {filters && <PanelToolbar compact>{filters}</PanelToolbar>}
          </Panel>
          <ClassRoster
            key={String(model.selected.id)}
            classroom={model.selected}
            initialSearch={model.rosterSearch}
            initialDay={model.matchDay}
          />
        </>
      ) : (
        <ClassDirectoryPanel
          model={model}
          filters={filters}
          actions={
            <>
              {backToPlan}
              <BulkEnrollment />
            </>
          }
        >
          {model.students?.isError && (
            <ErrorState error={model.students.error} onRetry={model.students.refetch} />
          )}
          {failed ? (
            <ErrorState
              error={model.classes.error ?? model.enrollments.error}
              onRetry={() => {
                void model.classes.refetch();
                void model.enrollments.refetch();
              }}
            />
          ) : pending || model.filtered.length ? (
            <ClassDirectory model={model} pending={pending} />
          ) : (
            <EmptyState
              title={model.search ? t("classes.noMatch") : t("classes.empty")}
              action={
                model.search ? (
                  <ClearFiltersButton onClick={() => model.setSearch("")}>
                    {t("classes.clearSearch")}
                  </ClearFiltersButton>
                ) : undefined
              }
            >
              {!model.search && t("classes.emptyHint")}
            </EmptyState>
          )}
        </ClassDirectoryPanel>
      )}
      {model.editor &&
        (model.canAssignTeachers && model.teachersQuery.isPending ? (
          <Panel>
            <Skeleton variant="control" />
          </Panel>
        ) : model.teachersQuery.isError ? (
          <Panel>
            <ErrorState
              error={model.teachersQuery.error}
              onRetry={() => model.teachersQuery.refetch()}
            />
            <Button variant="secondary" onClick={() => model.setEditor(null)}>
              {t("classes.cancel")}
            </Button>
          </Panel>
        ) : (
          <RecordDialog
            title={t(model.editor.id ? "classes.edit" : "classes.create")}
            description={t("classes.formHint")}
            fields={model.fields}
            initial={model.editor}
            editing={!!model.editor.id}
            onSave={model.save}
            onClose={() => model.setEditor(null)}
            label={t(model.editor.id ? "classes.save" : "classes.createAndContinue")}
          >
            {model.canAssignTeachers && !Object.keys(model.teacherOptions).length && (
              <SupportingText>{t("classes.teacherHint")}</SupportingText>
            )}
          </RecordDialog>
        ))}
    </Stack>
  );
}
