import type { ReactNode } from "react";

import {
  Button,
  ContentColumns,
  Dialog,
  EmptyState,
  ErrorState,
  field,
  LoadingState,
  i18n as moduleI18n,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordDialog,
  rowLabel,
  Select,
  useTranslation,
} from "@bod/core";

import "../groups.css";
import { usePlanningGroups } from "../hooks/usePlanningGroups";
import { groupClassNames, groupMembers } from "../membership";
import { AutomaticGroupBuilder } from "./AutomaticGroupBuilder";
import { FilteredGroupDialog } from "./FilteredGroupDialog";
import { GroupRelations } from "./GroupRelations";
import { ManualGroupDialog } from "./ManualGroupDialog";

export function PlanningGroups({ filters, planId }: { filters?: ReactNode; planId?: string }) {
  const studio = usePlanningGroups();
  const { t } = useTranslation("school");
  const classOptions = Object.fromEntries(
    studio.classes
      .filter(
        (classroom) =>
          !studio.groups.some(
            (group) =>
              group.source_class_id === classroom.id &&
              group.membership_mode === "class_enrollment",
          ),
      )
      .map((classroom) => [String(classroom.id), rowLabel(classroom)]),
  );
  const {
    data,
    scope,
    can,
    setSelectedId,
    adding,
    setAdding,
    creationMethod,
    setCreationMethod,
    students,
    groups,
    classes,
    selected,
    context,
    open,
  } = studio;
  if (!can("school.manage"))
    return (
      <EmptyState title={moduleI18n.t("school:copy.aSchoolAdministratorPreparesGroups")}>
        {scope
          ? t("groups.askAdmin", { year: scope.interval.label })
          : moduleI18n.t("school:copy.accessToSchoolRecordsIsRequiredTo")}
      </EmptyState>
    );
  if (data.loading || data.errors.length)
    return (
      <Panel className="ui-stack">
        {filters && <PanelToolbar compact>{filters}</PanelToolbar>}
        {data.loading ? (
          <LoadingState>{moduleI18n.t("school:copy.loadingGroupMembership")}</LoadingState>
        ) : (
          <ErrorState
            title={moduleI18n.t("school:copy.groupMembershipIsIncomplete")}
            onRetry={data.retry}
          />
        )}
      </Panel>
    );
  if (!scope)
    return (
      <EmptyState
        title={t("groups.needYear")}
        action={
          <NavigationLink href="/app/school?evidence=school_years">
            {t("groups.openYears")}
          </NavigationLink>
        }
      />
    );
  const query = new URLSearchParams({
    evidence: "classes",
    schoolYear: String(scope.defaults.school_year_id),
  });
  const classesFor = groupClassNames({ ...context, groups }, classes);
  if (planId) query.set("fromPlan", planId);
  return (
    <section className="ui-stack">
      {!classes.length && (
        <EmptyState
          title={t("groups.needClass", { year: scope.interval.label })}
          description={t("groups.classHint")}
          action={
            <NavigationLink href={`/app/school?${query}`}>{t("groups.openClasses")}</NavigationLink>
          }
        />
      )}
      <Panel className="ui-stack">
        <PanelHeader
          title={moduleI18n.t("school:copy.teachingGroups")}
          description={t("groups.description")}
          actions={
            <Button disabled={!scope} onClick={open}>
              {t("manual.create")}
            </Button>
          }
        />
        {(filters || groups.length > 0) && (
          <PanelToolbar compact>
            {filters}
            {groups.length > 0 && (
              <Select
                searchable
                label={moduleI18n.t("school:copy.groupToCheck")}
                fieldWidth="standard"
                value={String(selected?.id ?? "")}
                onValueChange={(value) => setSelectedId(value)}
              >
                {groups.map((row) => (
                  <option key={String(row.id)} value={String(row.id)}>
                    {classesFor(row.id) && classesFor(row.id) !== rowLabel(row)
                      ? t("groups.composition", {
                          name: rowLabel(row),
                          classes: classesFor(row.id),
                        })
                      : rowLabel(row)}
                    {","}{" "}
                    {new Set(groupMembers(row.id, context).map((item) => item.student_id)).size}{" "}
                    {moduleI18n.t("school:copy.students2")}
                  </option>
                ))}
              </Select>
            )}
          </PanelToolbar>
        )}
        {!students.allowed && (
          <p className="text-sm text-(--color-muted-foreground)">{t("filtered.manualAccess")}</p>
        )}
      </Panel>
      {students.error && (
        <ErrorState
          title={moduleI18n.t("school:copy.couldNotLoadStudentNames")}
          error={students.error}
          onRetry={students.retry}
        />
      )}
      {selected ? (
        <GroupRelations model={studio} />
      ) : studio.missingClass ? (
        <EmptyState
          title={t("groups.unavailableClass")}
          action={
            <NavigationLink href={`/app/school?${query}`}>{t("groups.openClasses")}</NavigationLink>
          }
        />
      ) : studio.sourceClass ? (
        <EmptyState title={t("groups.missingWhole", { name: rowLabel(studio.sourceClass) })}>
          {t("groups.emptyDescription")}
        </EmptyState>
      ) : classes.length ? (
        <EmptyState title={moduleI18n.t("school:copy.startByCreatingTheFirstGroup")}>
          {t("groups.emptyDescription")}
        </EmptyState>
      ) : null}
      <Dialog
        open={adding && creationMethod === "choose"}
        onClose={() => setAdding(false)}
        title={moduleI18n.t("school:copy.howWouldYouLikeToCreateGroups")}
        showCancel
        description={t("groups.creationDescription")}
        size="wide"
      >
        <ContentColumns>
          {[
            {
              value: "class" as const,
              label: t("groups.wholeClass"),
              description: t("groups.wholeClassDescription"),
              disabled: !Object.keys(classOptions).length,
            },
            {
              value: "filtered" as const,
              label: t("filtered.title"),
              description: t("filtered.methodHint"),
            },
            {
              value: "automatic" as const,
              disabled: !classes.length,
              label: moduleI18n.t("school:copy.splitAutomatically"),
              description: moduleI18n.t("school:copy.splitAlphabeticallyIntoSimilarSizedGroupsOr"),
            },
            {
              value: "manual" as const,
              label: moduleI18n.t("school:copy.selectStudentsManually"),
              description: moduleI18n.t("school:copy.filterStudentsAcrossTheSchoolAndCombine"),
              disabled: !students.ready,
            },
          ].map((option) => (
            <Button
              key={option.value}
              variant="secondary"
              description={option.description}
              disabled={option.disabled}
              onClick={() => setCreationMethod(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </ContentColumns>
      </Dialog>
      {adding && creationMethod === "class" && (
        <RecordDialog
          title={t("groups.wholeClass")}
          description={t("groups.wholeClassDescription")}
          initial={
            studio.sourceClass && classOptions[String(studio.sourceClass.id)]
              ? { source_class_id: studio.sourceClass.id }
              : undefined
          }
          fields={[
            field("source_class_id", t("groups.class"), "uuid", {
              required: true,
              options: Object.keys(classOptions),
              optionLabels: classOptions,
            }),
          ]}
          onClose={() => setAdding(false)}
          onSave={(body) => studio.createClassGroup.mutateAsync(body)}
          label={t("groups.createClassGroup")}
        />
      )}
      <AutomaticGroupBuilder
        key={`automatic:${scope?.interval.start}`}
        open={adding && creationMethod === "automatic"}
        classes={classes}
        specializations={data.rows("specializations")}
        studyFields={data.rows("study_fields")}
        context={context}
        onClose={() => setAdding(false)}
        onBack={() => setCreationMethod("choose")}
        onCreated={(id) => {
          setSelectedId(id);
          setAdding(false);
        }}
      />
      <ManualGroupDialog model={studio} />
      <FilteredGroupDialog
        key={`filtered:${scope?.interval.start}`}
        open={adding && creationMethod === "filtered"}
        classes={classes}
        studyFields={data.rows("study_fields")}
        specializations={data.rows("specializations")}
        onClose={() => setAdding(false)}
        onBack={() => setCreationMethod("choose")}
        onCreated={(id) => {
          setSelectedId(id);
          setAdding(false);
        }}
      />
    </section>
  );
}
