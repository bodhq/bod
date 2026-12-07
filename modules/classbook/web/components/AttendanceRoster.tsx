import type { LessonStudent, MarkAttendance } from "@bod/api-client/types.gen";

import {
  Badge,
  BadgeGroup,
  Button,
  Checkbox,
  ChoiceGroup,
  Input,
  useTranslation,
  valueLabels,
} from "@bod/core";
import { Check, Clock3, Ellipsis, LogOut, X } from "lucide-react";
import { Fragment, useState } from "react";

const statuses = [
  { id: "present", title: "Přítomen", icon: Check },
  { id: "absent", title: "Chybí", icon: X },
  { id: "late", title: "Pozdě", icon: Clock3 },
  { id: "released_early", title: "Odchod", icon: LogOut },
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
    <section className="attendance-roster" aria-label="Docházka hodiny">
      <div className="attendance-heading">
        <h4 className="font-semibold">Žáci a docházka</h4>
        <BadgeGroup role="status">
          <Badge>{participants.length} žáků</Badge>
          <Badge>{counted.filter((record) => record.status === "present").length} přítomno</Badge>
          {absent > 0 && <Badge tone="warning">{absent} chybí</Badge>}
          {late > 0 && <Badge>Pozdní příchod {late}</Badge>}
          {early > 0 && <Badge>Dřívější odchod {early}</Badge>}
          {readOnly && counted.length < participants.length && (
            <Badge>Nezapsáno {participants.length - counted.length}</Badge>
          )}
        </BadgeGroup>
      </div>
      <table className="attendance-table">
        <thead>
          <tr>
            <th scope="col" className="attendance-number">
              #
            </th>
            <th scope="col">Jméno žáka</th>
            <th scope="col">Účast</th>
            <th scope="col" className="attendance-minutes" hidden={readOnly}>
              Min.
            </th>
            <th scope="col">
              <span className="sr-only">Podrobnosti</span>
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
                aria-label={`${value.status === "late" ? "Zpoždění" : "Zameškané minuty"}: ${person.name}`}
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
                            {value.status === "late" ? "Pozdě" : "Odchod"}, {value[minutes] ?? "?"}{" "}
                            min
                          </span>
                        )
                      ))}
                  </th>
                  <td className="attendance-choices">
                    {readOnly ? (
                      <BadgeGroup>
                        <Badge
                          tone={
                            !person.attendance
                              ? "neutral"
                              : value.status === "present"
                                ? "success"
                                : "warning"
                          }
                        >
                          {person.attendance ? valueLabels[value.status] : "Nezapsáno"}
                        </Badge>
                        {person.attendance?.is_excused && (
                          <Badge tone="success">{t("attendance.excused")}</Badge>
                        )}
                        {person.attendance?.unexcused_at && (
                          <Badge tone="danger">{t("attendance.unexcused")}</Badge>
                        )}
                        {person.attendance && value.status !== "present" && (
                          <Badge kind="time">
                            {(value.status === "late"
                              ? value.late_minutes
                              : value.missed_minutes) ?? "?"}{" "}
                            min
                          </Badge>
                        )}
                      </BadgeGroup>
                    ) : (
                      <>
                        <div className="attendance-desktop-choices">
                          <ChoiceGroup
                            label={`Účast: ${person.name}`}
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
                            label="Chybí"
                            aria-label={`Chybí: ${person.name}`}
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
                        {value.status === "late" ? "Zpoždění (min)" : "Zameškané minuty"}
                      </span>
                    )}
                    {minuteInput}
                  </td>
                  <td className="attendance-note-toggle">
                    <Button
                      variant="secondary"
                      size="icon"
                      aria-label={`Podrobnosti: ${person.name}`}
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
                          <p>{value.note || "K docházce není připojená poznámka."}</p>
                          {person.attendance?.excuse_reason && (
                            <p>Důvod omluvení: {person.attendance.excuse_reason}</p>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="attendance-mobile-details">
                            <ChoiceGroup
                              label={`Stav docházky: ${person.name}`}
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
                            label={`Interní poznámka: ${person.name}`}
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
          Přítomnost je předvyplněná. U nepřítomných označte Chybí. Zpoždění, odchod a poznámku
          najdete v podrobnostech žáka.
        </p>
      )}
    </section>
  );
}
