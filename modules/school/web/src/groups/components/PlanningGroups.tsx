import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  field,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  RecordDialog,
  rowLabel,
  Select,
  useTranslation,
} from "@bod/core";

import "../groups.css";
import { usePlanningGroups } from "../hooks/usePlanningGroups";
import { groupMembers } from "../membership";
import { AutomaticGroupBuilder } from "./AutomaticGroupBuilder";
import { FilteredGroupDialog } from "./FilteredGroupDialog";
import { GroupRelations } from "./GroupRelations";
import { ManualGroupDialog } from "./ManualGroupDialog";

export function PlanningGroups() {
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
    accounts,
    groups,
    classes,
    selected,
    context,
    open,
  } = studio;
  if (!can("school.manage"))
    return (
      <EmptyState title={moduleI18n.t("school:copy.aSchoolAdministratorPreparesGroups")}>
        {moduleI18n.t("school:copy.accessToSchoolRecordsIsRequiredTo")}
      </EmptyState>
    );
  if (data.loading)
    return <LoadingState>{moduleI18n.t("school:copy.loadingGroupMembership")}</LoadingState>;
  if (data.errors.length)
    return (
      <ErrorState
        title={moduleI18n.t("school:copy.groupMembershipIsIncomplete")}
        onRetry={data.retry}
      />
    );
  return (
    <section className="ui-stack">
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
        {!can("users.manage") && (
          <p className="text-sm text-(--color-muted-foreground)">{t("filtered.manualAccess")}</p>
        )}
      </Panel>
      {accounts.isError && (
        <ErrorState
          title={moduleI18n.t("school:copy.couldNotLoadStudentNames")}
          error={accounts.error}
          onRetry={() => accounts.refetch()}
        />
      )}
      {groups.length > 0 && (
        <Panel as="div" className="flex flex-wrap items-end gap-3">
          <Select
            searchable
            label={moduleI18n.t("school:copy.groupToCheck")}
            fieldWidth="standard"
            value={String(selected?.id ?? "")}
            onValueChange={(value) => setSelectedId(value)}
          >
            {groups.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {rowLabel(row)}
                {","} {new Set(groupMembers(row.id, context).map((item) => item.student_id)).size}{" "}
                {moduleI18n.t("school:copy.students2")}
              </option>
            ))}
          </Select>
        </Panel>
      )}
      {selected ? (
        <GroupRelations model={studio} />
      ) : (
        <EmptyState title={moduleI18n.t("school:copy.startByCreatingTheFirstGroup")}>
          {t("groups.emptyDescription")}
        </EmptyState>
      )}
      <Dialog
        open={adding && creationMethod === "choose"}
        onClose={() => setAdding(false)}
        title={moduleI18n.t("school:copy.howWouldYouLikeToCreateGroups")}
        showCancel
        description={t("groups.creationDescription")}
        className="max-w-3xl"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Button
            variant="secondary"
            disabled={!Object.keys(classOptions).length}
            onClick={() => setCreationMethod("class")}
            className="h-auto min-h-36 justify-start p-5 text-left"
            contentClassName="flex-col items-start gap-3"
          >
            <span className="text-lg font-semibold">{t("groups.wholeClass")}</span>
            <span className="text-sm font-normal text-(--color-muted-foreground)">
              {t("groups.wholeClassDescription")}
            </span>
          </Button>
          <Button
            variant="secondary"
            className="h-auto min-h-36 justify-start p-5 text-left"
            contentClassName="flex-col items-start gap-3"
            onClick={() => setCreationMethod("filtered")}
          >
            <span className="text-lg font-semibold">{t("filtered.title")}</span>
            <span className="text-sm font-normal text-(--color-muted-foreground)">
              {t("filtered.methodHint")}
            </span>
          </Button>
          <Button
            variant="secondary"
            className="h-auto min-h-36 justify-start p-5 text-left"
            contentClassName="flex-col items-start gap-3"
            onClick={() => setCreationMethod("automatic")}
          >
            <span className="text-lg font-semibold">
              {moduleI18n.t("school:copy.splitAutomatically")}
            </span>
            <span className="text-sm font-normal text-(--color-muted-foreground)">
              {moduleI18n.t("school:copy.splitAlphabeticallyIntoSimilarSizedGroupsOr")}
            </span>
          </Button>
          <Button
            variant="secondary"
            className="h-auto min-h-36 justify-start p-5 text-left"
            contentClassName="flex-col items-start gap-3"
            disabled={!can("users.manage") || !accounts.isSuccess}
            onClick={() => setCreationMethod("manual")}
          >
            <span className="text-lg font-semibold">
              {moduleI18n.t("school:copy.selectStudentsManually")}
            </span>
            <span className="text-sm font-normal text-(--color-muted-foreground)">
              {moduleI18n.t("school:copy.filterStudentsAcrossTheSchoolAndCombine")}
            </span>
          </Button>
        </div>
      </Dialog>
      {adding && creationMethod === "class" && (
        <RecordDialog
          title={t("groups.wholeClass")}
          description={t("groups.wholeClassDescription")}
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
