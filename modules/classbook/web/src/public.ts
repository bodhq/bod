import type { ComponentType } from "react";

declare module "@bod/core" {
  interface ModuleExtensions {
    "classbook.excuse-placeholder": ComponentType<{ reasonAsTitle?: boolean }>;
  }
}

export { getAttendanceView } from "./attendance/attendance-api";
export { ExcuseRequestLoading, ExcuseRequestRow } from "./excuses/components/ExcuseRequestRow";
export { getMyLessons } from "./journal/api";
export { buildJournalDay, journalHref } from "./journal/journal";
export { excuseScopeQuery } from "./workspace/hooks/useExcuseScope";
export { withClassbookScope } from "./workspace/navigation";
export { classbookQueries } from "./workspace/queries";
