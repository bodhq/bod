import type { useTimetableStudio } from "../hooks/useTimetableStudio";
import type { PlacementDraft } from "./PlacementReview";

import {
  Button,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  RecordRow,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { PlanningRules } from "../../analysis/components/PlanningRules";
import { placementApi } from "../api";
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
  const { t, i18n } = useTranslation("timetable");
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
  return (
    <Dialog
      open
      title={t("commands.recommendTitle")}
      description={t("commands.recommendHint")}
      onClose={onClose}
      showCancel
      size="wide"
    >
      <div className="ui-stack">
        {query.data && (
          <PlanningRules
            checked={query.data.scope.checked_rules}
            unsupported={query.data.scope.unsupported_rules}
          />
        )}
        {query.isPending ? (
          <LoadingState>{t("review.checking")}</LoadingState>
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.mutate()} />
        ) : query.data ? (
          <>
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
            {!query.data.search_complete && <p>{t("commands.searchLimit")}</p>}
            {!!query.data.scope.unsupported_rules.length && <p>{t("commands.limits")}</p>}
            {!query.data.candidates.length ? (
              <EmptyState title={t("commands.noCandidates")} />
            ) : (
              <ul className="ui-plain-list">
                {query.data.candidates.map((candidate) => (
                  <RecordRow
                    key={JSON.stringify(candidate.replacements)}
                    title={t("commands.delta", {
                      value: new Intl.NumberFormat(i18n.resolvedLanguage, {
                        maximumFractionDigits: 2,
                      }).format(candidate.penalty_delta),
                    })}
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
                    <ul className="ui-plain-list">
                      {candidate.replacements.map((scope) => (
                        <RecordRow
                          key={`${scope.teaching_assignment_id}:${scope.cycle_week_id}`}
                          title={model.label(
                            model.assignments.find(
                              (row) => row.id === scope.teaching_assignment_id,
                            ) ?? {},
                          )}
                          metadata={
                            <ValueText kind="week">
                              {model.weeks.find((row) => row.id === scope.cycle_week_id)?.code}
                            </ValueText>
                          }
                        >
                          <PlacementTerms model={model} rows={scope.terms} />
                        </RecordRow>
                      ))}
                    </ul>
                    <PlanningIssues issues={candidate.reasons} />
                  </RecordRow>
                ))}
              </ul>
            )}
            <PlanningIssues issues={query.data.rejected_reasons} />
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
