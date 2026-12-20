// biome-ignore-all lint/a11y/noRedundantRoles: responzivni CSS meni display; explicitni role zachovavaji tabulku pro ctecky
import { Fragment, type ReactNode } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Skeleton } from "../feedback/Skeleton";
import { contextSurface } from "../overlays/context-menu";

export interface DataTableColumn<T> {
  key: string;
  label: string;
  numeric?: boolean;
  render: (row: T) => ReactNode;
}

export function DataTable<T extends object>({
  label,
  columns,
  rows,
  getKey,
  actions,
  rowDetail,
  compact = false,
  pending = false,
}: {
  label: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  getKey: (row: T) => string;
  actions?: (row: T) => ReactNode;
  rowDetail?: (row: T) => ReactNode;
  compact?: boolean;
  pending?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-data-table" data-compact={compact || undefined}>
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
        <tbody role="rowgroup">
          {(pending ? Array<null>(3).fill(null) : rows).map((row, index) => {
            const detail = row !== null && rowDetail?.(row);
            return (
              <Fragment key={row !== null ? getKey(row) : `pending:${index}`}>
                <tr
                  role="row"
                  aria-hidden={row === null || undefined}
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
                          {row !== null ? column.render(row) : <Skeleton />}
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
                  <tr role="row">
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
