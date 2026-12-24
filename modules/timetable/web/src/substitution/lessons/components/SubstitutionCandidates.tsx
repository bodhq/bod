import type { ScheduleLesson, SubstituteRecommendation } from "@bod/api-client/types.gen";
import type { useSubstitution } from "../../hooks/useSubstitution";

import {
  ActionList,
  Button,
  Dialog,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  timeLabel,
  usePointerDrag,
  useTranslation,
  ValueText,
} from "@bod/core";
import { DoorOpen, UserRound } from "lucide-react";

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
  const drag = usePointerDrag<SubstituteRecommendation>();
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
    return (
      (replace === "teacher" ? candidate.teacher_name : room) || t("substitute.unnamedCandidate")
    );
  };
  const candidates = recommendations.data?.candidates ?? [];
  const commonReasons = (candidates[0]?.reasons ?? []).filter((reason) =>
    candidates.every((candidate) => candidate.reasons.includes(reason)),
  );
  const reasonLabel = (reason: string) =>
    `rule.${reason}` in analysisCs
      ? t(`rule.${reason}` as "rule.workloads")
      : t("commands.unknownRule", { code: reason });
  const choose = (candidate: SubstituteRecommendation) => {
    const teacher = replace === "teacher";
    const id = teacher
      ? candidate.change.replacement_teacher_id
      : candidate.change.replacement_room_id;
    onChoose({
      changes: [candidate.change],
      original: [lesson],
      values: teacher ? { teacher: id ?? "" } : { room: id ?? "none" },
      names: id ? { [teacher ? "users" : "rooms"]: { [id]: candidateLabel(candidate) } } : {},
    });
    recommendations.reset();
  };
  const Icon = replace === "teacher" ? UserRound : DoorOpen;
  return (
    <Dialog
      open
      title={t(`substitute.${replace}`)}
      description={t("substitute.candidateHint")}
      onClose={recommendations.reset}
      showCancel
    >
      <div className="ui-stack" data-compact="true">
        <div
          className={candidates.length ? "ui-drop-target" : undefined}
          ref={
            drag.active && candidates.includes(drag.active)
              ? drag.target(() => {
                  const candidate = drag.active;
                  return candidate ? { onPlace: () => choose(candidate) } : undefined;
                })
              : undefined
          }
        >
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
          <ErrorState error={recommendations.error} onRetry={() => m.recommend(lesson, replace)} />
        ) : (
          recommendations.data && (
            <>
              {!!commonReasons.length && <p>{commonReasons.map(reasonLabel).join(". ")}</p>}
              <RecommendationSummary result={recommendations.data} />
              {!candidates.length ? (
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
                <ActionList
                  label={t("commands.preview")}
                  onDragPointerDown={(event, value) => {
                    const candidate = candidates[Number(value)];
                    if (candidate) drag.start(event, candidate, candidateLabel(candidate));
                  }}
                  options={candidates.map((candidate, index) => {
                    const reasons = candidate.reasons
                      .filter((reason) => !commonReasons.includes(reason))
                      .map(reasonLabel);
                    return {
                      value: String(index),
                      label: candidateLabel(candidate),
                      icon: <Icon size={20} aria-hidden="true" />,
                      description: (
                        <span className="ui-stack" data-compact="true">
                          {reasons.length > 0 && <span>{reasons.join(". ")}</span>}
                          {!!candidate.unverified_conditions.length && (
                            <ValueText tone="warning">{t("substitute.unverified")}</ValueText>
                          )}
                          {!reasons.length &&
                            !candidate.unverified_conditions.length &&
                            t("commands.preview")}
                        </span>
                      ),
                    };
                  })}
                  onSelect={(value) => {
                    const candidate = candidates[Number(value)];
                    if (candidate) choose(candidate);
                  }}
                />
              )}
            </>
          )
        )}
      </div>
    </Dialog>
  );
}
