import type { StudyEventRead } from "@bod/api-client";

import {
  Badge,
  Button,
  DateText,
  DetailList,
  Dialog,
  DisclosureSummary,
  downloadText,
  ErrorState,
  FileInput,
  PanelToolbar,
  RecordRow,
  Stack,
  useTranslation,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useRef, useState } from "react";

import { previewStudyTransfer, useSchoolAdministrationActions } from "../../api";
import {
  compareEvents,
  eventTypes,
  parseTransfer,
  studyTemplate,
  type TransferEvent,
} from "../study-transfer";

export function StudyTransfer({
  student,
  institution,
  rows,
  open,
  onClose,
  continuation,
  events,
  replace,
  ready,
  prepare,
}: {
  student: string;
  institution: string;
  rows: StudyEventRead[];
  open: boolean;
  onClose: () => void;
  continuation: ReactNode;
  events: TransferEvent[];
  replace: (rows: TransferEvent[]) => void;
  ready: boolean;
  prepare: (row: TransferEvent) => void;
}) {
  const { t } = useTranslation("school");
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const actions = useSchoolAdministrationActions();
  const preview = useMutation({ mutationFn: previewStudyTransfer, gcTime: 0 });
  const save = useMutation({ mutationFn: actions.importStudyEvents, gcTime: 0 });
  const plan = preview.variables?.events === events && !save.isError ? preview.data : undefined;
  const count = plan?.rows.filter((row) => row.status === "new").length ?? 0;
  const busy = preview.isPending || save.isPending;
  function reset() {
    preview.reset();
    save.reset();
    replace([]);
  }
  const statuses = ready ? compareEvents(events, rows) : [];
  async function read(file: File, input: HTMLInputElement) {
    reset();
    setError("");
    if (!file.size || file.size > 1_000_000) {
      setError(t("transfer.invalid"));
      return;
    }
    setPending(true);
    try {
      const result = parseTransfer(await file.text(), student, institution);
      if (!input.isConnected) return;
      if (result.events) replace(result.events);
      else
        setError(
          result.error === "transfer.invalidRow"
            ? t("transfer.invalidRow", { row: result.row })
            : t(result.error),
        );
    } catch {
      setError(t("transfer.invalid"));
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      open={open}
      title={t("transfer.title")}
      onClose={onClose}
      busy={busy || pending}
      showCancel
      initialFocus="title"
    >
      <Stack>
        <p className="panel-description">{t("transfer.hint")}</p>
        <PanelToolbar>
          <Button
            disabled={busy || pending}
            isLoading={pending}
            onClick={() => picker.current?.click()}
          >
            {t("transfer.pick")}
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              downloadText(
                "study-events-v1.json",
                studyTemplate(student, institution),
                "application/json",
              )
            }
          >
            {t("transfer.template")}
          </Button>
        </PanelToolbar>
        <FileInput
          ref={picker}
          aria-label={t("transfer.file")}
          disabled={pending || busy}
          accept=".json,application/json"
          onFiles={([file]) => {
            if (file && picker.current) void read(file, picker.current);
          }}
        />
        {error && <p role="alert">{error}</p>}
        <details>
          <DisclosureSummary>{t("transfer.types")}</DisclosureSummary>
          <DetailList
            items={eventTypes.map((type) => ({
              key: type,
              label: t(`admin.study.${type}`),
              value: type,
            }))}
          />
        </details>
        {!!events.length && (
          <>
            <Button variant="secondary" disabled={busy} onClick={reset}>
              {t("transfer.clear")}
            </Button>
            <div className="page-actions">
              <Button
                variant="secondary"
                disabled={busy}
                isLoading={preview.isPending}
                onClick={() => {
                  save.reset();
                  preview.mutate({
                    version: 1,
                    student_id: student,
                    institution_id: institution,
                    events,
                  });
                }}
              >
                {t("importPlan.validate")}
              </Button>
              {plan?.confirmation_available && count > 0 && !save.isSuccess && (
                <Button
                  isLoading={save.isPending}
                  disabled={busy}
                  onClick={() => {
                    if (preview.variables)
                      save.mutate({ ...preview.variables, expected_revision: plan.revision });
                  }}
                >
                  {t("importPlan.save", { count })}
                </Button>
              )}
            </div>
            {preview.isError && <ErrorState error={preview.error} />}
            {save.isError && <ErrorState error={save.error} />}
            {plan && (
              <p role="status">
                {save.isSuccess
                  ? t("importPlan.done", { count })
                  : t("importPlan.reviewPlan", { count, total: plan.rows.length })}
              </p>
            )}
            {plan && !plan.confirmation_available && <p role="alert">{t("importPlan.fix")}</p>}
            {!ready && !plan ? (
              <>
                <p role="status">{t("transfer.wait")}</p>
                {continuation}
              </>
            ) : (
              <>
                {!plan && (
                  <p role="status">
                    {t("transfer.summary", {
                      total: events.length,
                      missing: statuses.filter((x) => x === "missing").length,
                      present: statuses.filter((x) => x === "present").length,
                    })}
                  </p>
                )}
                <ul className="ui-plain-list">
                  {events.map((item, index) => {
                    const state = statuses[index];
                    const result = plan?.rows[index];
                    if (!state && !result) return null;
                    return (
                      <RecordRow
                        key={JSON.stringify([item.effective_on, item.event_type, index])}
                        title={
                          <>
                            {t("transfer.event", {
                              row: index + 1,
                              type: t(`admin.study.${item.event_type}`),
                            })}{" "}
                            <DateText value={item.effective_on} />
                          </>
                        }
                        metadata={
                          result ? (
                            <Badge
                              kind="status"
                              tone={
                                result.status === "existing" || save.isSuccess
                                  ? "success"
                                  : result.status === "new"
                                    ? "info"
                                    : "warning"
                              }
                            >
                              {t(
                                `importPlan.${save.isSuccess && result.status === "new" ? "created" : result.status}`,
                              )}
                            </Badge>
                          ) : (
                            state && (
                              <Badge
                                kind="status"
                                tone={
                                  state === "present"
                                    ? "success"
                                    : state === "missing"
                                      ? "info"
                                      : "warning"
                                }
                              >
                                {t(`transfer.${state}`)}
                              </Badge>
                            )
                          )
                        }
                        actions={
                          !plan &&
                          !busy &&
                          state === "missing" && (
                            <Button variant="secondary" onClick={() => prepare(item)}>
                              {t("transfer.prepare")}
                            </Button>
                          )
                        }
                      >
                        <DetailList
                          items={[
                            {
                              key: "source",
                              label: t("admin.source"),
                              value: item.source_reference,
                            },
                            ...(item.reason_code
                              ? [
                                  {
                                    key: "reason",
                                    label: t("admin.reasonCode"),
                                    value: item.reason_code,
                                  },
                                ]
                              : []),
                            ...(item.field_code
                              ? [
                                  {
                                    key: "field",
                                    label: t("admin.fieldCode"),
                                    value: item.field_code,
                                  },
                                ]
                              : []),
                            ...(item.form_code
                              ? [{ key: "form", label: t("admin.formCode"), value: item.form_code }]
                              : []),
                          ]}
                        />
                      </RecordRow>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        )}
      </Stack>
    </Dialog>
  );
}
