import type { Row } from "@bod/core";
import type { GroupContext } from "../membership";

import {
  Button,
  Checkbox,
  DatePicker,
  DetailList,
  Dialog,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  rowLabel,
  Select,
  StepProgress,
  useDiscardChanges,
  useTranslation,
} from "@bod/core";

import { gradeCategory } from "../../classes/grade-category";
import { useAutomaticGroupBuilder } from "../hooks/useAutomaticGroupBuilder";

export function AutomaticGroupBuilder({
  open,
  classes,
  specializations,
  studyFields,
  context,
  onClose,
  onBack,
  onCreated,
}: {
  open: boolean;
  classes: Row[];
  specializations: Row[];
  studyFields: Row[];
  context: GroupContext;
  onClose: () => void;
  onBack: () => void;
  onCreated: (id: string) => void;
}) {
  const { t } = useTranslation("school");
  const {
    dirty,
    scope,
    source,
    setSource,
    setClassId,
    setMethod,
    divisionName,
    setDivisionName,
    count,
    setCount,
    setNames,
    setMapping,
    day,
    setDay,
    review,
    setReview,
    confirmRecompute,
    setConfirmRecompute,
    prepared,
    createdGroups,
    queries,
    divisions,
    existing,
    classroom,
    selectedMethod,
    groupCount,
    title,
    groupKey,
    groupName,
    enrollments,
    specializationIds,
    groupIndex,
    counts,
    affected,
    uncovered,
    earliest,
    valid,
    generate,
    reset,
    locked,
  } = useAutomaticGroupBuilder({ open, classes, context, onCreated });
  const close = useDiscardChanges(dirty, generate.isPending, () => {
    reset();
    onClose();
  });
  return (
    <Dialog
      open={open}
      onClose={close}
      title={moduleI18n.t("school:copy.createGroupsAutomatically")}
      description={moduleI18n.t("school:copy.splitAClassAlphabeticallyOrBySpecialisation")}
      className="max-w-4xl"
    >
      <div className="ui-stack">
        <StepProgress
          steps={[
            moduleI18n.t("school:copy.setUpADivision"),
            moduleI18n.t("school:copy.reviewGroups"),
          ]}
          current={review ? 1 : 0}
        />
        {queries.some((query) => query.isLoading) ? (
          <LoadingState>{moduleI18n.t("school:copy.loadingDivisionRules")}</LoadingState>
        ) : queries.some((query) => query.isError) ? (
          <ErrorState
            title={moduleI18n.t("school:copy.couldNotLoadDivisionRules")}
            onRetry={() => Promise.all(queries.map((query) => query.refetch()))}
          />
        ) : (
          <>
            {!review && (
              <>
                <div className="flex flex-wrap items-end gap-3">
                  <Select
                    label={moduleI18n.t("school:copy.prepareDivision")}
                    fieldWidth="standard"
                    value={source}
                    disabled={locked}
                    onValueChange={(value) => {
                      setSource(value);
                      setConfirmRecompute(false);
                      setMapping({});
                      const division = divisions.find((row) => row.id === value);
                      if (division) setDay(String(division.effective_from));
                    }}
                  >
                    <option value="">{moduleI18n.t("school:copy.newClassDivision")}</option>
                    {divisions
                      .filter(
                        (row) =>
                          row.method !== "manual" &&
                          classes.some((classroom) => classroom.id === row.class_id),
                      )
                      .map((row) => (
                        <option key={String(row.id)} value={String(row.id)}>
                          {rowLabel(row)}
                        </option>
                      ))}
                  </Select>
                  {!prepared && (
                    <Button variant="secondary" onClick={reset}>
                      {moduleI18n.t("school:copy.newSetup")}
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label={moduleI18n.t("school:copy.sourceClass")}
                    value={String(classroom?.id ?? "")}
                    disabled={!!existing || locked}
                    onValueChange={(value) => {
                      setClassId(value);
                      setNames({});
                      setMapping({});
                    }}
                  >
                    <option value="">{moduleI18n.t("school:copy.chooseAClass")}</option>
                    {classes.map((row) => (
                      <option
                        data-category={gradeCategory(row)}
                        key={String(row.id)}
                        value={String(row.id)}
                      >
                        {rowLabel(row)}
                      </option>
                    ))}
                  </Select>
                  <Select
                    label={moduleI18n.t("school:copy.automaticDivisionMethod")}
                    value={selectedMethod}
                    disabled={!!existing || locked}
                    onValueChange={(value) => setMethod(value)}
                  >
                    <option value="alphabetical">
                      {moduleI18n.t("school:copy.alphabeticallyWithSimilarGroupSizes")}
                    </option>
                    <option value="specialization">
                      {moduleI18n.t("school:copy.bySpecialisationUsingRules")}
                    </option>
                    <option value="study_field">
                      {moduleI18n.t("school:copy.byFieldOfStudyUsingRules")}
                    </option>
                  </Select>
                  <Input
                    label={moduleI18n.t("school:copy.divisionName")}
                    value={existing ? rowLabel(existing) : divisionName}
                    disabled={!!existing || locked}
                    placeholder={title}
                    onChange={(event) => setDivisionName(event.target.value)}
                  />
                  <DatePicker
                    label={moduleI18n.t("school:copy.divisionValidFrom")}
                    required
                    min={earliest}
                    max={scope?.interval.end}
                    value={day}
                    disabled={locked}
                    onChange={(value) => {
                      setDay(value);
                      setConfirmRecompute(false);
                    }}
                  />
                </div>
                {!existing && (
                  <Input
                    label={moduleI18n.t("school:copy.numberOfResultingGroups")}
                    type="number"
                    min={2}
                    max={10}
                    fieldWidth="short"
                    value={count}
                    disabled={locked}
                    onChange={(event) =>
                      setCount(Math.max(2, Math.min(10, Number(event.target.value) || 2)))
                    }
                  />
                )}
                <div className="space-y-3">
                  <h3 className="font-semibold">{moduleI18n.t("school:copy.resultingGroups")}</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: groupCount }, (_, index) => (
                      <Input
                        key={groupKey(index)}
                        label={moduleI18n.t("school:copy.group2", { value0: index + 1 })}
                        value={groupName(index)}
                        disabled={!!existing || locked}
                        onChange={(event) =>
                          setNames((previous) => ({ ...previous, [index]: event.target.value }))
                        }
                      />
                    ))}
                  </div>
                  {existing && groupCount < 2 && (
                    <p className="text-sm text-(--color-warning)">
                      {moduleI18n.t("school:copy.thisDivisionHasFewerThanTwoTarget")}
                    </p>
                  )}
                </div>
                {["specialization", "study_field"].includes(selectedMethod) && (
                  <div className="space-y-3">
                    <h3 className="font-semibold">
                      {selectedMethod === "study_field"
                        ? moduleI18n.t("school:copy.targetGroupsForFieldsOfStudy")
                        : moduleI18n.t("school:copy.targetGroupsForSpecialisations")}
                    </h3>
                    {specializationIds.filter(Boolean).map((id) => (
                      <Select
                        key={id}
                        label={rowLabel(
                          (selectedMethod === "study_field" ? studyFields : specializations).find(
                            (row) => row.id === id,
                          ) ?? {
                            name: moduleI18n.t("school:copy.unavailableFieldOrSpecialisation"),
                          },
                        )}
                        value={groupIndex(id)}
                        disabled={!!existing || locked}
                        onValueChange={(value) =>
                          setMapping((previous) => ({
                            ...previous,
                            [id]: Number(value),
                          }))
                        }
                      >
                        {groupIndex(id) < 0 && (
                          <option value={-1}>{moduleI18n.t("school:copy.missingRule")}</option>
                        )}
                        {Array.from({ length: groupCount }, (_, index) => (
                          <option key={groupKey(index)} value={index}>
                            {groupName(index)}
                          </option>
                        ))}
                      </Select>
                    ))}
                    {uncovered && (
                      <p role="alert" className="text-sm text-(--color-warning)">
                        {moduleI18n.t("school:copy.someStudentsHaveNoFieldSpecialisationOr")}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
            <Panel as="div" className="ui-stack">
              <PanelHeader
                level="h3"
                title={
                  review
                    ? moduleI18n.t("school:copy.reviewBeforeCreating")
                    : moduleI18n.t("school:copy.countPreview")
                }
                description={
                  <>
                    {classroom
                      ? rowLabel(classroom)
                      : moduleI18n.t("school:copy.chooseASourceClass")}
                    {","} {enrollments.length} {moduleI18n.t("school:copy.studentsEnrolledOn")}{" "}
                    {day || moduleI18n.t("school:copy.theSelectedDate")}
                  </>
                }
              />
              <DetailList
                items={counts.map((value, index) => ({
                  key: groupKey(index),
                  label: groupName(index),
                  value: (
                    <>
                      {value} {moduleI18n.t("school:copy.students")}
                    </>
                  ),
                }))}
              />
              <p className="mt-3 text-xs text-(--color-muted-foreground)">
                {selectedMethod === "alphabetical"
                  ? moduleI18n.t("school:copy.theServerDeterminesTheFinalOrderBy")
                  : moduleI18n.t("school:copy.assignmentUsesTheSpecialisationRecordedInClass")}{" "}
                {moduleI18n.t("school:copy.membershipValidityRespectsEnrollmentInTheSource")}
              </p>
            </Panel>
            {affected.length > 0 && (
              <Checkbox
                label={t("automatic.recompute", { count: affected.length, day })}
                checked={confirmRecompute}
                disabled={generate.isPending}
                onChange={(event) => setConfirmRecompute(event.target.checked)}
              />
            )}
            {generate.isError && (
              <ErrorState
                title={
                  prepared
                    ? moduleI18n.t("school:copy.theDivisionSetupIsSavedGroupsContinuing", {
                        value0: createdGroups.length,
                      })
                    : moduleI18n.t("school:copy.couldNotCreateTheDivision")
                }
                error={generate.error}
              />
            )}
            <FormActions
              onCancel={close}
              dirty={dirty}
              onBack={() => (review ? setReview(false) : onBack())}
              backLabel={
                review
                  ? moduleI18n.t("school:copy.backToSettings")
                  : moduleI18n.t("school:copy.backToDivisionMethod")
              }
              backDisabled={!!prepared}
              pending={generate.isPending}
              disabled={!valid}
              onSubmit={() => (review ? generate.mutate() : setReview(true))}
              submitLabel={
                review
                  ? prepared
                    ? moduleI18n.t("school:copy.continueCreating")
                    : moduleI18n.t("school:copy.createGroupsAutomatically2")
                  : moduleI18n.t("school:copy.reviewDivision")
              }
            />
          </>
        )}
      </div>
    </Dialog>
  );
}
