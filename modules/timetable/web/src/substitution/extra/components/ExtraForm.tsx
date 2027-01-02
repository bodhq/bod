import {
  CommandForm,
  DateTimeRangePicker,
  ErrorState,
  FormGrid,
  LoadingState,
  rowLabel,
  Select,
  SupportingText,
  Textarea,
  useTranslation,
} from "@bod/core";

import { extraLimits } from "../api";
import { useExtraForm } from "../hooks/useExtraForm";

export function ExtraForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const m = useExtraForm();
  const change = (key: keyof typeof m.values, value: string) =>
    m.setValues((current) => ({ ...current, [key]: value }));
  return (
    <CommandForm
      presentation="dialog"
      title={t("extra.create")}
      values={m.values}
      onClose={onClose}
      onSubmit={m.save}
      disabled={!m.valid}
      submitLabel={t("extra.submit")}
    >
      <SupportingText>{t("extra.approvalHint")}</SupportingText>
      {!m.teacher && (m.years.isLoading || m.resources.isLoading) && <LoadingState />}
      {!m.teacher && (m.years.error != null || m.resources.error != null) && (
        <ErrorState
          error={m.years.error ?? m.resources.error}
          onRetry={() => {
            void m.years.refetch();
            void m.resources.refetch();
          }}
        />
      )}
      {m.teacher ? (
        m.own.isPending ? (
          <LoadingState />
        ) : m.own.isError ? (
          <ErrorState error={m.own.error} onRetry={m.own.refetch} />
        ) : (
          <Select
            searchable
            label={t("extra.course")}
            value={m.values.course}
            onValueChange={(value) => change("course", value)}
            required
          >
            <option value="">{t("extra.choose")}</option>
            {m.courses.map(([id, row]) => (
              <option
                data-short-label={row.group_name}
                data-category={row.subject_name}
                key={id}
                value={id}
              >
                {row.subject_name}, {row.group_name}
              </option>
            ))}
          </Select>
        )
      ) : (
        <FormGrid>
          {(
            [
              ["group", m.groups, "extra.group"],
              ["subject", m.subjects, "extra.subject"],
              ["teacher", m.users, "extra.teacher"],
            ] as const
          ).map(([field, source, label]) => (
            <Select
              key={field}
              searchable
              required
              label={t(label)}
              value={m.values[field]}
              onValueChange={(value) => change(field, value)}
            >
              <option value="">{t("extra.choose")}</option>
              {source.rows.map((row) => (
                <option key={String(row.id)} value={String(row.id)}>
                  {rowLabel(row)}
                </option>
              ))}
            </Select>
          ))}
        </FormGrid>
      )}
      <DateTimeRangePicker
        required
        singleDay
        value={{ from: m.values.starts, to: m.values.ends }}
        onChange={({ from: starts, to: ends }) => m.setValues({ ...m.values, starts, ends })}
      />
      <Select
        searchable
        label={t("extra.room")}
        value={m.values.room}
        onValueChange={(value) => change("room", value)}
      >
        <option value="">{t("extra.noRoom")}</option>
        {m.roomChoices.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
      <Textarea
        label={t("extra.note")}
        maxLength={extraLimits.proposal}
        value={m.values.note}
        onChange={(event) => change("note", event.target.value)}
      />
    </CommandForm>
  );
}
