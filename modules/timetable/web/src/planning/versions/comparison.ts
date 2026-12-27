import type { EntryOverview, VersionOverview } from "@bod/api-client/types.gen";

export type ComparisonEntry = {
  entry: EntryOverview;
  subject: string;
  group: string;
  teacher: string;
  week: string;
  start: string;
  end: string;
  position: number;
  room: string;
  identity: string;
  slot: string;
  signature: string;
};

export type VersionDifference = {
  id: string;
  kind: "added" | "removed" | "changed";
  before?: ComparisonEntry;
  after?: ComparisonEntry;
  approximate: boolean;
};

function entries(overview: VersionOverview): ComparisonEntry[] {
  return overview.entries
    .map((entry) => {
      const assignment = overview.assignments.find(
        (row) => row.teaching_assignment_id === entry.teaching_assignment_id,
      );
      const time = overview.time_slots.find((row) => row.id === entry.time_slot_id);
      const identity = `${entry.teaching_assignment_id}:${entry.cycle_week_id}`;
      const slot = `${entry.day_of_week}:${time?.start_time ?? entry.time_slot_id}:${time?.end_time ?? ""}`;
      return {
        entry,
        subject: assignment?.subject_name ?? "",
        group: assignment?.group_name ?? "",
        teacher: assignment?.teacher_name ?? "",
        week: overview.cycle_weeks.find((week) => week.id === entry.cycle_week_id)?.code ?? "",
        start: time?.start_time.slice(0, 5) ?? "",
        end: time?.end_time.slice(0, 5) ?? "",
        position: time?.position ?? 0,
        room: entry.room_code ?? entry.room_name ?? "",
        identity,
        slot,
        signature: `${slot}:${entry.room_id ?? ""}:${entry.is_locked}`,
      };
    })
    .sort(
      (a, b) =>
        a.entry.day_of_week - b.entry.day_of_week ||
        a.start.localeCompare(b.start) ||
        a.entry.id.localeCompare(b.entry.id),
    );
}

export function compareVersions(
  before: VersionOverview,
  after: VersionOverview,
): VersionDifference[] {
  if (before.plan.id !== after.plan.id) throw new Error("comparison-plan-mismatch");
  const left = entries(before),
    right = entries(after),
    changes: VersionDifference[] = [];
  for (const identity of new Set([...left, ...right].map((row) => row.identity))) {
    const a = left.filter((row) => row.identity === identity),
      b = right.filter((row) => row.identity === identity);
    for (let i = a.length - 1; i >= 0; i--) {
      const match = b.findIndex((row) => row.signature === a[i]?.signature);
      if (match >= 0) {
        a.splice(i, 1);
        b.splice(match, 1);
      }
    }
    for (let i = a.length - 1; i >= 0; i--) {
      const match = b.findIndex((row) => row.slot === a[i]?.slot);
      if (match >= 0) {
        const old = a.splice(i, 1)[0],
          next = b.splice(match, 1)[0];
        if (old && next)
          changes.push({
            id: `${old.entry.id}:${next.entry.id}`,
            kind: "changed",
            before: old,
            after: next,
            approximate: false,
          });
      }
    }
    const approximate = a.length > 1 || b.length > 1;
    while (a.length || b.length) {
      const old = a.shift(),
        next = b.shift();
      changes.push({
        id: `${old?.entry.id ?? ""}:${next?.entry.id ?? ""}`,
        kind: old && next ? "changed" : old ? "removed" : "added",
        before: old,
        after: next,
        approximate: !!old && !!next && approximate,
      });
    }
  }
  return changes;
}
