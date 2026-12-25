import type { ReactNode } from "react";
import type { FieldDefinition, RecordValueFormatter, ResourceDefinition, Row } from "../types";

import { i18n as moduleI18n, useTranslation } from "../../i18n/runtime";
import { dateLabel } from "../../time/school";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { DataTable } from "../../ui/layout/DataTable";
import { isTextField } from "../fields";
import { rowLabel } from "../format";
import { RecordValueContent } from "./RecordValueContent";

// seznam i placeholdery pouzivaji stejnou strukturu a definici poli
// pro pracovni plochu zdroje, nevkladej druhou spravu stejneho zaznamu.
export function ResourceCanvas({
  resource,
  rows,
  columns,
  format,
  actions,
  pending = false,
}: {
  pending?: boolean;
  resource: ResourceDefinition;
  rows: Row[];
  columns: FieldDefinition[];
  format: RecordValueFormatter;
  actions: (row: Row) => ReactNode;
}) {
  const { t } = useTranslation();
  if (resource.listFields)
    return (
      <DataTable<Row>
        label={resource.title}
        rows={rows}
        getKey={(row) => resource.keys.map((key) => String(row[key])).join(":")}
        actions={actions}
        pending={pending}
        columns={columns.map((field, index) => ({
          key: field.name,
          label: field.label,
          render: (row) =>
            row[field.name] == null && !resource.getValue?.(field, row) ? (
              <span className="ui-data-table-empty">{t("common.notAvailable")}</span>
            ) : index === 0 ? (
              format(field, row[field.name], row)
            ) : isTextField(field.name) ? (
              <span className="ui-data-table-prose">{format(field, row[field.name], row)}</span>
            ) : (
              <RecordValueContent
                label={format(field, row[field.name], row)}
                value={resource.getValue?.(field, row)}
                tone={field.optionTones?.[String(row[field.name])]}
                reference={!!field.reference}
              />
            ),
        }))}
      />
    );
  const statusField = resource.readFields.find((field) => field.name === "status");
  return (
    <ul
      className="record-list ui-plain-list"
      aria-label={moduleI18n.t("core:copy.overview", { value0: resource.title })}
    >
      {(pending ? Array<null>(3).fill(null) : rows).map((row, index) => {
        const key = row
          ? resource.keys.map((field) => String(row[field])).join(":")
          : `pending:${index}`;
        const reference = columns.find(
          (field) => field.reference && (!row || row[field.name] != null),
        );
        const heading = !row ? (
          <Skeleton variant="title" />
        ) : row.name || row.topic || row.reason || row.code ? (
          rowLabel(row)
        ) : reference ? (
          format(reference, row[reference.name], row)
        ) : row.calendar_date ? (
          dateLabel(String(row.calendar_date))
        ) : (
          resource.title
        );
        const facts = columns
          .filter(
            (field) =>
              !["id", "name", "topic", "reason", "status"].includes(field.name) &&
              (!row || row[field.name] != null) &&
              field !== reference,
          )
          .slice(0, 4);
        return (
          <li key={key} className="record-list-item">
            <div className="record-list-content">
              <div className="record-list-heading">
                <h3>{heading}</h3>
                {row?.status != null && statusField && (
                  <RecordValueContent
                    label={format(statusField, row.status, row)}
                    value={resource.getValue?.(statusField, row)}
                    tone={statusField.optionTones?.[String(row.status)]}
                    emphasis
                  />
                )}
              </div>
              <dl className="record-list-facts">
                {facts.map((field) => (
                  <div key={field.name}>
                    <dt>{field.label}</dt>
                    <dd>
                      {row ? (
                        <RecordValueContent
                          label={format(field, row[field.name], row)}
                          value={resource.getValue?.(field, row)}
                          tone={field.optionTones?.[String(row[field.name])]}
                          reference={!!field.reference}
                        />
                      ) : (
                        <Skeleton variant="value" />
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <fieldset className="record-list-actions">
              {row ? (
                <>
                  <legend className="sr-only">
                    {moduleI18n.t("core:copy.actionsFor", { title: rowLabel(row) })}
                  </legend>
                  {actions(row)}
                </>
              ) : (
                <Skeleton variant="control" />
              )}
            </fieldset>
          </li>
        );
      })}
    </ul>
  );
}
