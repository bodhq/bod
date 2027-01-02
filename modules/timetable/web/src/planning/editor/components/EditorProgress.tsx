import type { Row } from "@bod/core";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  DisclosureSummary,
  NavigationButton,
  ProgressMeter,
  Stack,
  SupportingText,
  useTranslation,
  ValueText,
} from "@bod/core";

import { PlacementTerms } from "./PlacementTerms";

type Model = ReturnType<typeof useTimetableStudio>;

export function EditorProgress({
  model,
  onPrepare,
  onInspect,
}: {
  model: Model;
  onPrepare?: (step: string, assignmentId?: string) => void;
  onInspect: (id: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const {
    conflicts,
    excess,
    remaining,
    unset,
    missingLoads,
    excessEntries,
    placed,
    required,
    writable,
  } = model;
  const count = t("studio.weekProgress", { placed, required });
  const lessons = (title: string, rows: Row[], hint?: string) => (
    <details>
      <DisclosureSummary>{title}</DisclosureSummary>
      {hint && <SupportingText>{hint}</SupportingText>}
      <ul className="ui-plain-list">
        {rows.map((entry) => {
          const assignment = model.assignments.find(
            (row) => row.id === entry.teaching_assignment_id,
          );
          return (
            <li key={String(entry.id)}>
              <NavigationButton size="default" onClick={() => onInspect(String(entry.id))}>
                <span className="ui-stack text-left" data-compact="true">
                  {assignment && <strong>{model.label(assignment)}</strong>}
                  <PlacementTerms model={model} rows={[entry]} />
                </span>
              </NavigationButton>
            </li>
          );
        })}
      </ul>
    </details>
  );
  return (
    <Stack spacing="compact">
      <div className="planner-progress-heading">
        <strong>{t(writable ? "studio.assignmentPane" : "studio.readOnly")}</strong>
        {!unset && required > 0 && (
          <ValueText tone={excess ? "warning" : "neutral"}>{count}</ValueText>
        )}
      </div>
      {!unset && !excess && required > 0 && (
        <ProgressMeter value={placed} max={required} label={count} />
      )}
      {(!!unset || !!excess) && remaining > 0 && (
        <ValueText>{t("studio.remaining", { count: remaining })}</ValueText>
      )}
      {unset > 0 &&
        (onPrepare ? (
          <details>
            <DisclosureSummary>{t("studio.completeHours", { count: unset })}</DisclosureSummary>
            <ul className="ui-plain-list">
              {missingLoads.map((assignment) => (
                <li key={assignment.id}>
                  <NavigationButton
                    size="default"
                    onClick={() => onPrepare("teaching", String(assignment.id))}
                  >
                    {model.label(assignment)}
                  </NavigationButton>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <ValueText tone="warning">{t("studio.unset", { count: unset })}</ValueText>
        ))}
      {!!excessEntries.length &&
        lessons(
          t("studio.inspectExcess", { count: excess }),
          excessEntries,
          t("studio.excessHint"),
        )}
      {!!conflicts.length &&
        lessons(
          t("studio.findings", { count: conflicts.length }),
          conflicts.map(({ row }) => row),
        )}
    </Stack>
  );
}
