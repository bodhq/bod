import type { LessonStudent, MarkAttendance } from "@bod/api-client/types.gen";

import { zMarkAttendance } from "@bod/api-client/zod.gen";
import {
  ActionDropdown,
  Checkbox,
  ChoiceGroup,
  ContentColumns,
  EmptyState,
  FormGrid,
  Input,
  ItemTitle,
  MenuAction,
  NavigationButton,
  searchText,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { Clock3, LogOut, NotebookPen, Undo2 } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

const statuses = [
  { id: "present", labelKey: "copy.present", tone: undefined },
  { id: "absent", labelKey: "copy.missing", tone: "danger" },
  { id: "late", labelKey: "copy.late", tone: "warning" },
  { id: "released_early", labelKey: "copy.earlyDeparture", tone: "info" },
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
  invalid,
  onChange,
  readOnly,
  disabled,
  maxMinutes,
}: Omit<RosterProps, "participants" | "records"> & {
  person: LessonStudent;
  position: number;
  value: MarkAttendance;
  invalid: boolean;
}) {
  const { t } = useTranslation("classbook");
  const { name, student_id: id, attendance } = person;
  const decided = !!(attendance?.is_excused || attendance?.unexcused_at);
  const minutes = minuteField(value.status);
  const absent = value.status === "absent";
  const missing = readOnly && !attendance;
  const editable = !readOnly && !decided;
  const [editor, setEditor] = useState<"minutes" | "note" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const showMinutes = editable && minutes && (editor === "minutes" || invalid);
  const showNote = editor === "note";
  useLayoutEffect(() => {
    if (editor === "note" || (editor === "minutes" && minutes)) input.current?.select();
  }, [editor, minutes]);
  const hasDetails = !!(value.note || attendance?.excuse_reason);
  const selection = statuses.find((item) => item.id === value.status);
  const changeStatus = (status: MarkAttendance["status"]) => {
    if (status === value.status) return;
    onChange(id, {
      status,
      late_minutes: status === "late" ? Math.min(value.late_minutes ?? 5, maxMinutes) : null,
      missed_minutes:
        status === "released_early" ? Math.min(value.missed_minutes ?? 5, maxMinutes) : null,
    });
  };
  return (
    <li className="attendance-person" value={position}>
      <div className="attendance-person-line">
        <span className="attendance-position" aria-hidden="true">
          {position}
        </span>
        <div className="attendance-identity">
          {!editable ? (
            <span className="attendance-name">{name}</span>
          ) : (
            <Checkbox
              variant="exclude"
              label={name}
              aria-label={t("copy.absent2", { value0: name })}
              checked={absent}
              disabled={disabled}
              onChange={(event) => {
                if (editor === "minutes") setEditor(null);
                changeStatus(event.target.checked ? "absent" : "present");
              }}
            />
          )}
          {(readOnly || decided || absent || minutes) && (
            <ValueGroup>
              {(!absent || !decided) && (
                <ValueText tone={missing ? "neutral" : selection?.tone}>
                  {t(missing || !selection ? "copy.notRecorded2" : selection.labelKey)}
                  {minutes && value[minutes] != null && ` ${value[minutes]} ${t("copy.min")}`}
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
        {editable ? (
          <ActionDropdown
            lazy
            align="end"
            triggerRef={trigger}
            label={t("copy.attendance2", { value0: name })}
            trigger={(props) => (
              <NavigationButton
                {...props}
                aria-label={t("copy.details2", { value0: name })}
                title={t("journal.editAttendance")}
                disabled={disabled}
              >
                {hasDetails ? (
                  <NotebookPen size={17} aria-hidden="true" />
                ) : (
                  <Clock3 size={17} aria-hidden="true" />
                )}
              </NavigationButton>
            )}
          >
            {(close) => (
              <>
                <MenuAction
                  size="default"
                  onClick={() => {
                    close();
                    changeStatus("late");
                    setEditor("minutes");
                  }}
                >
                  <Clock3 size={17} aria-hidden="true" />
                  {t("journal.lateArrival")}
                </MenuAction>
                <MenuAction
                  size="default"
                  onClick={() => {
                    close();
                    changeStatus("released_early");
                    setEditor("minutes");
                  }}
                >
                  <LogOut size={17} aria-hidden="true" />
                  {t("attendance.early")}
                </MenuAction>
                <MenuAction
                  size="default"
                  disabled={invalid}
                  onClick={() => {
                    close();
                    setEditor("note");
                  }}
                >
                  <NotebookPen size={17} aria-hidden="true" />
                  {t("copy.note")}
                </MenuAction>
                {minutes && (
                  <MenuAction
                    size="default"
                    onClick={() => {
                      close();
                      changeStatus("present");
                      setEditor(null);
                    }}
                  >
                    <Undo2 size={17} aria-hidden="true" />
                    {t("journal.fullLesson")}
                  </MenuAction>
                )}
              </>
            )}
          </ActionDropdown>
        ) : (
          (!readOnly || hasDetails) && (
            <NavigationButton
              ref={trigger}
              aria-label={t("copy.details2", { value0: name })}
              title={t("copy.attendanceNote")}
              aria-expanded={showNote}
              onClick={() => setEditor(showNote ? null : "note")}
            >
              <NotebookPen size={17} aria-hidden="true" />
            </NavigationButton>
          )
        )}
      </div>
      {(showMinutes || showNote) && (
        <div className="attendance-details">
          {showMinutes && minutes && (
            <Input
              ref={input}
              fieldWidth="short"
              onFocus={() => setEditor("minutes")}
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
          {showNote &&
            (!readOnly ? (
              <Input
                ref={input}
                label={t("copy.internalNote", { value0: name })}
                value={value.note ?? ""}
                maxLength={zMarkAttendance.shape.note.unwrap().unwrap().maxLength ?? undefined}
                disabled={disabled}
                onChange={(event) => onChange(id, { note: event.target.value || null })}
              />
            ) : (
              value.note && <p>{value.note}</p>
            ))}
          {showNote && attendance?.excuse_reason && (
            <p>
              {t("copy.reasonForExcuse")}
              {attendance.excuse_reason}
            </p>
          )}
          <NavigationButton
            size="default"
            disabled={invalid}
            onClick={() => {
              setEditor(null);
              trigger.current?.focus();
            }}
          >
            {t("journal.closeDetails")}
          </NavigationButton>
        </div>
      )}
    </li>
  );
}

export function AttendanceRoster({ participants, records, ...props }: RosterProps) {
  const { t } = useTranslation("classbook");
  const [query, setQuery] = useState("");
  const [exceptionsOnly, setExceptionsOnly] = useState(false);
  const byId = new Map(records.map((record) => [record.student_id, record]));
  const count = { present: 0, absent: 0, late: 0, released_early: 0, unrecorded: 0 };
  const prefilled =
    !props.readOnly &&
    participants.some(
      (person) => !person.attendance && byId.get(person.student_id)?.status === "present",
    );
  const singleColumn = participants.length <= 4;
  const filter = searchText(query);
  const rows = participants
    .map((person, index) => {
      const id = person.student_id;
      const value = byId.get(id);
      if (!value) return null;
      const status = props.readOnly && !person.attendance ? "unrecorded" : value.status;
      count[status]++;
      // neplatne minuty musi zustat dostupne i pri hledani nebo sbaleni
      const field = minuteField(value.status);
      const minutes = field && value[field];
      const invalid =
        !!field &&
        !props.readOnly &&
        !person.attendance?.is_excused &&
        !person.attendance?.unexcused_at &&
        (!minutes || !Number.isInteger(minutes) || minutes < 1 || minutes > props.maxMinutes);
      if (
        !invalid &&
        ((filter && !searchText(person.name).includes(filter)) ||
          (exceptionsOnly && status === "present"))
      )
        return null;
      return (
        <StudentAttendance
          key={id}
          person={person}
          value={value}
          position={index + 1}
          invalid={invalid}
          {...props}
        />
      );
    })
    .filter(Boolean);
  const split = Math.ceil(rows.length / 2);
  return (
    <section className="attendance-roster" aria-label={t("copy.lessonAttendance")}>
      <div>
        <ItemTitle>{t("journal.roster")}</ItemTitle>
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
      {(participants.length > 8 || query || exceptionsOnly) && (
        <FormGrid layout="filters">
          <Input
            type="search"
            aria-label={t("journal.findStudent")}
            placeholder={t("journal.findStudent")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
          <ChoiceGroup
            variant="filter"
            layout="grid"
            label={t("copy.lessonAttendance")}
            value={exceptionsOnly ? "exceptions" : "all"}
            onChange={(value) => setExceptionsOnly(value === "exceptions")}
            options={[
              { value: "all", label: t("desk.all") },
              { value: "exceptions", label: t("desk.exceptions") },
            ]}
          />
        </FormGrid>
      )}

      {prefilled && <p className="attendance-hint">{t("journal.prefilledAttendance")}</p>}
      {!props.readOnly && <p className="attendance-hint">{t("journal.markHint")}</p>}
      {!rows.length ? (
        <EmptyState
          title={t(filter ? "journal.noMatch" : "desk.allPresent")}
          action={
            <NavigationButton
              size="default"
              onClick={() => {
                setQuery("");
                setExceptionsOnly(false);
              }}
            >
              {t("desk.students")}
            </NavigationButton>
          }
        />
      ) : singleColumn || rows.length === 1 ? (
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
