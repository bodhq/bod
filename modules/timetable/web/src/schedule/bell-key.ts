import { addDays, workspaceKey } from "@bod/core";

export const bellKey = (start: string, end = addDays(start, 7)) =>
  [...workspaceKey, "schedule-bell-schedule", start, end] as const;
