import type { useTimetableStudio } from "../hooks/useTimetableStudio";
import type { PlacementChange } from "../placements";

import { Badge, DetailHeader, DetailList, Stack, useTranslation, ValueText } from "@bod/core";

import { PlacementTerms } from "./PlacementTerms";

// Jeden souhrn pro každou dotčenou hodinu, včetně výměn a propojené výuky.
export function PlacementSummary({
  change,
  model,
}: {
  change: PlacementChange;
  model: ReturnType<typeof useTimetableStudio>;
}) {
  const { t } = useTranslation("timetable");
  const row = change.after ?? change.before;
  if (!row) return null;
  const assignment = model.assignments.find((item) => item.id === row.teaching_assignment_id);
  const week = model.weeks.find((item) => item.id === row.cycle_week_id);
  return (
    <li>
      <Stack spacing="related">
        <DetailHeader
          title={assignment ? model.label(assignment) : t("commands.assignment")}
          status={
            change.kind === "removed" ? (
              <Badge kind="status" tone="warning">
                {t("review.change.removed")}
              </Badge>
            ) : undefined
          }
          metadata={
            <>
              {assignment && (
                <ValueText kind="person">
                  {model.name(assignment.teacher_id, "users", t("studio.teacher"))}
                </ValueText>
              )}
              {model.weeks.length > 1 && (
                <ValueText kind="week">
                  {t("loads.week", { code: String(week?.code ?? "?") })}
                </ValueText>
              )}
            </>
          }
        />
        <DetailList
          layout="pairs"
          items={
            change.before && change.after
              ? [
                  {
                    key: "before",
                    label: t("commands.before"),
                    value: <PlacementTerms model={model} rows={[change.before]} />,
                  },
                  {
                    key: "after",
                    label: t("commands.after"),
                    value: <PlacementTerms model={model} rows={[change.after]} />,
                  },
                ]
              : [
                  {
                    key: "term",
                    label: t(change.kind === "removed" ? "review.current" : "review.change.added"),
                    value: <PlacementTerms model={model} rows={[row]} />,
                  },
                ]
          }
        />
      </Stack>
    </li>
  );
}
