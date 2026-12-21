import type { ScheduleLesson, SubstituteRecommendation } from "@bod/api-client/types.gen";
import type { useSubstitution } from "../../hooks/useSubstitution";

import {
  Button,
  Dialog,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  RecordRow,
  timeLabel,
  useTranslation,
} from "@bod/core";

import { cs as analysisCs } from "../../../i18n/planning/analysis";
import { RecommendationSummary } from "./RecommendationSummary";

type Model = ReturnType<typeof useSubstitution>;

export function SubstitutionCandidates({
  model: m,
  onEdit,
}: {
  model: Model;
  onEdit: (lesson: ScheduleLesson) => void;
}) {
  const { t } = useTranslation("timetable");
  const { recommendations, setDraft: onChoose } = m;
  if (
    recommendations.variables?.scope !== m.scopeKey ||
    !(recommendations.isPending || recommendations.isError || recommendations.data)
  )
    return null;
  const { lesson, replace } = recommendations.variables;
  const candidateLabel = (candidate: SubstituteRecommendation) => {
    const room = [...new Set([candidate.room_code, candidate.room_name].filter(Boolean))].join(
      ", ",
    );
    return candidate.teacher_name || room || t("substitute.unnamedCandidate");
  };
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
      title={t(`substitute.${replace}`)}
      description={t("substitute.candidateHint")}
      onClose={recommendations.reset}
      showCancel
    >
      <div className="ui-stack">
        <div>
          <strong>{[lesson.subject_name, lesson.group_name].join(", ")}</strong>
          <p>
            {dateLabel(lesson.starts_at, true)}
            {"–"}
            {timeLabel(lesson.ends_at)}
          </p>
          <p>
            {[lesson.teacher_name, lesson.room_code ?? lesson.room_name].filter(Boolean).join(", ")}
          </p>
        </div>
        {recommendations.isPending ? (
          <LoadingState>{t("review.checking")}</LoadingState>
        ) : recommendations.isError ? (
          <ErrorState error={recommendations.error} />
        ) : (
          recommendations.data && (
            <>
              {!!commonReasons.length && <p>{commonReasons.map(reasonLabel).join(". ")}</p>}
              <RecommendationSummary result={recommendations.data} />
              {!recommendations.data.candidates.length ? (
                <EmptyState
                  title={t("substitute.noCandidates")}
                  action={
                    <Button
                      variant="secondary"
                      onClick={() => {
                        recommendations.reset();
                        onEdit(lesson);
                      }}
                    >
                      {t("substitute.manual")}
                    </Button>
                  }
                />
              ) : (
                <ul className="ui-plain-list">
                  {recommendations.data.candidates.map((candidate) => (
                    <RecordRow
                      key={JSON.stringify(candidate.change)}
                      title={candidateLabel(candidate)}
                      actions={
                        <Button
                          variant="secondary"
                          onClick={() => {
                            const collection = replace === "teacher" ? "users" : "rooms";
                            const id =
                              collection === "users"
                                ? candidate.change.replacement_teacher_id
                                : candidate.change.replacement_room_id;
                            onChoose({
                              changes: [candidate.change],
                              original: [lesson],
                              values:
                                replace === "teacher"
                                  ? { teacher: id ?? "" }
                                  : { room: id ?? "none" },
                              names: id
                                ? {
                                    [collection]: {
                                      [id]: candidateLabel(candidate),
                                    },
                                  }
                                : {},
                            });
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
