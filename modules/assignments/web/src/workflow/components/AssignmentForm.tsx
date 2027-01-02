import type { AssignmentRead } from "@bod/api-client";

import { zAssignmentCreate } from "@bod/api-client/zod.gen";
import {
  Checkbox,
  CommandForm,
  DateText,
  DateTimePicker,
  DetailList,
  DetailSection,
  Input,
  schoolInstant,
  Textarea,
  TextContent,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useAssignmentActions } from "../hooks/useAssignments";
import { TeachingTargetPicker, useTeachingTarget } from "./TeachingTarget";

export function AssignmentForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: (record: AssignmentRead) => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const target = useTeachingTarget();
  const [v, set] = useState({
    title: "",
    instructions: "",
    due_at: "",
    allow_late: false,
    allow_resubmission: true,
  });
  const contentValid = target.complete && !!v.title.trim() && !!v.instructions.trim();
  return (
    <CommandForm
      presentation="dialog"
      feedback="draft"
      title={t("newAssignment")}
      submitLabel={t("saveDraft")}
      values={{ ...target.ids, ...v }}
      onClose={onClose}
      onSaved={onCreated ? (result) => onCreated(result as AssignmentRead) : undefined}
      disabled={!contentValid || !v.due_at}
      onSubmit={() => actions.create({ ...target.ids, ...v, due_at: schoolInstant(v.due_at) })}
      recoverable
      steps={[
        {
          title: t("flow.assignment"),
          complete: contentValid,
          content: (
            <>
              <Input
                label={t("name")}
                value={v.title}
                onChange={(e) => set({ ...v, title: e.target.value })}
                required
                maxLength={zAssignmentCreate.shape.title.maxLength ?? undefined}
              />
              <TeachingTargetPicker target={target} />
              <Textarea
                rows={6}
                label={t("instructions")}
                value={v.instructions}
                onChange={(e) => set({ ...v, instructions: e.target.value })}
                required
                maxLength={zAssignmentCreate.shape.instructions.maxLength ?? undefined}
              />
            </>
          ),
        },
        {
          title: t("flow.delivery"),
          complete: !!v.due_at,
          content: (
            <>
              <DateTimePicker
                label={t("due")}
                value={v.due_at}
                onChange={(due_at) => set({ ...v, due_at })}
                required
              />
              <Checkbox
                label={t("allowLate")}
                checked={v.allow_late}
                onChange={(e) => set({ ...v, allow_late: e.target.checked })}
              />
              <Checkbox
                label={t("allowResubmission")}
                checked={v.allow_resubmission}
                onChange={(e) => set({ ...v, allow_resubmission: e.target.checked })}
              />
            </>
          ),
        },
        {
          title: t("flow.review"),
          complete: contentValid && !!v.due_at,
          content: (
            <>
              <p>{t("flow.draftHint")}</p>
              <DetailList
                layout="rows"
                items={[
                  { key: "title", label: t("name"), value: v.title || t("flow.missing") },
                  ...target.details,
                  {
                    key: "due",
                    label: t("due"),
                    value: v.due_at ? (
                      <>
                        <DateText value={v.due_at.slice(0, 10)} /> {v.due_at.slice(11)}
                      </>
                    ) : (
                      t("flow.missing")
                    ),
                  },
                  {
                    key: "late",
                    label: t("allowLate"),
                    value: t(v.allow_late ? "flow.allowed" : "flow.notAllowed"),
                  },
                  {
                    key: "retry",
                    label: t("allowResubmission"),
                    value: t(v.allow_resubmission ? "flow.allowed" : "flow.notAllowed"),
                  },
                ]}
              />
              <DetailSection title={t("instructions")}>
                <div className="assignment-reading">
                  <TextContent>{v.instructions}</TextContent>
                </div>
              </DetailSection>
            </>
          ),
        },
      ]}
    />
  );
}
