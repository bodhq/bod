import type { MembershipSelection } from "@bod/api-client";
import type { useGroupStudents } from "../hooks/useGroupStudents";
import type { GroupContext } from "../membership";

import {
  addDays,
  Button,
  ChoiceGroup,
  CommandForm,
  DatePicker,
  DateRangePicker,
  ErrorState,
  LoadingState,
  SelectionPicker,
  Stack,
  today,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { membershipLimit, membershipPreview, useMembershipChange } from "../api";
import { StudentIdentifier, studentCode } from "./StudentIdentifier";

type Props = {
  group: string;
  name: string;
  context: GroupContext;
  students: ReturnType<typeof useGroupStudents>;
};

export function EditMembership(props: Props) {
  const { t } = useTranslation("school");
  const [show, toggle] = useState(false);
  return (
    <>
      <Button variant="secondary" disabled={!props.students.ready} onClick={() => toggle(true)}>
        {t("members.edit")}
      </Button>
      {show && <Editor {...props} close={() => toggle(false)} />}
    </>
  );
}

function Editor({ group, name, context, students, close }: Props & { close: () => void }) {
  const { t } = useTranslation("school");
  const day = today();
  const [start, from] = useState(day >= context.from && day < context.to ? day : context.from);
  const [end, to] = useState(context.to);
  const [operation, choose] = useState<NonNullable<MembershipSelection["operation"]>>("add");
  const [ids, select] = useState<string[]>([]);
  const current = new Set(
    context.memberships
      .filter(
        (item) =>
          item.group_id === group &&
          String(item.valid_from) <= start &&
          (!item.valid_to || String(item.valid_to) > start),
      )
      .map((item) => String(item.student_id)),
  );
  const labelFor = (id: string) => {
    const row = students.roster.get(id);
    return row
      ? [row.name, studentCode(row.identifier)].filter(Boolean).join(" / ")
      : t("selection.unavailable");
  };
  const options = Array.from(students.roster.values())
    .filter((row) =>
      operation === "remove"
        ? current.has(row.id)
        : operation === "add"
          ? row.active && !current.has(row.id)
          : row.active || current.has(row.id),
    )
    .map((row) => ({
      value: row.id,
      label: [row.name, row.identifier].filter(Boolean).join(" "),
    }));
  const selection: MembershipSelection = {
    student_ids: ids,
    on_date: start,
    operation,
    ...(operation === "add" ? { valid_to: end } : {}),
  };
  const eligible = new Set(options.map((item) => item.value));
  const valid =
    start >= context.from &&
    start < context.to &&
    (operation !== "add" || (start < end && end <= context.to)) &&
    ids.length > 0 &&
    ids.every((id) => eligible.has(id));
  const query = useQuery({
    queryKey: [...workspaceKey, "member-plan", group, selection],
    enabled: valid,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => membershipPreview(group, selection, signal),
  });
  const submit = useMembershipChange();
  const plan = valid ? query.data : undefined;
  const names = (entries: string[]) => entries.map(labelFor).join(", ");
  return (
    <CommandForm
      title={name}
      presentation="dialog"
      values={selection}
      recoverable
      onClose={close}
      disabled={
        !plan?.confirmation_available ||
        (!plan.added.length && !plan.removed.length) ||
        query.isFetching ||
        query.isError
      }
      submitTone={plan?.removed.length ? "danger" : undefined}
      submitLabel={t("people.apply")}
      onSubmit={() => submit(group, selection, plan?.preview_revision ?? "")}
    >
      <ChoiceGroup
        label={t("members.edit")}
        value={operation}
        onChange={(value) => {
          choose(value);
          select([]);
        }}
        options={(["add", "remove", "replace"] as const).map((value) => ({
          value,
          label: t(`members.${value}` as const),
        }))}
      />
      {operation === "replace" && <p>{t("members.replaceHint")}</p>}
      {operation === "add" ? (
        <DateRangePicker
          required
          label={t("manual.period")}
          min={context.from}
          max={addDays(context.to, -1)}
          value={{ from: start, to: addDays(end, -1) }}
          onChange={(range) => {
            if (range.from !== start) select([]);
            from(range.from);
            to(addDays(range.to, 1));
          }}
        />
      ) : (
        <DatePicker
          label={t("members.start")}
          value={start}
          required
          min={context.from}
          max={addDays(context.to, -1)}
          onChange={(value) => {
            from(value);
            select([]);
          }}
        />
      )}
      <SelectionPicker
        key={operation + start}
        bulk
        label={t("members.students")}
        limit={membershipLimit}
        options={options}
        renderLabel={({ value }) => {
          const row = students.roster.get(value);
          return (
            row && (
              <span className="ui-stack" data-spacing="label">
                <span>{row.name}</span>
                <StudentIdentifier value={row.identifier} />
              </span>
            )
          );
        }}
        value={ids}
        onChange={select}
      />
      {query.isLoading ? (
        <LoadingState layout="inline" />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : plan ? (
        <Stack spacing="compact">
          {!!plan.added.length && <p>{t("members.added", { names: names(plan.added) })}</p>}
          {!!plan.removed.length && <p>{t("members.removed", { names: names(plan.removed) })}</p>}
          <p>
            {t("members.impact", {
              count: plan.affected_lesson_ids?.length ?? 0,
              retained: plan.retained.length,
            })}
          </p>
          {!!plan.coverage?.length && <p>{t("members.coverage")}</p>}
          {!!plan.overlap_student_ids?.length && (
            <p>{t("members.overlap", { names: names(plan.overlap_student_ids) })}</p>
          )}
          {!plan.confirmation_available && <p role="alert">{t("members.blocked")}</p>}
        </Stack>
      ) : (
        !!ids.length && !valid && <p role="alert">{t("manual.invalid")}</p>
      )}
    </CommandForm>
  );
}
