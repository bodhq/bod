import type { usePlanningGroups } from "../hooks/usePlanningGroups";

import {
  addDays,
  Button,
  DateRangePicker,
  Dialog,
  DisclosureSummary,
  dateLabel,
  ErrorState,
  FormActions,
  Input,
  Panel,
  rowLabel,
  Select,
  StepProgress,
  useDiscardChanges,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { groupMembers } from "../membership";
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
  | "accounts"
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
  | "savedIds"
  | "setReview"
>;
export function ManualGroupDialog({ model }: { model: Model }) {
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
    accounts,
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
    savedIds,
    setReview,
  } = model;
  const dirty =
    !!name ||
    !!chosen.length ||
    !!sourceGroup ||
    from !== (scope?.interval.start ?? "") ||
    to !== (scope?.interval.end ?? "");
  const close = useDiscardChanges(dirty, save.isPending, () => setAdding(false));
  const reviewContext = membershipContext;
  const overlaps = groups.flatMap((group) => {
    const shared = [
      ...new Set(groupMembers(group.id, reviewContext).map((member) => String(member.student_id))),
    ].filter((id) => chosen.includes(id));
    return shared.length ? [{ group, count: shared.length }] : [];
  });
  return (
    <Dialog
      open={adding && creationMethod === "manual"}
      onClose={close}
      title={t(review ? "manual.reviewTitle" : "manual.title")}
      description={t("manual.description")}
      size="workspace"
    >
      <div className="ui-stack">
        <StepProgress
          steps={[t("manual.selectStep"), t("manual.reviewStep")]}
          current={review ? 1 : 0}
        />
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
            error={from && !validPeriod ? t("manual.invalidPeriod") : undefined}
            description={
              !to && validPeriod
                ? t("manual.openEndHint", { date: dateLabel(addDays(reviewContext.to, -1)) })
                : t("manual.periodHint")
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
              accounts={accounts.data ?? []}
              classes={classes}
              specializations={data.rows("specializations")}
              context={{ ...reviewContext, groups }}
              selected={chosen}
              onChange={setChosen}
            />
            <Panel as="details">
              <DisclosureSummary tabIndex={0}>{t("manual.addSource")}</DisclosureSummary>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <Select
                  label={t("manual.source")}
                  fieldWidth="standard"
                  value={sourceGroup}
                  onValueChange={(value) => setSourceGroup(value)}
                >
                  <option value="">{t("manual.chooseSource")}</option>
                  {groups.map((row) => (
                    <option key={String(row.id)} value={String(row.id)}>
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
                          .filter((id) => students.some((student) => student.id === id)),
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
            <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
              {chosen.map((id) => (
                <p key={id} className="text-sm">
                  {rowLabel(students.find((row) => row.id === id) ?? { id })}
                  {savedIds.includes(id) && (
                    <ValueText tone="success">{t("manual.saved")}</ValueText>
                  )}
                </p>
              ))}
            </div>
            <Panel aria-label={t("manual.overlaps")}>
              <h3 className="text-sm font-semibold">{t("manual.overlapsTitle")}</h3>
              <p className="mt-1 text-xs text-(--color-muted-foreground)">
                {t("manual.overlapsHint")}
              </p>
              {reviewContext.membershipAvailable ? (
                overlaps.length ? (
                  <ul className="mt-3 divide-y divide-(--color-border)">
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
                <p className="mt-3 text-sm text-(--color-warning)">{t("manual.unknownOverlaps")}</p>
              )}
            </Panel>
          </div>
        )}
        {save.isError && (
          <ErrorState
            title={
              created
                ? t("manual.partialError", { saved: savedIds.length, count: chosen.length })
                : t("manual.error")
            }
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
          disabled={!name.trim() || !chosen.length || !validPeriod}
          onSubmit={() => (review ? save.mutate() : setReview(true))}
          submitLabel={
            review
              ? created
                ? t("manual.saveRemaining")
                : t("manual.create")
              : t("manual.review", { count: chosen.length })
          }
        />
      </div>
    </Dialog>
  );
}
