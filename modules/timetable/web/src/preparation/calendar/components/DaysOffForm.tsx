import type { Row } from "@bod/core";

import {
  addDays,
  ChoiceGroup,
  CommandForm,
  DateRangePicker,
  DateText,
  DetailSection,
  Input,
  Select,
  SupportingText,
  toast,
  useCommandSession,
  useRecordCatalog,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMemo, useState } from "react";

import { prepareDaysOff, saveDaysOff } from "../api";
import { czechTerms, selectedTerms, type TermKind, termKinds } from "../czech-terms";
import { daysOffPreview } from "../days-off";
import { CzechTerms } from "./CzechTerms";

export function DaysOffForm({
  initialMode,
  year,
  month,
  days,
  plan,
  onClose,
  onSaved,
}: {
  initialMode: "manual" | "auto";
  year: Row;
  month: string;
  days: Row[];
  plan: Row;
  onClose: () => void;
  onSaved: (date: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const resource = useRecordCatalog().getResource("teaching_plan_calendar_days");
  const refresh = useWorkspaceRefresh();
  const checkSession = useCommandSession();
  const [period, setPeriod] = useState({ from: "", to: "" });
  const [preset, setPreset] = useState("holiday");
  const [note, setNote] = useState("");
  const choices = ["holiday", "break", "director", "custom"] as const;
  const selected = choices.find((choice) => choice === preset);
  const reason = selected === "custom" ? note : selected ? t(`daysOff.${selected}`) : "";
  const [progress, setProgress] = useState<{
    saved: number;
    total: number;
    failed: boolean;
  } | null>(null);
  const [mode, setMode] = useState<"manual" | "auto">(initialMode);
  const [district, setDistrict] = useState("");
  const [selectedKinds, setKinds] = useState<TermKind[]>(() =>
    termKinds.filter((kind) => kind !== "summer"),
  );
  const calendar = useMemo(() => czechTerms(year, days, district), [year, days, district]);
  const automatic = mode === "auto" && calendar ? selectedTerms(calendar, selectedKinds) : null;
  const preview = automatic ?? daysOffPreview(period, year, days);
  const reasonFor = (date: string) => {
    const kind = automatic?.reasons.get(date);
    return kind ? t(`terms.${kind}`) : reason;
  };
  const values = { mode, period, preset, note, district, selectedKinds };
  const dates = preview?.dates ?? [];
  const valid =
    dates.length > 0 && dates.every((date) => !!reasonFor(date).trim()) && !plan.frozen_at;
  return (
    <CommandForm
      feedback={false}
      presentation="dialog"
      title={t("daysOff.title")}
      values={values}
      errorKey={JSON.stringify(values)}
      disabled={!valid}
      onClose={onClose}
      submitLabel={t("daysOff.submit", { count: dates.length })}
      onSubmit={async () => {
        if (!valid) return;
        let bodies: ReturnType<typeof prepareDaysOff>;
        try {
          bodies = prepareDaysOff(resource, plan, dates, reasonFor);
        } catch {
          throw new Error(t("daysOff.invalidPlan"));
        }
        let saved = 0;
        setProgress({ saved, total: dates.length, failed: false });
        try {
          checkSession();
          await saveDaysOff(resource, bodies, () => {
            saved++;
            checkSession();
            setProgress({ saved, total: dates.length, failed: false });
          });
        } catch (error) {
          setProgress({ saved, total: dates.length, failed: true });
          throw error;
        } finally {
          await refresh();
        }
        checkSession();
      }}
      onSaved={() => {
        toast.success(t("daysOff.saved", { count: dates.length }));
        onSaved(dates[0] ?? period.from);
      }}
    >
      <SupportingText>{t("daysOff.hint")}</SupportingText>
      {calendar ? (
        <ChoiceGroup
          variant="filter"
          label={t("terms.mode")}
          options={[
            { value: "manual", label: t("terms.manual") },
            { value: "auto", label: t("terms.auto") },
          ]}
          value={mode}
          onChange={(value) => {
            setMode(value);
            setProgress(null);
          }}
        />
      ) : (
        <SupportingText>{t("terms.unavailable")}</SupportingText>
      )}
      {automatic && calendar ? (
        <CzechTerms
          calendar={calendar}
          district={district}
          selected={selectedKinds}
          onDistrict={(value) => {
            setDistrict(value);
            setProgress(null);
          }}
          onSelect={(value) => {
            setKinds(value);
            setProgress(null);
          }}
        />
      ) : (
        <>
          <DateRangePicker
            required
            label={t("daysOff.period")}
            value={period}
            initialMonth={month}
            min={String(year.starts_on)}
            max={addDays(String(year.ends_on), -1)}
            onChange={(value) => {
              setPeriod(value);
              setProgress(null);
            }}
            reserveErrors={[t("daysOff.invalid")]}
            error={period.from && period.to && !preview ? t("daysOff.invalid") : undefined}
          />
          <Select label={t("daysOff.preset")} value={preset} onValueChange={setPreset}>
            {choices.map((key) => (
              <option key={key} value={key}>
                {t(`daysOff.${key}`)}
              </option>
            ))}
          </Select>
          {preset === "custom" && (
            <Input
              required
              label={t("copy.reason")}
              value={reason}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
        </>
      )}
      {progress && (
        <p role={progress.failed ? "alert" : "status"}>
          {t(progress.failed ? "daysOff.failed" : "daysOff.progress", {
            count: progress.saved,
            total: progress.total,
          })}
        </p>
      )}
      {preview && (
        <>
          <strong role="status">
            {dates.length ? t("daysOff.count", { count: dates.length }) : t("daysOff.none")}
          </strong>
          {dates.length > 1 && <SupportingText>{t("daysOff.sequential")}</SupportingText>}
          {automatic && dates.length > 0 ? (
            <DetailSection title={t("terms.preview")}>
              <ul className="ui-plain-list">
                {dates.map((date) => (
                  <li key={date}>
                    <DateText value={date} /> {reasonFor(date)}
                  </li>
                ))}
              </ul>
            </DetailSection>
          ) : (
            dates.length > 0 && (
              <p>
                {dates.map((day, index) => (
                  <span key={day}>
                    {index > 0 && ", "}
                    <DateText value={day} />
                  </span>
                ))}
              </p>
            )
          )}
          {preview.weekends > 0 && (
            <SupportingText>{t("daysOff.weekends", { count: preview.weekends })}</SupportingText>
          )}
          {preview.skipped.length > 0 && (
            <>
              <strong>{t("daysOff.preserved")}</strong>
              <ul className="ui-plain-list">
                {preview.skipped.map((day) => (
                  <li key={String(day.calendar_date)}>
                    <DateText value={String(day.calendar_date)} />{" "}
                    {t(day.is_teaching_day ? "copy.teaching2" : "copy.noTeaching")}{" "}
                    {String(day.reason ?? "")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </CommandForm>
  );
}
