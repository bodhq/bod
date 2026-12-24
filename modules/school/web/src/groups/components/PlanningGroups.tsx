import type { ReactNode } from "react";

import {
  ActionList,
  Button,
  CreateButton,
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
import { ArrowLeft, ListFilter, School, Split, UsersRound } from "lucide-react";

import { usePlanningGroups } from "../hooks/usePlanningGroups";
import { AutomaticGroupBuilder } from "./AutomaticGroupBuilder";
import { FilteredGroupPage } from "./FilteredGroupPage";
import { GroupDirectory } from "./GroupDirectory";
import { GroupRelations } from "./GroupRelations";
import { ManualGroupPage } from "./ManualGroupPage";

// pro spravu skupin ve zvolenem planu, vyber predavej dalsimu kroku.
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
        <CreateButton
          onClick={() => {
            open();
            setCreationMethod("class");
          }}
        >
          {t("groups.createClassGroup")}
        </CreateButton>
      }
    >
      {t("groups.emptyDescription")}
    </EmptyState>
  ) : classes.length ? (
    <EmptyState title={t("copy.startByCreatingTheFirstGroup")}>
      {t("groups.emptyDescription")}
    </EmptyState>
  ) : null;
  const initialClassId = String(
    studio.sourceClass?.id ??
      (studio.detailOpen && selected?.membership_mode === "class_enrollment"
        ? (selected.source_class_id ?? "")
        : ""),
  );
  const createButton = <CreateButton onClick={open}>{t("copy.newGroup")}</CreateButton>;
  return (
    <section className="ui-stack" data-compact={!filters || undefined}>
      {filters && (
        <Panel>
          <PanelHeader variant="page" title={t("navigation.groups")} actions={createButton} />
          <PanelToolbar compact>{filters}</PanelToolbar>
        </Panel>
      )}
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
              {!filters && createButton}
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
          {!filters && createButton}
          {empty}
        </Panel>
      )}
      <Dialog
        open={adding && creationMethod === "choose"}
        onClose={() => setAdding(false)}
        title={moduleI18n.t("school:copy.howWouldYouLikeToCreateGroups")}
        showCancel
      >
        <ActionList
          label={t("copy.howWouldYouLikeToCreateGroups")}
          onSelect={(value) => setCreationMethod(value)}
          options={[
            {
              value: "class",
              icon: <School size={20} aria-hidden="true" />,
              label: t("groups.wholeClass"),
              description: !classes.length
                ? t("groups.classHint")
                : Object.keys(classOptions).length
                  ? t("groups.classHintShort")
                  : t("groups.wholeCovered"),
              disabled: !Object.keys(classOptions).length,
            },
            {
              value: "filtered",
              icon: <ListFilter size={20} aria-hidden="true" />,
              label: t("filtered.title"),
              description: t("filtered.methodHint"),
            },
            {
              value: "automatic",
              icon: <Split size={20} aria-hidden="true" />,
              disabled: !classes.length,
              label: moduleI18n.t("school:copy.splitAutomatically"),
              description: t("groups.splitHint"),
            },
            {
              value: "manual",
              icon: <UsersRound size={20} aria-hidden="true" />,
              label: moduleI18n.t("school:copy.selectStudentsManually"),
              description: t("groups.manualHint"),
              disabled: !students.ready,
            },
          ]}
        />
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
        key={`automatic:${scope.defaults.school_year_id}:${initialClassId}`}
        initialClassId={initialClassId}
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
      <ManualGroupPage model={studio} />
      <FilteredGroupPage
        key={`filtered:${scope.defaults.school_year_id}:${initialClassId}`}
        initialClassId={initialClassId}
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
