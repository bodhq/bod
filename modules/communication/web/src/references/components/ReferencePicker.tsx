import type { ReferencePreviewInput } from "@bod/api-client";
import type { RecordSourceChoiceProps, RecordSourceOption } from "@bod/core";
import type { ComponentType, ReactNode } from "react";
import type { DraftRecord } from "../../messages/components/ChatSession";

import {
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  useAuthUser,
  useExtension,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { referenceQueries } from "../api";
import { recordIcons } from "../record-icons";

type SourceType = ReferencePreviewInput["source_type"];
interface SourceChoice {
  type: SourceType;
  label: string;
  Component: ComponentType<RecordSourceChoiceProps>;
}

export function ReferencePicker({
  conversationId,
  renderTrigger,
  enabled = true,
  onAttach,
}: {
  conversationId: string;
  renderTrigger: (
    options: Array<Pick<SourceChoice, "type" | "label"> & { open: () => void }>,
  ) => ReactNode;
  enabled?: boolean;
  onAttach: (record: DraftRecord) => void;
}) {
  const { t } = useTranslation("communication");
  const can = usePermissions();
  const user = useAuthUser();
  const role = user?.active_context ?? user?.active_role;
  const [active, setActive] = useState<SourceType>();
  const choices: SourceChoice[] = [];
  function include(
    type: SourceType,
    label: string,
    Component: SourceChoice["Component"] | undefined,
    allowed: boolean,
  ) {
    if (Component && allowed) choices.push({ type, label, Component });
  }
  include(
    "school_assignments",
    t("references.assignmentType"),
    useExtension<SourceChoice["Component"]>("records.source-choice.school_assignments"),
    ["assignments.read", "assignments.write", "assignments.submit", "assignments.manage"].some(can),
  );
  include(
    "form_versions",
    t("references.formType"),
    useExtension<SourceChoice["Component"]>("records.source-choice.form_versions"),
    ["forms.read", "forms.write", "forms.respond", "forms.manage"].some(can),
  );
  include(
    "student_grades",
    t("references.gradeType"),
    useExtension<SourceChoice["Component"]>("records.source-choice.student_grades"),
    ["grading.read", "grading.write", "grading.manage"].some(can),
  );
  include(
    "absence_excuse_requests",
    t("references.excuseType"),
    useExtension<SourceChoice["Component"]>("records.source-choice.absence_excuse_requests"),
    role === "parent" || role === "student" ? can("attendance.request") : can("attendance.excuse"),
  );
  include(
    "activity_versions",
    t("references.activityType"),
    useExtension<SourceChoice["Component"]>("records.source-choice.activity_versions"),
    (role === "student" && can("activities.read")) ||
      can("activities.write") ||
      can("activities.manage"),
  );
  const available = enabled && choices.length > 0 && can("communication.use");
  const choice = available && choices.find((row) => row.type === active);
  return (
    <>
      {renderTrigger(
        available
          ? choices.map(({ type, label }) => ({ type, label, open: () => setActive(type) }))
          : [],
      )}
      {choice && (
        <SourcePicker
          key={`${conversationId}:${choice.type}`}
          choice={choice}
          onAttach={onAttach}
          onClose={() => setActive(undefined)}
        />
      )}
    </>
  );
}

function SourcePicker({
  choice,
  onAttach,
  onClose,
}: {
  choice: SourceChoice;
  onAttach: (record: DraftRecord) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("communication");
  const [selected, setSelected] = useState<RecordSourceOption | null>(null);
  const { type, label, Component: Picker } = choice;
  const Icon = recordIcons[type];
  const query = useQuery(referenceQueries.sources(type));
  const source =
    selected && !query.error && query.data?.includes(selected.sourceId) ? selected : null;
  return (
    <Dialog open title={label} onClose={onClose} size="compact">
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data?.length ? (
        <EmptyState title={t("references.noSources")} />
      ) : (
        <Picker
          label={label}
          icon={<Icon size={19} aria-hidden="true" />}
          sourceIds={query.data}
          value={source?.sourceId ?? ""}
          onChange={setSelected}
        />
      )}
      <FormActions
        onCancel={onClose}
        disabled={!source || query.isFetching}
        submitLabel={t("shared.attach")}
        onSubmit={() => {
          if (!source) return;
          onAttach({
            item: { kind: "reference", source_type: type, source_id: source.sourceId },
            title: source.title,
          });
          onClose();
        }}
      />
    </Dialog>
  );
}
