import { type Row, rowLabel, useTranslation } from "@bod/core";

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
  const options = placementRoomOptions(entry, entries, assignments, context);
  const collator = new Intl.Collator(i18n.resolvedLanguage, { numeric: true });
  return options
    .map(({ room, issues }) => {
      const label = rowLabel(room);
      const name =
        room.code && String(room.code) !== label
          ? t("placement.roomName", { code: String(room.code), name: label })
          : label;
      return {
        id: String(room.id),
        blocked: issues.length > 0,
        name,
        label: issues[0]
          ? t("placement.roomWithIssue", { name, reason: issueSummary(issues[0]) })
          : t("placement.roomCapacity", { name, capacity: String(room.capacity) }),
      };
    })
    .sort((a, b) => Number(a.blocked) - Number(b.blocked) || collator.compare(a.name, b.name));
}
