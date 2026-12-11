import {
  Badge,
  BadgeGroup,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  Input,
  Panel,
  PanelHeader,
  RecordDialog,
  RecordRow,
  RowActions,
  rowLabel,
  Skeleton,
  useTranslation,
} from "@bod/core";

import { StudentImport } from "../../student-import/StudentImport";
import { BulkEnrollment } from "../BulkEnrollment";
import { ClassRoster } from "../ClassRoster";
import { useSchoolClasses } from "../useSchoolClasses";

export function SchoolClassesView() {
  const { t } = useTranslation("school");
  const model = useSchoolClasses();
  const pending = model.classes.isPending || model.enrollments.isPending;
  const failed = model.classes.isError || model.enrollments.isError;
  return (
    <div className="ui-stack">
      {model.selected ? (
        <>
          <Panel>
            <PanelHeader
              title={rowLabel(model.selected)}
              description={t("classes.classDescription")}
              actions={
                <>
                  <Button variant="secondary" onClick={() => model.setRecord("")}>
                    {t("classes.back")}
                  </Button>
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
            <BadgeGroup>
              <Badge kind="group">{model.scope?.interval.label}</Badge>
              <Badge kind="person">
                {model.selected.class_teacher_id
                  ? (model.teacherOptions[String(model.selected.class_teacher_id)] ??
                    t("classes.teacherUnavailable"))
                  : t("classes.noTeacher")}
              </Badge>
            </BadgeGroup>
          </Panel>
          <ClassRoster key={String(model.selected.id)} classroom={model.selected} />
        </>
      ) : (
        <Panel className="ui-stack">
          <PanelHeader
            title={t("classes.title")}
            description={t("classes.description")}
            actions={
              !!model.yearId && (
                <>
                  <StudentImport />
                  <BulkEnrollment />
                  <Button onClick={() => model.setEditor({})}>{t("classes.create")}</Button>
                </>
              )
            }
          />
          {!model.yearId ? (
            <EmptyState title={t("classes.needYear")}>
              <ButtonLink href="/app/school?evidence=school_years">
                {t("classes.openYears")}
              </ButtonLink>
            </EmptyState>
          ) : (
            <>
              <Input
                label={t("classes.search")}
                value={model.search}
                onChange={(event) => model.setSearch(event.target.value)}
                fieldWidth="standard"
              />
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
                              <Badge kind="group">
                                {t("classes.students", { count: model.studentCount(row.id) })}
                              </Badge>
                              <Badge
                                kind="person"
                                tone={row.class_teacher_id ? "neutral" : "warning"}
                              >
                                {model.teacherOptions[String(row.class_teacher_id)] ??
                                  t("classes.noTeacher")}
                              </Badge>
                              {row.grade_level != null && (
                                <Badge>
                                  {t("classes.grade", { grade: String(row.grade_level) })}
                                </Badge>
                              )}
                            </>
                          }
                          actions={
                            <Button
                              variant="secondary"
                              onClick={() => model.setRecord(String(row.id))}
                            >
                              {t("classes.open")}
                            </Button>
                          }
                        />
                      ))}
                </ul>
              )}
              {!pending && !failed && !model.filtered.length && (
                <EmptyState title={model.search ? t("classes.noMatch") : t("classes.empty")}>
                  {!model.search && t("classes.emptyHint")}
                </EmptyState>
              )}
            </>
          )}
        </Panel>
      )}
      {model.editor &&
        (model.canManageUsers && model.accounts.isPending ? (
          <Panel>
            <Skeleton variant="control" />
          </Panel>
        ) : model.accounts.isError ? (
          <Panel>
            <ErrorState error={model.accounts.error} onRetry={() => model.accounts.refetch()} />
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
            {model.canManageUsers && !Object.keys(model.teacherOptions).length && (
              <p className="text-sm text-(--color-muted-foreground)">{t("classes.teacherHint")}</p>
            )}
          </RecordDialog>
        ))}
    </div>
  );
}
