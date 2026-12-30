import type { AttemptRead, StudentActivityRead } from "@bod/api-client";

import {
  Badge,
  ChoiceGroup,
  CommandForm,
  DetailSection,
  NavigationButton,
  Panel,
  PanelHeader,
  ProgressMeter,
  RecordAttachments,
  Stack,
  useTranslation,
} from "@bod/core";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { useActivityActions } from "../../api";

export function AttemptEditor({
  activity,
  attempt,
  onSaved,
  onClose,
}: {
  activity: StudentActivityRead;
  attempt: AttemptRead;
  onSaved: (result: AttemptRead) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const [answers, setAnswers] = useState(attempt.answers);
  const [submitting, setSubmitting] = useState(false);
  const dirty = activity.questions.some((q) => answers[q.id] !== attempt.answers[q.id]);
  const unanswered = activity.questions.findIndex((q) => !q.options.includes(answers[q.id] ?? ""));
  const [index, select] = useState(Math.max(0, unanswered));
  const question = activity.questions[index];
  const count = activity.questions.filter((q) => q.options.includes(answers[q.id] ?? "")).length;
  const summary = t("board.activityAnswers", { count, total: activity.questions.length });
  const complete = unanswered === -1;
  const expired = Date.parse(activity.due_at) <= Date.now();
  const readOnly = attempt.status === "submitted" || expired;
  const questions = (
    <Stack>
      <RecordAttachments
        sourceType="activity_versions"
        sourceId={activity.id}
        sourceLabel={activity.title}
      />
      {readOnly || submitting
        ? activity.questions.map((q, i) => (
            <DetailSection key={q.id} title={t("activity.questionNumber", { number: i + 1 })}>
              <p>{q.prompt}</p>
              <strong className="assignment-reading">{answers[q.id] || t("flow.missing")}</strong>
            </DetailSection>
          ))
        : question && (
            <>
              <div className="assignment-facts">
                <strong aria-live="polite">{summary}</strong>
                <ProgressMeter value={count} max={activity.questions.length} label={summary} />
              </div>
              {activity.questions.length > 1 && (
                <ChoiceGroup
                  variant="filter"
                  stretch={false}
                  label={t("author.questionsStep")}
                  value={question.id}
                  onChange={(id) => select(activity.questions.findIndex((q) => q.id === id))}
                  options={activity.questions.map((q, i) => ({
                    value: q.id,
                    label: t("activity.questionNumber", { number: i + 1 }),
                    content: String(i + 1),
                    icon: answers[q.id] ? (
                      <Check aria-label={t("board.answered")} size={15} />
                    ) : undefined,
                  }))}
                />
              )}
              <ChoiceGroup
                key={question.id}
                label={question.prompt}
                showLabel
                value={answers[question.id] ?? ""}
                onChange={(answer) =>
                  setAnswers((current) => ({ ...current, [question.id]: answer }))
                }
                layout="list"
                options={question.options.map((option, i) => ({
                  value: option,
                  label: option,
                  content: (
                    <span className="assignment-option">
                      <span aria-hidden="true">{String.fromCharCode(65 + i)}</span>
                      {option}
                    </span>
                  ),
                }))}
              />
              {activity.questions.length > 1 && (
                <div className="page-actions">
                  <NavigationButton
                    size="default"
                    disabled={!index}
                    aria-label={t("board.previous")}
                    onClick={() => select(index - 1)}
                  >
                    <ChevronLeft aria-hidden="true" />
                    {t("board.previous")}
                  </NavigationButton>
                  {index < activity.questions.length - 1 ? (
                    <NavigationButton
                      size="default"
                      aria-label={t("board.following")}
                      onClick={() => select(index + 1)}
                    >
                      {t("board.following")}
                      <ChevronRight aria-hidden="true" />
                    </NavigationButton>
                  ) : (
                    !complete && (
                      <NavigationButton
                        size="default"
                        aria-label={t("board.continueQuiz")}
                        onClick={() => select(unanswered)}
                      >
                        {t("board.continueQuiz")}
                      </NavigationButton>
                    )
                  )}
                </div>
              )}
            </>
          )}
    </Stack>
  );
  if (readOnly)
    return (
      <Panel stack>
        <PanelHeader
          variant="page"
          title={activity.title}
          description={t("activity.reviewHint")}
          actions={
            <NavigationButton size="default" onClick={onClose}>
              {t("back")}
            </NavigationButton>
          }
        />
        {attempt.status === "submitted" ? (
          <Badge kind="status" tone="success">
            {t("activity.submitted")}
          </Badge>
        ) : (
          <p>{t("activity.expired")}</p>
        )}
        {attempt.points !== null && (
          <p>
            {t("activity.points", { points: attempt.points, total: activity.questions.length })}
          </p>
        )}
        {questions}
      </Panel>
    );
  if (submitting)
    return (
      <CommandForm
        presentation="inline"
        key="review"
        recoverable
        title={t("activity.submitTitle")}
        values={attempt.revision}
        onClose={() => setSubmitting(false)}
        feedback="sent"
        submitLabel={t("activity.submit")}
        disabled={!complete}
        onSubmit={() => actions.submit(attempt.id, attempt.revision)}
        onSaved={(result) => onSaved(result as AttemptRead)}
      >
        <p>{t("activity.submitHint")}</p>
        {questions}
      </CommandForm>
    );
  return (
    <CommandForm
      presentation="inline"
      key={attempt.revision}
      recoverable
      title={activity.title}
      values={answers}
      onClose={onClose}
      submitLabel={t(
        !complete ? "activity.save" : dirty ? "activity.saveAndReview" : "activity.submitTitle",
      )}
      disabled={!dirty && !complete}
      onSubmit={async () =>
        dirty ? actions.save(attempt.id, { answers, expected_revision: attempt.revision }) : null
      }
      onSaved={(result) => {
        if (result) {
          const saved = result as AttemptRead;
          setAnswers(saved.answers);
          onSaved(saved);
        }
        if (complete) setSubmitting(true);
      }}
    >
      {questions}
      {!dirty && count > 0 && (
        <p>{t("activity.savedAnswers", { count, total: activity.questions.length })}</p>
      )}
    </CommandForm>
  );
}
