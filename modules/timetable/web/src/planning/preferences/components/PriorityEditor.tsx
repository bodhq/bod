import type { Row } from "@bod/core";
import type { PreferenceDefault } from "../api";
import type { PreferenceCode } from "../options";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  DetailSection,
  Dialog,
  ErrorState,
  FormActions,
  FormGrid,
  Input,
  Select,
  SettingRow,
  SettingsList,
  Stack,
  SupportingText,
  SwitchField,
  TimePicker,
  useConfirm,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useId, useState } from "react";

import { dayName } from "../daily-ends";
import { usePriorityEditor } from "../hooks/usePriorityEditor";
import { lunchMinutes, lunchOverlap } from "../lunch-example";
import { DailyEndEditor } from "./DailyEndEditor";
import { RuleVisual } from "./RuleVisual";

export function PriorityEditor({
  code,
  current,
  slots,
  definition,
  version,
  teachers,
  rooms,
  targets,
  classes,
  onClose,
}: {
  code: PreferenceCode;
  current?: Row;
  slots: Row[];
  definition: PreferenceDefault;
  version: Row;
  teachers: Record<string, string>;
  rooms: Record<string, string>;
  targets: Record<"teaching_assignment_id" | "subject_id" | "group_id", Record<string, string>>;
  classes: Record<string, string>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const model = usePriorityEditor({ code, current, definition, version, onSaved: onClose });
  const { parameters, change, save, dirty } = model;
  const confirm = useConfirm();
  const formId = useId();
  const [target, setTarget] = useState<"teaching_assignment_id" | "subject_id" | "group_id">(() =>
    current?.parameters &&
    typeof current.parameters === "object" &&
    "teaching_assignment_id" in current.parameters &&
    current.parameters.teaching_assignment_id
      ? "teaching_assignment_id"
      : current?.parameters &&
          typeof current.parameters === "object" &&
          "group_id" in current.parameters &&
          current.parameters.group_id
        ? "group_id"
        : "subject_id",
  );
  useUnsavedChanges(dirty && !save.isSuccess);
  const close = () => {
    if (save.isPending) return;
    if (!dirty) return onClose();
    confirm({
      title: t("priority.discardTitle"),
      description: t("priority.discardDescription"),
      confirmLabel: t("view.discard"),
      destructive: true,
      onConfirm: onClose,
    });
  };
  const number = (
    key:
      | "max_gaps"
      | "student_weight"
      | "min_day_distance"
      | "max_periods_per_day"
      | "max_distance"
      | "duration_minutes",
    min: number,
    max: number,
  ) => (
    <Input
      key={key}
      type="number"
      required
      min={min}
      max={max}
      step={1}
      label={t(`priority.field.${key}`)}
      value={String(parameters[key] ?? "")}
      onChange={(event) => change(key, event.target.value === "" ? "" : Number(event.target.value))}
      disabled={save.isPending || version.status !== "draft"}
    />
  );
  const time = (
    key: "earliest_start" | "latest_end" | "window_start" | "window_end",
    required = false,
  ) => (
    <TimePicker
      key={key}
      required={required}
      label={t(`priority.field.${key}`)}
      value={String(parameters[key] ?? "").slice(0, 5)}
      onChange={(time) => change(key, time || null)}
      disabled={save.isPending || version.status !== "draft"}
    />
  );
  const reference = (
    key:
      | "teacher_id"
      | "office_room_id"
      | "room_id"
      | "teaching_assignment_id"
      | "subject_id"
      | "group_id",
    options: Record<string, string>,
  ) => (
    <Select
      key={key}
      searchable
      label={t(`priority.field.${key}`)}
      value={String(parameters[key] ?? "")}
      onValueChange={(value) => change(key, value)}
      required
      disabled={save.isPending || version.status !== "draft"}
    >
      <option value="">{t("priority.choose")}</option>
      {parameters[key] && !options[String(parameters[key])] ? (
        <option value={String(parameters[key])}>{t("priority.unavailable")}</option>
      ) : null}
      {Object.entries(options)
        .sort((a, b) => a[1].localeCompare(b[1], i18n.resolvedLanguage))
        .map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
    </Select>
  );
  const days = parameters.preferred_days as number[] | undefined;
  const invalidWindow =
    (code === "lunch_break" &&
      !(
        lunchMinutes(parameters.window_end) - lunchMinutes(parameters.window_start) >=
        Number(parameters.duration_minutes)
      )) ||
    (["teacher_time", "teaching_time"].includes(code) &&
      !!parameters.earliest_start &&
      !!parameters.latest_end &&
      String(parameters.earliest_start) >= String(parameters.latest_end));
  const lunchDuration = Number(parameters.duration_minutes);
  const lunchStart = lunchMinutes(parameters.window_start);
  const lunchEnd = lunchStart + lunchDuration;
  const showLunchExample =
    code === "lunch_break" &&
    !invalidWindow &&
    Number.isInteger(lunchDuration) &&
    lunchDuration > 0;
  const overlap = showLunchExample ? lunchOverlap(slots, lunchStart, lunchEnd) : undefined;
  const lunchTime = (minutes: number) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(2000, 0, 1, 0, minutes)));
  const missing =
    (code === "teacher_time" && (!parameters.teacher_id || !days?.length)) ||
    (code === "prefer_near_office" && (!parameters.teacher_id || !parameters.office_room_id)) ||
    (["teaching_time", "prefer_room"].includes(code) && !parameters[target]) ||
    (code === "teaching_time" && !days?.length) ||
    (code === "prefer_room" && !parameters.room_id);
  return (
    <Dialog
      open
      title={t(`priority.${code}`)}
      description={t(`priority.hint.${code}`)}
      onClose={close}
      busy={save.isPending}
    >
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (
            !invalidWindow &&
            !missing &&
            (dirty || !current) &&
            version.status === "draft" &&
            !save.isPending
          )
            save.mutate();
        }}
      >
        <SettingsList>
          {code === "lunch_break" ? (
            <SwitchField
              label={t("priority.lunchEnabled")}
              checked={Number(model.weight) > 0}
              onChange={(checked) => model.setWeight(checked ? "1" : "0")}
              disabled={save.isPending || version.status !== "draft"}
            />
          ) : (
            <Input
              type="number"
              label={t("priority.weight")}
              required
              min={0}
              step={1}
              max={1000000}
              value={model.weight}
              onChange={(event) => model.setWeight(event.target.value)}
              disabled={save.isPending || version.status !== "draft"}
              description={t("priority.weightHint")}
            />
          )}
          {code === "lunch_break" && (
            <Stack spacing="compact">
              <ChoiceGroup
                showLabel
                label={t("priority.lunchAudience")}
                value={String(parameters.scope ?? "class")}
                onChange={(value) => {
                  change("scope", value);
                  change("group_id", null);
                  change("teacher_id", null);
                }}
                disabled={save.isPending || version.status !== "draft"}
                options={[
                  { value: "class", label: t("priority.scope.student") },
                  { value: "teacher", label: t("priority.scope.teacher") },
                ]}
              />
              <Select
                searchable
                label={t("priority.lunchScope")}
                value={String(
                  (parameters.scope === "teacher" ? parameters.teacher_id : parameters.group_id) ??
                    "",
                )}
                onValueChange={(value) =>
                  change(parameters.scope === "teacher" ? "teacher_id" : "group_id", value || null)
                }
                disabled={save.isPending || version.status !== "draft"}
              >
                <option value="">
                  {t(
                    parameters.scope === "teacher" ? "priority.allTeachers" : "priority.allClasses",
                  )}
                </option>
                {Object.entries(parameters.scope === "teacher" ? teachers : classes).map(
                  ([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ),
                )}
              </Select>
              <FormGrid>
                {time("window_start", true)}
                {time("window_end", true)}
              </FormGrid>
              {number("duration_minutes", 1, 180)}
              <p className="field-description">{t("priority.lunchTimingHint")}</p>
              {showLunchExample && (
                <SettingRow
                  title={t("priority.lunchEarliest")}
                  description={
                    overlap
                      ? t("priority.lunchOverlap", {
                          from: lunchTime(overlap.from),
                          to: lunchTime(overlap.to),
                          start: lunchTime(lunchStart),
                        })
                      : t("priority.lunchExampleHint")
                  }
                >
                  <strong>
                    {t("priority.lunchInterval", {
                      start: lunchTime(lunchStart),
                      end: lunchTime(lunchEnd),
                    })}
                  </strong>
                </SettingRow>
              )}
              {overlap &&
                overlap.to + lunchDuration <= lunchMinutes(parameters.window_end) &&
                version.status === "draft" && (
                  <div className="page-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={save.isPending}
                      onClick={() =>
                        change(
                          "window_start",
                          `${String(Math.floor(overlap.to / 60)).padStart(2, "0")}:${String(overlap.to % 60).padStart(2, "0")}`,
                        )
                      }
                    >
                      {t("priority.lunchAfter", { time: lunchTime(overlap.to) })}
                    </Button>
                  </div>
                )}
            </Stack>
          )}
          {code !== "lunch_break" && "scope" in parameters && (
            <ChoiceGroup
              showLabel
              label={t("priority.field.scope")}
              value={String(parameters.scope)}
              onChange={(value) => change("scope", value)}
              disabled={save.isPending || version.status !== "draft"}
              options={(["both", "teacher", "student"] as const).map((value) => ({
                value,
                label: t(`priority.scope.${value}`),
              }))}
            />
          )}
          {code === "minimize_gaps" && (
            <>
              {number("max_gaps", 0, 30)}
              {"student_weight" in definition.parameters && parameters.scope !== "teacher" && (
                <DetailSection title={t("priority.studentGapImportance")}>
                  <Stack>
                    <SupportingText>{t("priority.studentGapHint")}</SupportingText>
                    {number("student_weight", 1, 1000)}
                  </Stack>
                </DetailSection>
              )}
            </>
          )}
          {code === "avoid_late_ends" && (
            <>
              {time("latest_end", true)}
              {"penalty_mode" in definition.parameters && (
                <ChoiceGroup
                  showLabel
                  label={t("priority.lateScoring")}
                  value={String(parameters.penalty_mode ?? "days")}
                  options={(["days", "quarter_hours"] as const).map((value) => ({
                    value,
                    label: t(`priority.lateScoring.${value}`),
                  }))}
                  onChange={(value) => change("penalty_mode", value)}
                  disabled={save.isPending || version.status !== "draft"}
                />
              )}
              {"latest_end_by_day" in definition.parameters && (
                <DailyEndEditor
                  parameters={parameters}
                  onChange={(key, value) => change(key, value)}
                  priorities={"day_weights" in definition.parameters}
                  disabled={save.isPending || version.status !== "draft"}
                />
              )}
            </>
          )}
          {code === "spread_subjects" && (
            <FormGrid>
              {number("min_day_distance", 1, 6)}
              {number("max_periods_per_day", 1, 16)}
            </FormGrid>
          )}
          {["teaching_time", "prefer_room"].includes(code) && (
            <>
              <ChoiceGroup
                showLabel
                label={t("commands.target")}
                value={target}
                disabled={save.isPending || version.status !== "draft"}
                onChange={(value) => {
                  setTarget(value as typeof target);
                  for (const key of ["teaching_assignment_id", "subject_id", "group_id"])
                    change(key, null);
                }}
                options={[
                  { value: "teaching_assignment_id", label: t("commands.assignment") },
                  { value: "subject_id", label: t("commands.subject") },
                  { value: "group_id", label: t("commands.group") },
                ]}
              />
              {reference(target, targets[target])}
            </>
          )}
          {code === "prefer_room" && reference("room_id", rooms)}
          {["teacher_time", "prefer_near_office"].includes(code) &&
            reference("teacher_id", teachers)}
          {["teacher_time", "teaching_time"].includes(code) && (
            <>
              <FormGrid>
                {time("earliest_start")}
                {time("latest_end")}
              </FormGrid>
              <fieldset className="ui-field">
                <legend>{t("priority.days")}</legend>
                <div className="planner-rule-weekdays">
                  {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                    <Checkbox
                      key={day}
                      label={dayName(day, i18n.resolvedLanguage, "short")}
                      aria-label={dayName(day, i18n.resolvedLanguage)}
                      checked={days?.includes(day) ?? false}
                      disabled={save.isPending || version.status !== "draft"}
                      onChange={(event) =>
                        change(
                          "preferred_days",
                          event.target.checked
                            ? [...(days ?? []), day].sort((a, b) => a - b)
                            : days?.filter((value) => value !== day),
                        )
                      }
                    />
                  ))}
                </div>
              </fieldset>
            </>
          )}
          {code === "prefer_near_office" && (
            <>
              {reference("office_room_id", rooms)}
              {number("max_distance", 0, 100000)}
            </>
          )}
        </SettingsList>
        {Number(model.weight) > 0 &&
          !invalidWindow &&
          !missing &&
          [
            "lunch_break",
            "avoid_late_ends",
            "teaching_time",
            "teacher_time",
            "spread_subjects",
            "minimize_gaps",
          ].includes(code) && (
            <RuleVisual
              code={code}
              parameters={parameters}
              slots={slots}
              roomName={(id) => rooms[id] ?? t("priority.selectedRoom")}
            />
          )}
        {invalidWindow && (
          <ErrorState
            message={t(
              code === "lunch_break" ? "priority.lunchInvalidWindow" : "priority.invalidWindow",
            )}
          />
        )}
        {save.isError && <ErrorState error={save.error} />}
        {version.status === "draft" && (
          <FormActions
            status={
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={save.isPending}
                onClick={model.resetDefaults}
              >
                {t("priority.restoreDefaults")}
              </Button>
            }
            form={formId}
            onCancel={close}
            pending={save.isPending}
            dirty={dirty}
            disabled={(!dirty && !!current) || !!missing || invalidWindow}
            submitLabel={t(code === "lunch_break" ? "priority.saveRule" : "priority.save")}
          />
        )}
      </form>
    </Dialog>
  );
}
