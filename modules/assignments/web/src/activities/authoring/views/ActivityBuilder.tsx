import type { ActivityRead } from "@bod/api-client";

import { zCreateActivity, zQuestion } from "@bod/api-client/zod.gen";
import {
  AnswerOptions,
  ChoiceGroup,
  CommandForm,
  DateText,
  DateTimePicker,
  DetailList,
  DetailSection,
  FormGrid,
  Input,
  localInstant,
  QuestionWorkspace,
  schoolInstant,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import {
  TeachingTargetPicker,
  useTeachingTarget,
} from "../../../workflow/components/TeachingTarget";
import { useActivityActions } from "../../api";
import { QuestionPreview } from "../../views/QuestionPreview";

const optionBounds = zQuestion.shape.options.toJSONSchema();
const questionBounds = zCreateActivity.shape.questions.toJSONSchema();
const optionText = zQuestion.shape.correct_option.unwrap().unwrap();
const attemptBounds = zCreateActivity.shape.max_attempts.unwrap().unwrap();
type QuestionDraft = { id: string; prompt: string; options: string[]; correct: number };

const newQuestion = (source?: QuestionDraft): QuestionDraft => ({
  prompt: "",
  options: Array.from({ length: optionBounds.minItems ?? 0 }, () => ""),
  correct: -1,
  ...source,
  id: `q_${crypto.randomUUID().replaceAll("-", "")}`,
});

const optionsOf = (values: string[]) => values.map((value) => value.trim());

// pro tvorbu aktivity, spusteni ponech v samostatnem kroku.
export function ActivityBuilder({
  previous,
  initialMode = "self",
  onClose,
  onSaved,
}: {
  previous?: ActivityRead;
  initialMode?: ActivityRead["delivery_mode"];
  onClose: () => void;
  onSaved: (record: ActivityRead) => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const target = useTeachingTarget(previous);
  const [v, set] = useState({
    title: previous?.title ?? "",
    due: previous ? localInstant(previous.due_at) : "",
    kind: previous?.kind ?? ("quiz" as ActivityRead["kind"]),
    mode: previous?.delivery_mode ?? initialMode,
    attempts: String(zCreateActivity.shape.max_attempts.parse(previous?.max_attempts)),
  });
  const [revision] = useState(previous?.revision);
  const [questions, setQuestions] = useState<QuestionDraft[]>(
    () =>
      previous?.questions.map((row) => ({
        id: row.id,
        prompt: row.prompt,
        options: row.options,
        correct: row.options.indexOf(row.correct_option ?? ""),
      })) ?? [newQuestion()],
  );
  const completeQuestion = (row: QuestionDraft) => {
    const options = optionsOf(row.options);
    return (
      !!row.prompt.trim() &&
      zQuestion.shape.options.safeParse(options).success &&
      new Set(options).size === options.length &&
      options.every((option) => optionText.safeParse(option).success) &&
      (v.kind !== "quiz" || !!options[row.correct])
    );
  };
  const validQuestions =
    (questionBounds.minItems == null || questions.length >= questionBounds.minItems) &&
    (questionBounds.maxItems == null || questions.length <= questionBounds.maxItems) &&
    questions.every(completeQuestion);
  const attempts = Number(v.attempts);
  const settingsValid =
    !!v.title.trim() && target.complete && !!v.due && attemptBounds.safeParse(attempts).success;
  return (
    <CommandForm
      presentation="dialog"
      feedback="draft"
      recoverable
      title={t(
        previous?.status === "draft" ? "author.edit" : previous ? "author.revise" : "author.create",
      )}
      submitLabel={t("saveDraft")}
      values={{ v, questions, ...target.ids }}
      onClose={onClose}
      onSaved={(result) => onSaved(result as ActivityRead)}
      disabled={!settingsValid || !validQuestions}
      onSubmit={() => {
        const due = schoolInstant(v.due);
        if (Date.parse(due) <= Date.now()) throw new Error(t("author.futureDue"));
        const content = {
          title: v.title.trim(),
          due_at: due,
          max_attempts: attempts,
          questions: questions.map((row) => ({
            id: row.id,
            prompt: row.prompt.trim(),
            options: optionsOf(row.options),
            correct_option: v.kind === "quiz" ? (row.options[row.correct]?.trim() ?? null) : null,
          })),
        };
        if (previous) {
          if (!revision) throw new Error(t("author.unreadable"));
          return (previous.status === "draft" ? actions.update : actions.revise)(previous.id, {
            ...content,
            expected_revision: revision,
          });
        }
        return actions.create({
          ...content,
          ...target.ids,
          kind: v.kind,
          delivery_mode: v.mode,
        });
      }}
      steps={[
        {
          title: t("author.settingsStep"),
          complete: settingsValid,
          content: (
            <>
              <Input
                label={t("name")}
                value={v.title}
                required
                maxLength={zCreateActivity.shape.title.maxLength ?? undefined}
                onChange={(event) => set({ ...v, title: event.target.value })}
              />
              {!previous && (
                <>
                  <ChoiceGroup<ActivityRead["kind"]>
                    label={t("author.kind")}
                    showLabel
                    value={v.kind}
                    options={[
                      { value: "quiz", label: t("author.quiz") },
                      { value: "poll", label: t("author.poll") },
                    ]}
                    onChange={(kind) =>
                      set({ ...v, kind, mode: kind === "poll" ? "live" : v.mode })
                    }
                  />
                  {v.kind === "quiz" && (
                    <ChoiceGroup<ActivityRead["delivery_mode"]>
                      label={t("author.delivery")}
                      showLabel
                      value={v.mode}
                      options={[
                        { value: "self", label: t("author.self") },
                        { value: "live", label: t("activity.live") },
                      ]}
                      onChange={(mode) => set({ ...v, mode })}
                    />
                  )}
                  <TeachingTargetPicker target={target} />
                </>
              )}
              <FormGrid>
                <DateTimePicker
                  required
                  label={t("due")}
                  value={v.due}
                  onChange={(due) => set({ ...v, due })}
                />
                {v.mode === "self" && (
                  <Input
                    label={t("author.attempts")}
                    type="number"
                    min={attemptBounds.minValue ?? undefined}
                    max={attemptBounds.maxValue ?? undefined}
                    step={1}
                    required
                    value={v.attempts}
                    onChange={(event) => set({ ...v, attempts: event.target.value })}
                  />
                )}
              </FormGrid>
            </>
          ),
        },
        {
          title: t("author.questionsStep"),
          complete: validQuestions,
          content: (
            <>
              <QuestionWorkspace
                fields={questions}
                maximum={questionBounds.maxItems}
                onChange={setQuestions}
                create={newQuestion}
                complete={completeQuestion}
                summary={(row) => (
                  <span className="ui-question-copy">{row.prompt || t("author.prompt")}</span>
                )}
              >
                {(row, update) => (
                  <>
                    <Textarea
                      label={t("author.prompt")}
                      value={row.prompt}
                      required
                      autoGrow
                      rows={2}
                      maxLength={zQuestion.shape.prompt.maxLength ?? undefined}
                      onChange={(event) => update({ prompt: event.target.value })}
                    />
                    <AnswerOptions
                      key={row.id}
                      minimum={optionBounds.minItems}
                      maximum={optionBounds.maxItems}
                      maxLength={optionText.maxLength ?? undefined}
                      values={row.options}
                      correct={v.kind === "quiz" ? row.correct : undefined}
                      onChange={(options, correct) => update({ options, correct })}
                    />
                  </>
                )}
              </QuestionWorkspace>
              {!validQuestions && (
                <p>
                  {t("author.questionHint", {
                    min: optionBounds.minItems ?? 0,
                    max: optionBounds.maxItems ?? "∞",
                  })}
                </p>
              )}
            </>
          ),
        },
        {
          title: t("flow.review"),
          complete: settingsValid && validQuestions,
          content: (
            <>
              <p>{t("author.saveHint")}</p>
              <DetailList
                items={[
                  { key: "title", label: t("name"), value: v.title || t("flow.missing") },
                  ...target.details,
                  {
                    key: "kind",
                    label: t("author.kind"),
                    value: t(v.kind === "quiz" ? "author.quiz" : "author.poll"),
                  },
                  {
                    key: "mode",
                    label: t("author.delivery"),
                    value: t(v.mode === "self" ? "author.self" : "activity.live"),
                  },
                  {
                    key: "due",
                    label: t("due"),
                    value: v.due ? (
                      <>
                        <DateText value={v.due.slice(0, 10)} /> {v.due.slice(11)}
                      </>
                    ) : (
                      t("flow.missing")
                    ),
                  },
                  ...(v.mode === "self"
                    ? [{ key: "attempts", label: t("author.attempts"), value: v.attempts }]
                    : []),
                ]}
              />
              {questions.map((row, index) => (
                <DetailSection
                  key={row.id}
                  title={t("activity.questionNumber", { number: index + 1 })}
                >
                  <QuestionPreview
                    prompt={row.prompt}
                    options={optionsOf(row.options)}
                    correct={v.kind === "quiz" ? row.options[row.correct]?.trim() : undefined}
                  />
                </DetailSection>
              ))}
            </>
          ),
        },
      ]}
    />
  );
}
