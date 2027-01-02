import type { ClassificationScope, ClosureRead } from "@bod/api-client";

import { zClosureConfirm } from "@bod/api-client/zod.gen";
import {
  Button,
  ChoiceGroup,
  CommandForm,
  DataTable,
  DateText,
  DetailList,
  Dialog,
  ErrorState,
  LoadingState,
  Panel,
  Stack,
  Textarea,
  TextContent,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { classificationQueries, useClassificationActions } from "../api";
import { ReviewIssues } from "./Review";

export function Closure({
  scope,
  names,
  onClose,
  onSaved,
}: {
  scope: ClassificationScope;
  names: Map<string, string>;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t } = useTranslation("grading");
  const [reason, setReason] = useState("");
  const preview = useQuery(classificationQueries.closurePreview(scope));
  const actions = useClassificationActions();
  const data = preview.data;
  const closeForm = useRef<(() => void) | null>(null);
  return (
    <Dialog
      open
      showCancel={!data}
      title={t("closePeriod")}
      initialFocus="title"
      onClose={() => (closeForm.current ?? onClose)()}
    >
      {data ? (
        <CommandForm
          presentation="inline"
          closeRef={closeForm}
          title={t("closePeriod")}
          values={reason}
          onClose={onClose}
          recoverable
          disabled={
            !reason.trim() || !data.confirmation_available || preview.isFetching || preview.isError
          }
          submitLabel={t("confirmClosure")}
          onSubmit={() =>
            actions.close({
              ...scope,
              reason: reason.trim(),
              expected_preview_revision: data.preview_revision,
            })
          }
          onSaved={(item) => onSaved((item as ClosureRead).id)}
        >
          <p>
            {t("closureCoverage", {
              done: data.decision_ids.length,
              total: data.student_ids.length,
            })}
          </p>
          <ReviewIssues issues={data.issues} names={names} />
          {data.confirmation_available && (
            <>
              <p>{t("closureEffect")}</p>
              <Textarea
                required
                maxLength={zClosureConfirm.shape.reason.maxLength ?? undefined}
                label={t("closureReason")}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </>
          )}
          {preview.isError ? (
            <ErrorState error={preview.error} onRetry={preview.refetch} />
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void preview.refetch()}
              isLoading={preview.isFetching}
            >
              {t("checkAgain")}
            </Button>
          )}
        </CommandForm>
      ) : preview.isError ? (
        <ErrorState error={preview.error} onRetry={preview.refetch} />
      ) : (
        <LoadingState layout="detail" />
      )}
    </Dialog>
  );
}

export function ClosureDetail({ id }: { id: string }) {
  const { t } = useTranslation("grading");
  const query = useQuery(classificationQueries.closure(id));
  const row = query.data;
  return (
    <Panel stack>
      {query.error ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !row ? (
        <LoadingState />
      ) : (
        <>
          <DetailList
            layout="summary"
            items={[
              {
                key: "date",
                label: t("closedAt"),
                value: <DateText value={row.closed_at} includeTime />,
              },
              ...(Array.isArray(row.snapshot.roster)
                ? [{ key: "size", label: t("closedStudents"), value: row.snapshot.roster.length }]
                : []),
            ]}
          />
          <TextContent>{row.reason}</TextContent>
          <ClosureResults key={id} id={id} />
        </>
      )}
    </Panel>
  );
}

function ClosureResults({ id }: { id: string }) {
  const { t } = useTranslation("grading");
  const [variant, setVariant] = useState<"original" | "corrected">("original");
  const query = useQuery(classificationQueries.extract(id, variant));
  const first = query.data?.lines[0];
  return (
    <Stack>
      <ChoiceGroup
        label={t("extract")}
        value={variant}
        onChange={(value) => setVariant(value === "corrected" ? value : "original")}
        options={[
          { value: "original", label: t("extractOriginal") },
          { value: "corrected", label: t("extractCorrected") },
        ]}
      />
      {query.error ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !query.data ? (
        <LoadingState layout="inline" />
      ) : !first ? (
        <p>{t("extractEmpty")}</p>
      ) : (
        <>
          <p>{t("extractScope", { subject: first.subject_name, group: first.group_name })}</p>
          <DataTable
            label={t("extract")}
            rows={query.data.lines}
            getKey={(line) => line.decision_id}
            columns={[
              { key: "student", label: t("student"), render: (line) => line.student_name },
              {
                key: "result",
                label: t("decisionValue"),
                render: (line) => <strong>{line.value}</strong>,
              },
              {
                key: "date",
                label: t("decidedAt"),
                render: (line) => <DateText value={line.decided_at} includeTime />,
              },
            ]}
          />
        </>
      )}
    </Stack>
  );
}
