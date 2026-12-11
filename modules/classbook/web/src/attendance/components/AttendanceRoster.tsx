import type { LessonStudent, MarkAttendance } from "@bod/api-client/types.gen";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  Input,
  i18n as moduleI18n,
  useTranslation,
  ValueGroup,
  ValueText,
  valueLabels,
} from "@bod/core";
import { Check, Clock3, Ellipsis, LogOut, X } from "lucide-react";
import { Fragment, useState } from "react";

const statuses = [
  {
    id: "present",
    get title() {
      return moduleI18n.t("classbook:copy.present");
    },
    icon: Check,
  },
  {
    id: "absent",
    get title() {
      return moduleI18n.t("classbook:copy.missing");
    },
    icon: X,
  },
  {
    id: "late",
    get title() {
      return moduleI18n.t("classbook:copy.late");
    },
    icon: Clock3,
  },
  {
    id: "released_early",
    get title() {
      return moduleI18n.t("classbook:copy.earlyDeparture");
    },
    icon: LogOut,
  },
] as const;

export function AttendanceRoster({
  participants,
  records,
  onChange,
  disabled = false,
  readOnly = false,
  maxMinutes,
}: {
  participants: LessonStudent[];
  records: MarkAttendance[];
  onChange: (id: string, patch: Partial<MarkAttendance>) => void;
  disabled?: boolean;
  readOnly?: boolean;
  maxMinutes: number;
}) {
  const { t } = useTranslation("classbook");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const byId = new Map(records.map((record) => [record.student_id, record]));
  const recordedIds = new Set(
    participants.filter((person) => person.attendance).map((person) => person.student_id),
  );
  const counted = readOnly
    ? records.filter((record) => recordedIds.has(record.student_id))
    : records;
  const absent = counted.filter((record) => record.status === "absent").length;
  const late = counted.filter((record) => record.status === "late").length;
  const early = counted.filter((record) => record.status === "released_early").length;
  return (
    <section
      className="attendance-roster"
      aria-label={moduleI18n.t("classbook:copy.lessonAttendance")}
    >
      <div className="attendance-heading">
        <h4 className="font-semibold">{moduleI18n.t("classbook:copy.studentsAndAttendance")}</h4>
        <ValueGroup role="status">
          <ValueText>
            {participants.length} {moduleI18n.t("classbook:copy.students")}
          </ValueText>
          <ValueText>
            {counted.filter((record) => record.status === "present").length}{" "}
            {moduleI18n.t("classbook:copy.present2")}
          </ValueText>
          {absent > 0 && (
            <ValueText tone="warning">
              {absent} {moduleI18n.t("classbook:copy.absent")}
            </ValueText>
          )}
          {late > 0 && (
            <ValueText>
              {moduleI18n.t("classbook:copy.lateArrival")}
              {late}
            </ValueText>
          )}
          {early > 0 && (
            <ValueText>
              {moduleI18n.t("classbook:copy.leftEarly")}
              {early}
            </ValueText>
          )}
          {readOnly && counted.length < participants.length && (
            <ValueText>
              {moduleI18n.t("classbook:copy.notRecorded")}
              {participants.length - counted.length}
            </ValueText>
          )}
        </ValueGroup>
      </div>
      <table className="attendance-table">
        <thead>
          <tr>
            <th scope="col" className="attendance-number">
              {"#"}
            </th>
            <th scope="col">{moduleI18n.t("classbook:copy.studentFirstName")}</th>
            <th scope="col">{moduleI18n.t("classbook:copy.attendance")}</th>
            <th scope="col" className="attendance-minutes" hidden={readOnly}>
              {moduleI18n.t("classbook:copy.minutes")}
            </th>
            <th scope="col">
              <span className="sr-only">{moduleI18n.t("classbook:copy.details")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {participants.map((person, index) => {
            const value = byId.get(person.student_id);
            if (!value) return null;
            const locked =
              disabled ||
              readOnly ||
              !!person.attendance?.is_excused ||
              !!person.attendance?.unexcused_at;
            const showDetails = expanded[person.student_id] ?? false;
            const minutes =
              value.status === "late"
                ? "late_minutes"
                : value.status === "released_early"
                  ? "missed_minutes"
                  : null;
            const changeStatus = (status: MarkAttendance["status"]) =>
              onChange(person.student_id, {
                status,
                late_minutes:
                  status === "late" ? Math.min(value.late_minutes ?? 5, maxMinutes) : null,
                missed_minutes:
                  status === "released_early"
                    ? Math.min(value.missed_minutes ?? 5, maxMinutes)
                    : null,
              });
            const minuteInput = minutes && !readOnly && (
              <Input
                className="attendance-minute-input"
                type="number"
                aria-label={moduleI18n.t("classbook:copy.label3", {
                  value0:
                    value.status === "late"
                      ? moduleI18n.t("classbook:copy.late2")
                      : moduleI18n.t("classbook:copy.missedMinutes"),
                  value1: person.name,
                })}
                min={1}
                max={maxMinutes}
                required
                disabled={locked}
                value={value[minutes] ?? ""}
                onChange={(event) =>
                  onChange(person.student_id, {
                    [minutes]: event.target.value === "" ? null : Number(event.target.value),
                  })
                }
              />
            );
            return (
              <Fragment key={person.student_id}>
                <tr
                  data-status={readOnly && !person.attendance ? "missing" : value.status}
                  data-readonly={readOnly || undefined}
                >
                  <td className="attendance-number">{index + 1}</td>
                  <th scope="row" className="attendance-name">
                    {person.name}
                    {!readOnly &&
                      (person.attendance?.is_excused || person.attendance?.unexcused_at ? (
                        <span className="attendance-excused">
                          {t(
                            person.attendance.is_excused
                              ? "attendance.excused"
                              : "attendance.unexcused",
                          )}
                        </span>
                      ) : (
                        minutes && (
                          <span className="attendance-mobile-status">
                            {value.status === "late"
                              ? moduleI18n.t("classbook:copy.late")
                              : moduleI18n.t("classbook:copy.earlyDeparture")}
                            {","}
                            {value[minutes] ?? "?"} {moduleI18n.t("classbook:copy.min")}
                          </span>
                        )
                      ))}
                  </th>
                  <td className="attendance-choices">
                    {readOnly ? (
                      <ValueGroup>
                        <ValueText
                          tone={
                            !person.attendance
                              ? "neutral"
                              : value.status === "present"
                                ? "success"
                                : "warning"
                          }
                        >
                          {person.attendance
                            ? valueLabels[value.status]
                            : moduleI18n.t("classbook:copy.notRecorded2")}
                        </ValueText>
                        {person.attendance?.is_excused && (
                          <ValueText tone="success">{t("attendance.excused")}</ValueText>
                        )}
                        {person.attendance?.unexcused_at && (
                          <ValueText tone="danger">{t("attendance.unexcused")}</ValueText>
                        )}
                        {person.attendance && value.status !== "present" && (
                          <ValueText>
                            {(value.status === "late"
                              ? value.late_minutes
                              : value.missed_minutes) ?? "?"}{" "}
                            {moduleI18n.t("classbook:copy.min")}
                          </ValueText>
                        )}
                      </ValueGroup>
                    ) : (
                      <>
                        <div className="attendance-desktop-choices">
                          <ChoiceGroup
                            label={moduleI18n.t("classbook:copy.attendance2", {
                              value0: person.name,
                            })}
                            optionContext={person.name}
                            value={value.status}
                            disabled={locked}
                            options={statuses.map((status) => ({
                              value: status.id,
                              label: status.title,
                              icon: <status.icon size={16} aria-hidden="true" />,
                              tone:
                                status.id === "absent"
                                  ? "danger"
                                  : status.id === "late"
                                    ? "warning"
                                    : status.id === "released_early"
                                      ? "info"
                                      : undefined,
                            }))}
                            onChange={changeStatus}
                          />
                        </div>
                        <div className="attendance-mobile-choice">
                          <Checkbox
                            label={moduleI18n.t("classbook:copy.missing")}
                            aria-label={moduleI18n.t("classbook:copy.absent2", {
                              value0: person.name,
                            })}
                            checked={value.status === "absent"}
                            disabled={locked}
                            onChange={(event) =>
                              changeStatus(event.target.checked ? "absent" : "present")
                            }
                          />
                        </div>
                      </>
                    )}
                  </td>
                  <td className="attendance-minutes" hidden={readOnly}>
                    {minutes && (
                      <span className="attendance-mobile-minutes-label">
                        {value.status === "late"
                          ? moduleI18n.t("classbook:copy.lateMinutes")
                          : moduleI18n.t("classbook:copy.missedMinutes")}
                      </span>
                    )}
                    {minuteInput}
                  </td>
                  <td className="attendance-note-toggle">
                    <Button
                      variant="secondary"
                      size="icon"
                      aria-label={moduleI18n.t("classbook:copy.details2", { value0: person.name })}
                      aria-expanded={showDetails}
                      onClick={() =>
                        setExpanded((current) => ({
                          ...current,
                          [person.student_id]: !showDetails,
                        }))
                      }
                    >
                      <Ellipsis size={18} aria-hidden="true" />
                      {value.note && <span className="attendance-note-dot" />}
                    </Button>
                  </td>
                </tr>
                {showDetails && (
                  <tr className="attendance-note-row">
                    <td colSpan={readOnly ? 4 : 5}>
                      {readOnly ? (
                        <div className="ui-stack">
                          <p>
                            {value.note ||
                              moduleI18n.t("classbook:copy.noNoteIsAttachedToThisAttendance")}
                          </p>
                          {person.attendance?.excuse_reason && (
                            <p>
                              {moduleI18n.t("classbook:copy.reasonForExcuse")}
                              {person.attendance.excuse_reason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="attendance-mobile-details">
                            <ChoiceGroup
                              label={moduleI18n.t("classbook:copy.attendanceStatus", {
                                value0: person.name,
                              })}
                              value={value.status}
                              disabled={locked}
                              onChange={changeStatus}
                              options={statuses.map((status) => ({
                                value: status.id,
                                label: status.title,
                              }))}
                            />
                          </div>
                          <Input
                            label={moduleI18n.t("classbook:copy.internalNote", {
                              value0: person.name,
                            })}
                            value={value.note ?? ""}
                            maxLength={10000}
                            disabled={disabled}
                            onChange={(event) =>
                              onChange(person.student_id, { note: event.target.value || null })
                            }
                          />
                        </>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {!readOnly && (
        <p className="attendance-hint">
          {moduleI18n.t("classbook:copy.attendanceIsPrefilledAsPresentMarkAbsent")}
        </p>
      )}
    </section>
  );
}
