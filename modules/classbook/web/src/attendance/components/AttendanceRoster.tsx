import type { LessonStudent, MarkAttendance } from "@bod/api-client/types.gen";

import {
  Checkbox,
  ChoiceGroup,
  ContentColumns,
  Input,
  NavigationButton,
  searchText,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { Check, Clock3, LogOut, NotebookPen, X } from "lucide-react";
import { useState } from "react";

const statuses = [
  { id: "present", labelKey: "copy.present", icon: Check, tone: undefined },
  { id: "absent", labelKey: "copy.missing", icon: X, tone: "danger" },
  { id: "late", labelKey: "copy.late", icon: Clock3, tone: "warning" },
  { id: "released_early", labelKey: "copy.earlyDeparture", icon: LogOut, tone: "info" },
] as const;

type RosterProps = {
  participants: LessonStudent[];
  records: MarkAttendance[];
  onChange: (id: string, patch: Partial<MarkAttendance>) => void;
  disabled?: boolean;
  readOnly?: boolean;
  maxMinutes: number;
};

function minuteField(status: MarkAttendance["status"]) {
  if (status === "late") return "late_minutes";
  if (status === "released_early") return "missed_minutes";
  return null;
}

function StudentAttendance({
  person,
  position,
  value,
  expanded,
  onExpand,
  direct,
  onChange,
  readOnly,
  disabled,
  maxMinutes,
}: Omit<RosterProps, "participants" | "records"> & {
  person: LessonStudent;
  position: number;
  value: MarkAttendance;
  expanded: boolean;
  onExpand: () => void;
  direct: boolean;
}) {
  const { t } = useTranslation("classbook");
  const { name, student_id: id, attendance } = person;
  const decided = !!(attendance?.is_excused || attendance?.unexcused_at);
  const minutes = minuteField(value.status);
  const absent = value.status === "absent";
  const missing = readOnly && !attendance;
  const showChoices = !readOnly && !decided && (direct || expanded);
  const hasDetails = !!(value.note || attendance?.excuse_reason);
  const selection = statuses.find((item) => item.id === value.status);
  const changeStatus = (status: MarkAttendance["status"]) =>
    onChange(id, {
      status,
      late_minutes: status === "late" ? Math.min(value.late_minutes ?? 5, maxMinutes) : null,
      missed_minutes:
        status === "released_early" ? Math.min(value.missed_minutes ?? 5, maxMinutes) : null,
    });
  return (
    <li className="attendance-person" value={position}>
      <div className="attendance-person-line">
        <span className="attendance-position" aria-hidden="true">
          {position}
        </span>
        <div className="attendance-identity">
          {readOnly || decided || direct || minutes ? (
            <span className="attendance-name">{name}</span>
          ) : (
            <Checkbox
              label={name}
              aria-label={t("copy.absent2", { value0: name })}
              checked={absent}
              disabled={disabled}
              onChange={(event) => changeStatus(event.target.checked ? "absent" : "present")}
            />
          )}
          {(readOnly || decided || (!showChoices && (absent || minutes))) && (
            <ValueGroup>
              {(!absent || !decided) && (
                <ValueText tone={missing ? "neutral" : selection?.tone}>
                  {t(missing || !selection ? "copy.notRecorded2" : selection.labelKey)}
                  {minutes &&
                    (readOnly || decided || !expanded) &&
                    value[minutes] != null &&
                    ` ${value[minutes]} ${t("copy.min")}`}
                </ValueText>
              )}
              {decided && (
                <ValueText tone={attendance?.is_excused ? "success" : "danger"}>
                  {t(attendance?.is_excused ? "attendance.excused" : "attendance.unexcused")}
                </ValueText>
              )}
            </ValueGroup>
          )}
        </div>
        {(!readOnly || hasDetails) && (
          <NavigationButton
            aria-label={t("copy.details2", { value0: name })}
            title={
              readOnly || direct || decided ? t("copy.attendanceNote") : t("journal.editAttendance")
            }
            aria-expanded={expanded}
            onClick={onExpand}
          >
            {direct || readOnly || decided || hasDetails ? (
              <NotebookPen size={17} aria-hidden="true" />
            ) : (
              <Clock3 size={17} aria-hidden="true" />
            )}
          </NavigationButton>
        )}
      </div>
      {(expanded || showChoices) && (
        <div className="attendance-details">
          {showChoices && (
            <ChoiceGroup
              layout="grid"
              className="attendance-statuses"
              label={t("copy.attendance2", { value0: name })}
              optionContext={name}
              value={value.status}
              disabled={disabled}
              options={statuses.map((status) => ({
                value: status.id,
                label: t(status.labelKey),
                icon: <status.icon size={16} aria-hidden="true" />,
                tone: status.tone,
              }))}
              onChange={changeStatus}
            />
          )}
          {showChoices && minutes && (
            <Input
              type="number"
              label={value.status === "late" ? t("copy.lateMinutes") : t("copy.missedMinutes")}
              aria-label={t("copy.label3", {
                value0: value.status === "late" ? t("copy.late2") : t("copy.missedMinutes"),
                value1: name,
              })}
              min={1}
              max={maxMinutes}
              required
              disabled={disabled}
              value={value[minutes] ?? ""}
              onChange={(event) =>
                onChange(id, {
                  [minutes]: event.target.value === "" ? null : Number(event.target.value),
                })
              }
            />
          )}
          {expanded &&
            (!readOnly ? (
              <Input
                label={t("copy.internalNote", { value0: name })}
                value={value.note ?? ""}
                maxLength={10000}
                disabled={disabled}
                onChange={(event) => onChange(id, { note: event.target.value || null })}
              />
            ) : (
              value.note && <p>{value.note}</p>
            ))}
          {expanded && attendance?.excuse_reason && (
            <p>
              {t("copy.reasonForExcuse")}
              {attendance.excuse_reason}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

export function AttendanceRoster({ participants, records, ...props }: RosterProps) {
  const { t } = useTranslation("classbook");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const byId = new Map(records.map((record) => [record.student_id, record]));
  const count = { present: 0, absent: 0, late: 0, released_early: 0, unrecorded: 0 };
  const direct = participants.length <= 4;
  const filter = searchText(query);
  const rows = participants
    .map((person, index) => {
      const id = person.student_id;
      const value = byId.get(id);
      if (!value) return null;
      count[props.readOnly && !person.attendance ? "unrecorded" : value.status]++;
      // neplatne minuty musi zustat dostupne i pri hledani nebo sbaleni
      const field = minuteField(value.status);
      const minutes = field && value[field];
      const invalid =
        !!field &&
        !props.readOnly &&
        !person.attendance?.is_excused &&
        !person.attendance?.unexcused_at &&
        (!minutes || !Number.isInteger(minutes) || minutes < 1 || minutes > props.maxMinutes);
      if (filter && !invalid && !searchText(person.name).includes(filter)) return null;
      return (
        <StudentAttendance
          key={id}
          person={person}
          value={value}
          position={index + 1}
          direct={direct}
          expanded={invalid || expanded.has(id)}
          onExpand={() =>
            setExpanded((previous) => {
              const next = new Set(previous);
              if (!invalid && next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          {...props}
        />
      );
    })
    .filter(Boolean);
  const split = Math.ceil(rows.length / 2);
  return (
    <section className="attendance-roster" aria-label={t("copy.lessonAttendance")}>
      <div className="attendance-heading">
        <div>
          <h3 className="font-semibold">{t("journal.roster")}</h3>
          <ValueGroup role="status" className="attendance-summary">
            <ValueText>
              {t("journal.present", { count: count.present, total: participants.length })}
            </ValueText>
            {count.absent > 0 && (
              <ValueText tone="danger">{t("journal.absent", { count: count.absent })}</ValueText>
            )}
            {count.late > 0 && <ValueText>{t("journal.late", { count: count.late })}</ValueText>}
            {count.released_early > 0 && (
              <ValueText>{t("journal.early", { count: count.released_early })}</ValueText>
            )}
            {count.unrecorded > 0 && (
              <ValueText>{t("journal.unrecorded", { count: count.unrecorded })}</ValueText>
            )}
          </ValueGroup>
        </div>
        {(participants.length > 8 || query) && (
          <Input
            type="search"
            className="attendance-search"
            aria-label={t("journal.findStudent")}
            placeholder={t("journal.findStudent")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
        )}
      </div>
      {!props.readOnly && !direct && <p className="attendance-hint">{t("journal.markHint")}</p>}
      {!rows.length ? (
        <p role="status">{t("journal.noMatch")}</p>
      ) : direct || rows.length === 1 ? (
        <ol>{rows}</ol>
      ) : (
        <ContentColumns layout="paired" className="attendance-lists">
          <ol>{rows.slice(0, split)}</ol>
          <ol>{rows.slice(split)}</ol>
        </ContentColumns>
      )}
    </section>
  );
}
