// biome-ignore-all lint/a11y/noRedundantRoles: responzivni CSS meni display; explicitni role zachovavaji tabulku pro ctecky
import { Check } from "lucide-react";
import { Fragment, type ReactNode, type Ref, useCallback, useRef } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Skeleton } from "../feedback/Skeleton";
import { contextSurface } from "../overlays/context-menu";
import { useContainerMatch } from "./hooks/useContainerMatch";

export interface DataTableColumn<T> {
  key: string;
  label: string;
  numeric?: boolean;
  render: (row: T) => ReactNode;
}

// pro porovnani zaznamu. u vyberu patri do prvniho sloupce pouze text a ikony,
// cely radek otevira detail. pro samostatne akce v bunkach vynech selection.
export function DataTable<T extends object>({
  label,
  columns,
  rows,
  getKey,
  actions,
  rowDetail,
  selection,
  bodyRef,
  compact = false,
  pending = false,
}: {
  label: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  getKey: (row: T) => string;
  actions?: (row: T) => ReactNode;
  rowDetail?: (row: T) => ReactNode;
  selection?: { value: string; onChange: (id: string) => void; label: (row: T) => string };
  bodyRef?: Ref<HTMLTableSectionElement>;
  compact?: boolean;
  pending?: boolean;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const hasActions = !!actions;
  const count = columns.length + Number(hasActions);
  const selectable = !!selection;
  const minimumWidth = useCallback(
    (rem: number) => {
      if (selectable && count === 2) return 14 * rem;
      return Math.min(52, Math.max(25, count * 11 + (hasActions ? 3 : 0))) * rem;
    },
    [count, selectable, hasActions],
  );
  const wide = useContainerMatch(ref, minimumWidth, "viewport");
  return (
    <div
      ref={ref}
      className="ui-data-table"
      data-compact={compact || undefined}
      data-stacked={!wide || undefined}
      data-selectable={!!selection || undefined}
    >
      <table className="ui-table" role="table" aria-busy={pending}>
        <caption className="sr-only">{label}</caption>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((column) => (
              <th
                role="columnheader"
                scope="col"
                key={column.key}
                data-numeric={column.numeric || undefined}
              >
                {column.label}
              </th>
            ))}
            {actions && (
              <th role="columnheader" scope="col" className="ui-data-table-actions">
                {t("common.actions")}
              </th>
            )}
          </tr>
        </thead>
        <tbody role="rowgroup" ref={bodyRef}>
          {(pending ? Array<null>(3).fill(null) : rows).map((row, index) => {
            const detail = row !== null && rowDetail?.(row);
            const key = row !== null ? getKey(row) : `pending:${index}`;
            const selected = row !== null && selection?.value === key;
            return (
              <Fragment key={key}>
                <tr
                  role="row"
                  aria-hidden={row === null || undefined}
                  data-even={index % 2 === 1 || undefined}
                  data-selected={selected || undefined}
                  {...(row !== null && actions ? contextSurface : {})}
                >
                  {columns.map((column, columnIndex) => {
                    const Cell = columnIndex === 0 ? "th" : "td";
                    return (
                      <Cell
                        role={columnIndex === 0 ? "rowheader" : "cell"}
                        key={column.key}
                        scope={columnIndex === 0 ? "row" : undefined}
                        data-numeric={column.numeric || undefined}
                      >
                        <span className="ui-data-table-label" aria-hidden="true">
                          {column.label}
                        </span>
                        <div className="ui-data-table-value">
                          {row === null ? (
                            <Skeleton grouped />
                          ) : columnIndex === 0 && selection ? (
                            <button
                              type="button"
                              className="ui-record-target"
                              data-pane-trigger
                              aria-pressed={selected}
                              aria-label={selection.label(row)}
                              onClick={() => selection.onChange(key)}
                            >
                              {column.render(row)}
                              <Check className="ui-table-check" size={16} aria-hidden="true" />
                            </button>
                          ) : (
                            column.render(row)
                          )}
                        </div>
                      </Cell>
                    );
                  })}
                  {actions && (
                    <td role="cell" className="ui-data-table-actions">
                      {row !== null ? actions(row) : <Skeleton variant="control" />}
                    </td>
                  )}
                </tr>
                {detail && (
                  <tr role="row" data-detail="">
                    <td
                      role="cell"
                      className="ui-data-table-detail"
                      colSpan={columns.length + Number(!!actions)}
                    >
                      {detail}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
