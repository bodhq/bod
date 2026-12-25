import type { ReactNode } from "react";

import {
  Button,
  ContentColumns,
  Dialog,
  EmptyState,
  ErrorState,
  field,
  LoadingState,
  MasterDetail,
  i18n as moduleI18n,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordDialog,
  rowLabel,
  useTranslation,
} from "@bod/core";
import { ArrowLeft } from "lucide-react";

import { usePlanningGroups } from "../hooks/usePlanningGroups";
import { AutomaticGroupBuilder } from "./AutomaticGroupBuilder";
import { FilteredGroupDialog } from "./FilteredGroupDialog";
import { GroupDirectory } from "./GroupDirectory";
import { GroupRelations } from "./GroupRelations";
import { ManualGroupDialog } from "./ManualGroupDialog";

export function PlanningGroups({
  filters,
  planId,
  onOpenLoads,
}: {
  filters?: ReactNode;
  planId?: string;
  onOpenLoads?: (id: string) => void;
}) {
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
  if (planId) query.set("fromPlan", planId);
  const openClasses = (
    <NavigationLink href={`/app/school?${query}`}>{t("groups.openClasses")}</NavigationLink>
  );
  const empty = studio.missingGroup ? (
    <EmptyState
      title={t("groups.unavailableGroup")}
      action={
        !groups.length && <Button onClick={() => setSelectedId("")}>{t("groups.all")}</Button>
      }
    />
  ) : studio.missingClass ? (
    <EmptyState title={t("groups.unavailableClass")} action={openClasses} />
  ) : studio.sourceClass ? (
    <EmptyState
      title={t("groups.missingWhole", { name: rowLabel(studio.sourceClass) })}
      action={
        <Button
          onClick={() => {
            open();
            setCreationMethod("class");
          }}
        >
          {t("groups.createClassGroup")}
        </Button>
      }
    >
      {t("groups.emptyDescription")}
    </EmptyState>
  ) : classes.length ? (
    <EmptyState title={t("copy.startByCreatingTheFirstGroup")}>
      {t("groups.emptyDescription")}
    </EmptyState>
  ) : null;
  const header = (
    <PanelHeader
      title={t("copy.teachingGroups")}
      description={!groups.length ? t("groups.description") : undefined}
      actions={<Button onClick={open}>{t("manual.create")}</Button>}
    />
  );
  return (
    <section className="ui-stack" data-compact="true">
      {filters && <PanelToolbar compact>{filters}</PanelToolbar>}
      {!classes.length && (
        <EmptyState
          title={t("groups.needClass", { year: scope.interval.label })}
          description={t("groups.classHint")}
          action={openClasses}
        />
      )}
      {!students.allowed && <p>{t("filtered.manualAccess")}</p>}
      {students.error && (
        <ErrorState
          title={t("copy.couldNotLoadStudentNames")}
          error={students.error}
          onRetry={students.retry}
        />
      )}
      {groups.length > 0 ? (
        <MasterDetail
          active={studio.detailOpen}
          detailKey={String(selected?.id ?? "")}
          navigation={
            <Panel className="ui-stack" data-compact="true">
              {header}
              <GroupDirectory
                key={String(scope.defaults.school_year_id)}
                entries={studio.directory}
                selected={String(selected?.id ?? "")}
                onSelect={setSelectedId}
              />
            </Panel>
          }
        >
          <div className="ui-stack" data-compact="true">
            <div className="ui-master-detail-compact">
              <NavigationButton data-pane-focus size="default" onClick={() => setSelectedId("")}>
                <ArrowLeft size={16} aria-hidden="true" />
                {t("groups.all")}
              </NavigationButton>
            </div>
            {selected ? (
              <GroupRelations key={String(selected.id)} model={studio} onOpenLoads={onOpenLoads} />
            ) : (
              empty
            )}
          </div>
        </MasterDetail>
      ) : (
        <Panel className="ui-stack">
          {header}
          {empty}
        </Panel>
      )}
      <Dialog
        open={adding && creationMethod === "choose"}
        onClose={() => setAdding(false)}
        title={moduleI18n.t("school:copy.howWouldYouLikeToCreateGroups")}
        showCancel
        size="wide"
      >
        <ContentColumns>
          {[
            {
              value: "class" as const,
              label: t("groups.wholeClass"),
              description: !classes.length
                ? t("groups.classHint")
                : Object.keys(classOptions).length
                  ? t("groups.classHintShort")
                  : t("groups.wholeCovered"),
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
              description: t("groups.splitHint"),
            },
            {
              value: "manual" as const,
              label: moduleI18n.t("school:copy.selectStudentsManually"),
              description: t("groups.manualHint"),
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
              searchable: true,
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
