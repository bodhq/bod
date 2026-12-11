import type { useSubstitution } from "../useSubstitution";

import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  RecordRow,
  useTranslation,
} from "@bod/core";

import { analysisCs } from "../../planning/analysis/messages";

type Model = ReturnType<typeof useSubstitution>;

export function SubstitutionCandidates({ model: m }: { model: Model }) {
  const { t, i18n } = useTranslation("timetable");
  const { recommendations, setDraft: onChoose } = m;
  if (
    recommendations.variables?.scope !== m.scopeKey ||
    !(recommendations.isPending || recommendations.isError || recommendations.data)
  )
    return null;
  const candidates = recommendations.data?.candidates ?? [];
  const commonReasons = (candidates[0]?.reasons ?? []).filter((reason) =>
    candidates.every((candidate) => candidate.reasons.includes(reason)),
  );
  const reasonLabel = (reason: string) =>
    `rule.${reason}` in analysisCs
      ? t(`rule.${reason}` as "rule.workloads")
      : t("commands.unknownRule", { code: reason });
  return (
    <Dialog
      open
      title={t(`substitute.${recommendations.variables.replace}`)}
      description={t("substitute.candidateHint")}
      onClose={recommendations.reset}
      showCancel
    >
      <div className="ui-stack">
        <p>
          {recommendations.variables.lesson.subject_name}
          {", "}
          {recommendations.variables.lesson.group_name}
          {", "}
          {new Date(recommendations.variables.lesson.starts_at).toLocaleString(
            i18n.resolvedLanguage,
          )}
        </p>
        {recommendations.isPending ? (
          <LoadingState>{t("review.checking")}</LoadingState>
        ) : recommendations.isError ? (
          <ErrorState error={recommendations.error} />
        ) : (
          recommendations.data && (
            <>
              {!!commonReasons.length && <p>{commonReasons.map(reasonLabel).join(". ")}</p>}
              {!recommendations.data.search_complete && <p>{t("commands.searchLimit")}</p>}
              {!recommendations.data.candidates.length ? (
                <EmptyState title={t("substitute.noCandidates")} />
              ) : (
                <ul className="ui-plain-list">
                  {recommendations.data.candidates.map((candidate) => (
                    <RecordRow
                      key={JSON.stringify(candidate.change)}
                      title={
                        candidate.teacher_name ??
                        candidate.room_name ??
                        candidate.room_code ??
                        t("substitute.unnamedCandidate")
                      }
                      actions={
                        <Button
                          variant="secondary"
                          onClick={() => {
                            const collection =
                              recommendations.variables?.replace === "teacher" ? "users" : "rooms";
                            const id =
                              collection === "users"
                                ? candidate.change.replacement_teacher_id
                                : candidate.change.replacement_room_id;
                            onChoose(
                              [candidate.change],
                              id
                                ? {
                                    [collection]: {
                                      [id]:
                                        candidate.teacher_name ??
                                        candidate.room_name ??
                                        candidate.room_code ??
                                        t("substitute.unnamedCandidate"),
                                    },
                                  }
                                : {},
                            );
                            recommendations.reset();
                          }}
                        >
                          {t("commands.preview")}
                        </Button>
                      }
                    >
                      {candidate.reasons
                        .filter((reason) => !commonReasons.includes(reason))
                        .map((reason) => (
                          <p key={reason}>{reasonLabel(reason)}</p>
                        ))}
                      {!!candidate.unverified_conditions.length && (
                        <p>{t("substitute.unverified")}</p>
                      )}
                    </RecordRow>
                  ))}
                </ul>
              )}
            </>
          )
        )}
      </div>
    </Dialog>
  );
}
