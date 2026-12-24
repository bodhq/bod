import type { ReactNode } from "react";

import {
  Button,
  ClearFiltersButton,
  CreateButton,
  EmptyState,
  ErrorState,
  Input,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordDialog,
  RecordRow,
  RowActions,
  rowLabel,
  Skeleton,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueText,
} from "@bod/core";

import { StudentImport } from "../../student-import/views/StudentImport";
import { BulkEnrollment } from "../components/BulkEnrollment";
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
    model.classes.isPending || model.enrollments.isPending || model.students?.isPending;
  const failed = model.classes.isError || model.enrollments.isError;
  const backToPlan = fromPlan && model.yearId && (
    <NavigationLink href={`/app/timetable?view=manage&step=groups&${groupQuery}`}>
      {t("groups.backToPlan")}
    </NavigationLink>
  );
  return (
    <div className="ui-stack">
      {model.selected ? (
        <>
          <Panel className="ui-stack">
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
                  <NavigationButton
                    size="default"
                    aria-label={t("classes.back")}
                    onClick={() => model.setRecord("")}
                  >
                    {t("classes.back")}
                  </NavigationButton>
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
        <Panel className="ui-stack">
          <PanelHeader
            variant="page"
            title={t("classes.title")}
            description={t("classes.description")}
            actions={
              !!model.yearId && (
                <>
                  {backToPlan}
                  <StudentImport />
                  <BulkEnrollment />
                  <CreateButton onClick={() => model.setEditor({})}>
                    {t("classes.create")}
                  </CreateButton>
                </>
              )
            }
          />
          {!model.yearId ? (
            <EmptyState title={t("classes.needYear")}>
              <NavigationLink href="/app/school?evidence=school_years">
                {t("classes.openYears")}
              </NavigationLink>
            </EmptyState>
          ) : (
            <>
              <PanelToolbar compact>
                {filters}
                <Input
                  type="search"
                  label={t(model.canFindStudent ? "classes.searchStudents" : "classes.search")}
                  value={model.search}
                  onChange={(event) => model.setSearch(event.target.value)}
                  fieldWidth="standard"
                />
              </PanelToolbar>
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
              ) : (
                <ul className="ui-plain-list">
                  {pending
                    ? [0, 1, 2].map((key) => <RecordRow key={key} pending />)
                    : model.filtered.map((row) => (
                        <RecordRow
                          key={String(row.id)}
                          title={rowLabel(row)}
                          metadata={
                            <>
                              <ValueText kind="group">
                                {t("classes.students", { count: model.studentCount(row.id) })}
                              </ValueText>
                              <ValueText
                                kind="person"
                                tone={row.class_teacher_id ? "neutral" : "warning"}
                              >
                                {row.class_teacher_id
                                  ? (model.teacherOptions[String(row.class_teacher_id)] ??
                                    t("classes.teacherUnavailable"))
                                  : t("classes.noTeacher")}
                              </ValueText>
                              {row.grade_level != null && (
                                <ValueText>
                                  {t("classes.grade", { grade: String(row.grade_level) })}
                                </ValueText>
                              )}
                            </>
                          }
                          open={{
                            label: t("classes.open"),
                            onClick: () => model.setRecord(String(row.id)),
                          }}
                        >
                          {model.rosterMatches(row).length > 0 && (
                            <p>
                              {[...new Set(model.rosterMatches(row).map((match) => match.name))]
                                .slice(0, 3)
                                .join(", ")}
                            </p>
                          )}
                        </RecordRow>
                      ))}
                </ul>
              )}
              {!pending && !failed && !model.filtered.length && (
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
            </>
          )}
        </Panel>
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
              <p className="text-sm text-(--color-muted-foreground)">{t("classes.teacherHint")}</p>
            )}
          </RecordDialog>
        ))}
    </div>
  );
}
