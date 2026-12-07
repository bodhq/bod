import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { Badge, BadgeGroup, Checkbox, ChoiceGroup, Input, Panel, PanelHeader } from "@bod/core";

import { assignmentProgress } from "../editor";
import { teacherSurname } from "../names";

type Model = Pick<
  ReturnType<typeof useTimetableStudio>,
  | "search"
  | "setSearch"
  | "remainingOnly"
  | "setRemainingOnly"
  | "backlog"
  | "priorities"
  | "week"
  | "data"
  | "selected"
  | "setAssignmentId"
  | "setMoving"
  | "setInspectedId"
  | "setRoomId"
  | "setPreferredTime"
  | "subject"
  | "group"
  | "name"
>;
export function TeachingBacklog({ model }: { model: Model }) {
  const {
    search,
    setSearch,
    remainingOnly,
    setRemainingOnly,
    backlog,
    priorities,
    week,
    data,
    selected,
    setAssignmentId,
    setMoving,
    setInspectedId,
    setRoomId,
    setPreferredTime,
    subject,
    group,
    name,
  } = model;
  if (!week) return null;
  return (
    <Panel
      as="aside"
      className="planner-backlog-panel min-w-0 space-y-4"
      aria-label="Výuka k rozmístění"
    >
      <PanelHeader level="h3" title="Výuka k umístění" />
      <Input
        label="Hledat výuku"
        placeholder="Předmět nebo skupina…"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <label className="flex items-center gap-2 text-xs">
        <Checkbox
          checked={remainingOnly}
          onChange={(event) => setRemainingOnly(event.target.checked)}
        />
        Jen neumístěné
      </label>
      <ChoiceGroup
        label="Výuka k rozmístění"
        layout="list"
        className="planner-backlog"
        value={String(selected?.id ?? "")}
        onChange={(id) => {
          setAssignmentId(id);
          setMoving(null);
          setInspectedId("");
          setRoomId("");
          setPreferredTime("");
        }}
        options={backlog.map((assignment) => {
          const item = assignmentProgress(assignment.id, week.id, data.workloads);
          const priority = priorities.data?.find(
            (entry) => entry.teaching_assignment_id === String(assignment.id),
          );
          return {
            value: String(assignment.id),
            label: `${subject(assignment)}, ${group(assignment)}, ${name(assignment.teacher_id, "users", "Vyučující")}`,
            content: (
              <span
                className="flex w-full flex-col items-start gap-1"
                title={
                  priority
                    ? `Pořadí návrhu ${priority.rank}. ${priority.reasons.join(" ")}`
                    : undefined
                }
              >
                <span className="block w-full text-sm font-semibold">{subject(assignment)}</span>
                <span className="flex w-full flex-wrap justify-between gap-2 text-xs">
                  <span>Umístěno</span>
                  <span className="tabular-nums">
                    {item.placed} / {item.required ?? "?"}
                  </span>
                </span>
                <BadgeGroup>
                  <Badge variant="plain" kind="group">
                    {group(assignment)}
                  </Badge>
                  <Badge
                    variant="plain"
                    kind="person"
                    title={name(assignment.teacher_id, "users", "Vyučující")}
                  >
                    {teacherSurname(name(assignment.teacher_id, "users", "Vyučující"))}
                  </Badge>
                  {!!assignment.required_room_type_code && (
                    <Badge variant="plain">
                      {name(assignment.required_room_type_code, "room_types", "Typ")}
                    </Badge>
                  )}
                </BadgeGroup>
              </span>
            ),
          };
        })}
      />
      {!backlog.length && (
        <p className="text-sm text-(--color-muted-foreground)">
          Výběru neodpovídá žádná výuka. Úvazky nastavíte v přípravě.
        </p>
      )}
    </Panel>
  );
}
