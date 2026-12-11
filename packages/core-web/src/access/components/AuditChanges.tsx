import type { AuditEventRead } from "@bod/api-client/types.gen";
import type { ResourceDefinition } from "../../records/types";
import type { AuditChange } from "../audit";
import type { useAuditPresentation } from "../hooks/useAuditPresentation";

import { useTranslation } from "../../i18n/runtime";
import { DataTable } from "../../ui/layout/DataTable";
import { DetailList } from "../../ui/layout/Detail";
import { DisclosureSummary } from "../../ui/layout/DisclosureSummary";
import { ValueGroup, ValueText } from "../../ui/layout/ValueText";
import { technicalAuditValue } from "../audit";

type Presentation = ReturnType<typeof useAuditPresentation>;

function AuditValue({
  change,
  side,
  event,
  resource,
  format,
}: {
  change: AuditChange;
  side: "before" | "after";
  event: AuditEventRead;
  resource?: ResourceDefinition;
  format: Presentation["format"];
}) {
  const value = change[side];
  const field = change.field;
  if (!field || value == null) return <span>—</span>;
  const row = event[side === "before" ? "before_data" : "after_data"] ?? {};
  if (Array.isArray(value)) {
    const occurrences = new Map<string, number>();
    return value.length ? (
      <ValueGroup>
        {value.map((item) => {
          const serialized = JSON.stringify(item);
          const occurrence = (occurrences.get(serialized) ?? 0) + 1;
          occurrences.set(serialized, occurrence);
          return (
            <ValueText key={`${serialized}:${occurrence}`}>
              {format(field, item, row, resource)}
            </ValueText>
          );
        })}
      </ValueGroup>
    ) : (
      <span>—</span>
    );
  }
  const label = format(field, value, row, resource);
  if (["date", "date-time"].includes(field.type))
    return (
      <ValueText>
        <time dateTime={String(value)}>{label}</time>
      </ValueText>
    );
  if (typeof value === "boolean" || field.options || resource?.getValue?.(field, row))
    return (
      <ValueText
        tone={resource?.getValue?.(field, row)?.tone ?? field.optionTones?.[String(value)]}
      >
        {label}
      </ValueText>
    );
  return <span className="whitespace-pre-wrap break-words">{label}</span>;
}

export function AuditChanges({
  event,
  presentation,
  format,
}: {
  event: AuditEventRead;
  presentation: ReturnType<Presentation["present"]>;
  format: Presentation["format"];
}) {
  const { t } = useTranslation();
  const columns = (technical = false) => [
    {
      key: "field",
      label: t("access.field"),
      render: (change: AuditChange) => (
        <strong>{technical ? change.key : change.field?.label}</strong>
      ),
    },
    ...(["before", "after"] as const).map((side) => ({
      key: side,
      label: t(side === "before" ? "access.before" : "access.after"),
      render: (change: AuditChange) =>
        technical ? (
          <span className="whitespace-pre-wrap break-all">
            {technicalAuditValue(change[side], t("access.hidden"))}
          </span>
        ) : (
          <AuditValue
            change={change}
            side={side}
            event={event}
            resource={presentation.resource}
            format={format}
          />
        ),
    })),
  ];
  return (
    <div className="ui-stack">
      {presentation.visible.length ? (
        <DataTable
          label={t("access.showChange")}
          rows={presentation.visible}
          getKey={(change) => change.key}
          columns={columns()}
        />
      ) : (
        <p>
          {t(presentation.technical.length ? "access.additionalDetails" : "access.noChangeDetails")}
        </p>
      )}
      <details>
        <DisclosureSummary>{t("access.technicalDetails")}</DisclosureSummary>
        <div className="ui-stack">
          <DetailList
            items={[
              { key: "event", label: t("access.eventLabel"), value: event.event_code },
              {
                key: "record",
                label: t("access.recordLabel"),
                value: (
                  <span className="break-all">
                    {event.entity_type}: {event.entity_id ?? "—"}
                  </span>
                ),
              },
              {
                key: "actor",
                label: t("access.userLabel"),
                value: (
                  <span className="break-all">{event.actor_user_id ?? t("access.system")}</span>
                ),
              },
            ]}
          />
          {!!presentation.technical.length && (
            <DataTable
              label={t("access.technicalDetails")}
              rows={presentation.technical}
              getKey={(change) => change.key}
              columns={columns(true)}
            />
          )}
          {!!presentation.visible.length && (
            <details>
              <DisclosureSummary>{t("access.exactValues")}</DisclosureSummary>
              <DataTable
                label={t("access.exactValues")}
                rows={presentation.visible}
                getKey={(change) => change.key}
                columns={columns(true)}
              />
            </details>
          )}
        </div>
      </details>
    </div>
  );
}
