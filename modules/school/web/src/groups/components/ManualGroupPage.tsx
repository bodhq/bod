import type { usePlanningGroups } from "../hooks/usePlanningGroups";

import {
  addDays,
  Button,
  DateRangePicker,
  dateLabel,
  ErrorState,
  FormActions,
  Input,
  observeScrollEdges,
  Panel,
  PanelHeader,
  rowLabel,
  Select,
  Stack,
  SupportingText,
  TaskPage,
  useDiscardChanges,
  useTranslation,
  useUnsavedChanges,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { groupCategory, groupMembers } from "../membership";
import { StudentIdentifier } from "./StudentIdentifier";
import { StudentSelectionTable } from "./StudentSelectionTable";

type Model = Pick<
  ReturnType<typeof usePlanningGroups>,
  | "adding"
  | "creationMethod"
  | "save"
  | "setAdding"
  | "review"
  | "name"
  | "created"
  | "setName"
  | "from"
  | "setFrom"
  | "to"
  | "setTo"
  | "selectionValid"
  | "classes"
  | "data"
  | "membershipContext"
  | "validPeriod"
  | "scope"
  | "chosen"
  | "setChosen"
  | "sourceGroup"
  | "setSourceGroup"
  | "groups"
  | "students"
  | "setReview"
>;

export function ManualGroupPage({ model }: { model: Model }) {
  const { t } = useTranslation("school");
  const {
    adding,
    creationMethod,
    save,
    setAdding,
    review,
    name,
    created,
    setName,
    from,
    setFrom,
    to,
    setTo,
    selectionValid,
    classes,
    data,
    membershipContext,
    validPeriod,
    scope,
    chosen,
    setChosen,
    sourceGroup,
    setSourceGroup,
    groups,
    students,
    setReview,
  } = model;
  const dirty =
    !!name ||
    !!chosen.length ||
    !!sourceGroup ||
    from !== (scope?.interval.start ?? "") ||
    to !== (scope?.interval.end ?? "");
  useUnsavedChanges(adding && creationMethod === "manual" && (dirty || save.isPending));
  const close = useDiscardChanges(dirty, save.isPending, () => setAdding(false));
  const reviewContext = membershipContext;
  const overlaps = groups.flatMap((group) => {
    const shared = [
      ...new Set(groupMembers(group.id, reviewContext).map((member) => String(member.student_id))),
    ].filter((id) => chosen.includes(id));
    return shared.length ? [{ group, count: shared.length }] : [];
  });
  return (
    <TaskPage
      busy={save.isPending}
      contentKey={review ? "review" : "edit"}
      open={adding && creationMethod === "manual"}
      onClose={close}
      title={t(review ? "manual.reviewTitle" : "manual.title")}
    >
      <Stack spacing="compact">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t("manual.name")}
            placeholder={t("manual.namePlaceholder")}
            value={name}
            disabled={!!created || save.isPending}
            onChange={(event) => setName(event.target.value)}
          />
          <DateRangePicker
            allowOpenEnd
            label={t("manual.period")}
            min={scope?.interval.start}
            max={scope ? addDays(scope.interval.end, -1) : undefined}
            reserveErrors={[t("manual.invalidPeriod")]}
            error={from && !validPeriod ? t("manual.invalidPeriod") : undefined}
            description={
              !to && validPeriod
                ? t("manual.openEndHint", { date: dateLabel(addDays(reviewContext.to, -1)) })
                : review
                  ? t("manual.periodHint")
                  : undefined
            }
            value={{ from, to: to ? addDays(to, -1) : "" }}
            disabled={!!created || save.isPending}
            onChange={({ from, to }) => {
              setFrom(from);
              setTo(to ? addDays(to, 1) : "");
            }}
          />
        </div>
        {!review ? (
          <>
            <StudentSelectionTable
              students={Array.from(students.roster.values())}
              classes={classes}
              specializations={data.rows("specializations")}
              context={{ ...reviewContext, groups }}
              selected={chosen}
              onChange={setChosen}
            />
            <Panel stack>
              <PanelHeader level="h3" title={t("manual.addSource")} />
              <div className="page-actions">
                <Select
                  label={t("manual.source")}
                  fieldWidth="standard"
                  value={sourceGroup}
                  onValueChange={(value) => setSourceGroup(value)}
                >
                  <option value="">{t("manual.chooseSource")}</option>
                  {groups.map((row) => (
                    <option
                      data-category={groupCategory(row)}
                      key={String(row.id)}
                      value={String(row.id)}
                    >
                      {rowLabel(row)}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="secondary"
                  disabled={!sourceGroup}
                  onClick={() =>
                    setChosen((previous) => [
                      ...new Set([
                        ...previous,
                        ...groupMembers(sourceGroup, reviewContext)
                          .map((row) => String(row.student_id))
                          .filter((id) => students.roster.get(id)?.active),
                      ]),
                    ])
                  }
                >
                  {t("manual.addMembers")}
                </Button>
              </div>
            </Panel>
          </>
        ) : (
          <div className="space-y-3">
            <ValueGroup>
              <ValueText>{t("manual.memberCount", { count: chosen.length })}</ValueText>
            </ValueGroup>
            <p className="text-sm">{t("manual.reviewDescription", { name })}</p>
            <div
              ref={observeScrollEdges}
              className="grid max-h-64 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-2 overflow-y-auto"
            >
              {chosen.map((id) => (
                <p key={id} className="flex flex-wrap items-center gap-2 text-sm wrap-anywhere">
                  {students.roster.get(id)?.name ?? t("selection.unavailable")}
                  <StudentIdentifier value={students.roster.get(id)?.identifier} />
                </p>
              ))}
            </div>
            <Panel aria-label={t("manual.overlaps")} className="ui-stack">
              <PanelHeader
                level="h3"
                title={t("manual.overlapsTitle")}
                description={t("manual.overlapsHint")}
              />
              {reviewContext.membershipAvailable ? (
                overlaps.length ? (
                  <ul className="mt-3">
                    {overlaps.map(({ group, count }) => (
                      <li
                        key={String(group.id)}
                        className="flex justify-between gap-3 py-2 text-sm"
                      >
                        <span>{rowLabel(group)}</span>
                        <ValueText>{t("manual.shared", { count })}</ValueText>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm">{t("manual.noOverlaps")}</p>
                )
              ) : (
                <SupportingText tone="warning" className="mt-3">
                  {t("manual.unknownOverlaps")}
                </SupportingText>
              )}
            </Panel>
          </div>
        )}
        {save.isError && (
          <ErrorState
            title={created ? t("members.created") : t("manual.error")}
            error={save.error}
          />
        )}
        <FormActions
          onCancel={close}
          dirty={dirty}
          onBack={review ? () => setReview(false) : undefined}
          backLabel={t("manual.back")}
          backDisabled={!!created}
          pending={save.isPending}
          disabled={!name.trim() || !selectionValid || !validPeriod}
          onSubmit={() => (review ? save.mutate() : setReview(true))}
          submitLabel={
            review
              ? created
                ? t("manual.saveRemaining")
                : t("manual.create")
              : t("manual.review", { count: chosen.length })
          }
        />
      </Stack>
    </TaskPage>
  );
}
