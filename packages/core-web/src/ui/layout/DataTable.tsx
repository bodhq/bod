// biome-ignore-all lint/a11y/noRedundantRoles: responzivni CSS meni display; explicitni role zachovavaji tabulku pro ctecky
import type { ReactNode } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Skeleton } from "../feedback/Skeleton";

export interface DataTableColumn<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
}

export function DataTable<T extends object>({
  label,
  columns,
  rows,
  getKey,
  actions,
  pending = false,
}: {
  label: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  getKey: (row: T) => string;
  actions?: (row: T) => ReactNode;
  pending?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-data-table">
      <table className="ui-table" role="table">
        <caption className="sr-only">{label}</caption>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((column) => (
              <th role="columnheader" scope="col" key={column.key}>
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
          {(pending ? Array<null>(3).fill(null) : rows).map((row, index) => (
            <tr role="row" key={row ? getKey(row) : `pending:${index}`}>
              {columns.map((column, columnIndex) => {
                const Cell = columnIndex === 0 ? "th" : "td";
                return (
                  <Cell
                    role={columnIndex === 0 ? "rowheader" : "cell"}
                    key={column.key}
                    scope={columnIndex === 0 ? "row" : undefined}
                  >
                    <span className="ui-data-table-label" aria-hidden="true">
                      {column.label}
                    </span>
                    <div className="ui-data-table-value">
                      {row ? column.render(row) : <Skeleton />}
                    </div>
                  </Cell>
                );
              })}
              {actions && (
                <td role="cell" className="ui-data-table-actions">
                  {row ? actions(row) : <Skeleton variant="control" />}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
