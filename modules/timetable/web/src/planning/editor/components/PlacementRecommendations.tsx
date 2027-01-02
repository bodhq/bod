import type { useTimetableStudio } from "../hooks/useTimetableStudio";
import type { PlacementDraft } from "./PlacementReview";

import {
  Button,
  DateText,
  Dialog,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  LoadingState,
  RecordRow,
  Stack,
  SupportingText,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { PlanningRules } from "../../analysis/components/PlanningRules";
import { placementApi } from "../api";
import { suggestedTerms } from "../model";
import { movingBlockEntries } from "../placements";
import { PlacementTerms } from "./PlacementTerms";

export function PlacementRecommendations({
  model,
  onClose,
  onChoose,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onClose: () => void;
  onChoose: (draft: PlacementDraft) => void;
}) {
  const { t } = useTranslation("timetable");
  const loaded = useRef(false);
  const query = useMutation({
    mutationFn: async () => {
      if (!model.selected || !model.week) throw new Error(t("commands.noSelection"));
      const moving = model.moving
        ? movingBlockEntries(
            model.entries,
            model.assignments,
            model.planning.rows("teaching_block_members"),
            model.moving,
            model.slots,
          )
        : [];
      return placementApi.recommend({
        path: { version_id: String(model.version.id) },
        body: {
          teaching_assignment_id: String(model.selected.id),
          cycle_week_id: String(model.week.id),
          moving_entry_ids: moving,
          limit: 10,
          max_evaluations: 200,
        },
      });
    },
  });
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      query.mutate();
    }
  }, [query.mutate]);
  const verified =
    query.data?.candidates.filter((candidate) => candidate.verification_complete) ?? [];
  const lowest = Math.min(...verified.map((candidate) => candidate.soft_penalty));
  const distinct = verified.some((candidate) => candidate.soft_penalty > lowest);
  return (
    <Dialog
      open
      title={t("commands.recommendTitle")}
      description={t("commands.recommendHint")}
      onClose={onClose}
      showCancel
      size="standard"
    >
      <Stack>
        {query.isPending ? (
          <LoadingState>{t("review.checking")}</LoadingState>
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.mutate()} />
        ) : query.data ? (
          <>
            {!query.data.search_complete && (
              <SupportingText tone="warning">{t("commands.searchLimit")}</SupportingText>
            )}
            {!!query.data.scope.unsupported_rules.length && (
              <SupportingText tone="warning">
                {t("review.uncheckedCount", { count: query.data.scope.unsupported_rules.length })}
              </SupportingText>
            )}
            {!!query.data.candidates.length && !verified.length && (
              <SupportingText tone="warning">{t("commands.partialCheck")}</SupportingText>
            )}
            {!query.data.candidates.length ? (
              <EmptyState title={t("commands.noCandidates")} />
            ) : (
              <ul className="ui-plain-list">
                {query.data.candidates.map((candidate, index) => (
                  <RecordRow
                    key={JSON.stringify(candidate.replacements)}
                    title={t("commands.option", { number: index + 1 })}
                    metadata={
                      !candidate.verification_complete && verified.length > 0 ? (
                        <ValueText tone="warning">{t("commands.partialCheck")}</ValueText>
                      ) : candidate.verification_complete &&
                        distinct &&
                        candidate.soft_penalty === lowest ? (
                        <ValueText tone="success">{t("commands.bestMatch")}</ValueText>
                      ) : undefined
                    }
                    actions={
                      <Button
                        variant="secondary"
                        onClick={() =>
                          onChoose({
                            revision: query.data?.revision ?? "",
                            replacements: candidate.replacements,
                          })
                        }
                      >
                        {t("commands.choose")}
                      </Button>
                    }
                  >
                    <Stack spacing="related">
                      {candidate.replacements.map((scope) => (
                        <Stack
                          key={`${scope.teaching_assignment_id}:${scope.cycle_week_id}`}
                          spacing="related"
                        >
                          <ValueGroup>
                            <ValueText>
                              {model.label(
                                model.assignments.find(
                                  (row) => row.id === scope.teaching_assignment_id,
                                ) ?? {},
                              )}
                            </ValueText>
                            {model.weeks.length > 1 && (
                              <ValueText kind="week">
                                {t("loads.week", {
                                  code: String(
                                    model.weeks.find((row) => row.id === scope.cycle_week_id)
                                      ?.code ?? "?",
                                  ),
                                })}
                              </ValueText>
                            )}
                          </ValueGroup>
                          <PlacementTerms
                            model={model}
                            rows={suggestedTerms(scope, model.entries)}
                          />
                        </Stack>
                      ))}
                      {!!candidate.reasons.length && (
                        <details>
                          <DisclosureSummary>
                            {t("review.optionNotes", { count: candidate.reasons.length })}
                          </DisclosureSummary>
                          <PlanningIssues issues={candidate.reasons} />
                        </details>
                      )}
                    </Stack>
                  </RecordRow>
                ))}
              </ul>
            )}
            <details open={!query.data.candidates.length}>
              <DisclosureSummary>{t("review.fullImpact")}</DisclosureSummary>
              <Stack>
                <ValueGroup>
                  <ValueText kind="date">
                    <DateText value={query.data.scope.date_from} />
                    {query.data.scope.date_to !== query.data.scope.date_from && (
                      <>
                        {"–"}
                        <DateText value={query.data.scope.date_to} />
                      </>
                    )}
                  </ValueText>
                  <ValueText kind="count">
                    {t("commands.checked", { count: query.data.evaluated_candidates })}
                  </ValueText>
                </ValueGroup>

                <PlanningIssues issues={query.data.rejected_reasons} />
                <PlanningRules
                  checked={query.data.scope.checked_rules}
                  unsupported={query.data.scope.unsupported_rules}
                />
              </Stack>
            </details>
          </>
        ) : null}
      </Stack>
    </Dialog>
  );
}
