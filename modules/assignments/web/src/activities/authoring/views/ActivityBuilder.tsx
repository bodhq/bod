import type { ActivityRead } from "@bod/api-client";

import {
  AnswerOptions,
  ChoiceGroup,
  CommandForm,
  DateText,
  DateTimePicker,
  DetailList,
  DetailSection,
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

type QuestionDraft = { id: string; prompt: string; options: string[]; correct: number };
const newQuestion = (source?: QuestionDraft): QuestionDraft => ({
  prompt: "",
  options: ["", ""],
  correct: -1,
  ...source,
  id: `q_${crypto.randomUUID().replaceAll("-", "")}`,
});
const optionsOf = (values: string[]) => values.map((value) => value.trim());

export function ActivityBuilder({
  previous,
  onClose,
  onSaved,
}: {
  previous?: ActivityRead;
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
    mode: previous?.delivery_mode ?? ("self" as ActivityRead["delivery_mode"]),
    attempts: String(previous?.max_attempts ?? 1),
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
      options.length >= 2 &&
      options.length <= 20 &&
      new Set(options).size === options.length &&
      options.every((option) => option.length > 0 && option.length <= 1000) &&
      (v.kind !== "quiz" || !!options[row.correct])
    );
  };
  const validQuestions =
    questions.length > 0 && questions.length <= 100 && questions.every(completeQuestion);
  const attempts = Number(v.attempts);
  const settingsValid =
    !!v.title.trim() &&
    target.complete &&
    !!v.due &&
    Number.isInteger(attempts) &&
    attempts >= 1 &&
    attempts <= 20;
  return (
    <CommandForm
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
                maxLength={200}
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
              <div className="ui-form-grid" data-layout="filters">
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
                    min={1}
                    max={20}
                    step={1}
                    required
                    value={v.attempts}
                    onChange={(event) => set({ ...v, attempts: event.target.value })}
                  />
                )}
              </div>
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
                      maxLength={2000}
                      onChange={(event) => update({ prompt: event.target.value })}
                    />
                    <AnswerOptions
                      key={row.id}
                      minimum={2}
                      maximum={20}
                      values={row.options}
                      correct={v.kind === "quiz" ? row.correct : undefined}
                      onChange={(options, correct) => update({ options, correct })}
                    />
                  </>
                )}
              </QuestionWorkspace>
              {!validQuestions && <p>{t("author.questionHint")}</p>}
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
                  <p>{row.prompt}</p>
                  <ul>
                    {optionsOf(row.options).map((option) => (
                      <li key={option}>{option}</li>
                    ))}
                  </ul>
                  {v.kind === "quiz" && (
                    <p>
                      {t("author.correct")}
                      {": "}
                      {row.options[row.correct]?.trim() || t("flow.missing")}
                    </p>
                  )}
                </DetailSection>
              ))}
            </>
          ),
        },
      ]}
    />
  );
}
