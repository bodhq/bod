import { type Row, rowLabel, useTranslation, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { getSuitableRooms } from "../api";
import { type PlanningContext, placementRoomOptions } from "../validation";
import { usePlacementMessages } from "./usePlacementMessages";

export function usePlacementRooms(
  entry: Row,
  entries: Row[],
  assignments: Row[],
  context: PlanningContext,
) {
  const { t, i18n } = useTranslation("timetable");
  const { issueSummary } = usePlacementMessages();
  const assignmentId = String(entry.teaching_assignment_id ?? "");
  const requested = !!context.versionId && !!assignmentId;
  const query = useQuery({
    queryKey: [...workspaceKey, "suitable-placement-rooms", context.versionId, assignmentId],
    queryFn: ({ signal }) => getSuitableRooms(context.versionId ?? "", assignmentId, signal),
    enabled: requested,
    staleTime: 30_000,
    retry: false,
  });
  const selectedId = String(entry.room_id ?? "");
  const eligible = new Set((query.data ?? []).map((room) => room.id));
  const selected = context.rooms.find((room) => room.id === selectedId);
  const excluded = requested && query.isSuccess && !!selectedId && !eligible.has(selectedId);
  const rooms: Row[] = context.versionId ? [...(query.data ?? [])] : context.rooms;
  if (selectedId && !rooms.some((room) => room.id === selectedId))
    rooms.push(selected ?? { id: selectedId, name: t("studio.room") });
  const options = placementRoomOptions(entry, entries, assignments, { ...context, rooms });
  const collator = new Intl.Collator(i18n.resolvedLanguage, { numeric: true });
  const sorted = options
    .map(({ room, issues: localIssues }) => {
      const issues = requested
        ? localIssues.filter((issue) => issue.code === "room_busy")
        : localIssues;
      const label = rowLabel(room);
      const name =
        room.code && String(room.code) !== label
          ? t("placement.roomName", { code: String(room.code), name: label })
          : label;
      return {
        id: String(room.id),
        blocked: issues.length > 0 || (excluded && room.id === selectedId),
        name,
        label:
          excluded && room.id === selectedId
            ? t("placement.currentRoomNotSuitable", { name })
            : issues[0]
              ? t("placement.roomWithIssue", { name, reason: issueSummary(issues[0]) })
              : room.capacity == null
                ? name
                : t("placement.roomCapacity", { name, capacity: String(room.capacity) }),
      };
    })
    .sort((a, b) => Number(a.blocked) - Number(b.blocked) || collator.compare(a.name, b.name));
  return { options: sorted, query, requested };
}
