import type { StudyEventRead } from "@bod/api-client";

import {
  Button,
  DateText,
  DetailList,
  DisclosureSummary,
  downloadText,
  Input,
  NavigationButton,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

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
  events,
  replace,
  ready,
  prepare,
}: {
  student: string;
  institution: string;
  rows: StudyEventRead[];
  open: boolean;
  events: TransferEvent[];
  replace: (rows: TransferEvent[]) => void;
  ready: boolean;
  prepare: (row: TransferEvent) => void;
}) {
  const { t } = useTranslation("school");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const statuses = ready ? compareEvents(events, rows) : [];
  async function read(file: File, input: HTMLInputElement) {
    replace([]);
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
    <details open={open || !!error || pending || undefined}>
      <DisclosureSummary>{t("transfer.title")}</DisclosureSummary>
      <div className="ui-stack">
        <p className="panel-description">{t("transfer.hint")}</p>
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
        <Input
          type="file"
          accept=".json,application/json"
          label={t("transfer.file")}
          disabled={pending}
          error={error}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void read(file, e.currentTarget);
          }}
        />
        {!!events.length && (
          <>
            <Button variant="secondary" onClick={() => replace([])}>
              {t("transfer.clear")}
            </Button>
            {!ready ? (
              <p role="status">{t("transfer.wait")}</p>
            ) : (
              <>
                <p role="status">
                  {t("transfer.summary", {
                    total: events.length,
                    missing: statuses.filter((x) => x === "missing").length,
                    present: statuses.filter((x) => x === "present").length,
                  })}
                </p>
                <ul className="ui-plain-list">
                  {events.map((item, index) => {
                    const state = statuses[index];
                    if (!state) return null;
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
                          <ValueText
                            tone={
                              state === "present"
                                ? "success"
                                : state === "missing"
                                  ? "info"
                                  : "warning"
                            }
                          >
                            {t(`transfer.${state}`)}
                          </ValueText>
                        }
                        actions={
                          state === "missing" && (
                            <NavigationButton size="default" onClick={() => prepare(item)}>
                              {t("transfer.prepare")}
                            </NavigationButton>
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
      </div>
    </details>
  );
}
