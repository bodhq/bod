import { Fragment, type ReactNode } from "react";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { ContentColumns } from "../layout/ContentColumns";
import { SelectionList } from "../layout/SelectionList";
import { ErrorState } from "./ErrorState";

export type ContentValue<T> = { status: "loading" } | { status: "ready"; data: T };

export type ContentState<T> =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "ready"; data: T; refreshing: boolean; refreshError?: unknown };

// pro stav nacteni jednoho obsahu, pro seznam s prazdnym stavem pouzij AsyncList.
export function AsyncContent<T>({
  state,
  onRetry,
  children,
  className,
  loadingLabel,
}: {
  state: ContentState<T>;
  onRetry: () => unknown;
  children: (value: ContentValue<T>) => ReactNode;
  className?: string;
  loadingLabel?: string;
}) {
  const { t } = useTranslation();
  const busy = state.status === "loading" || (state.status === "ready" && state.refreshing);
  return (
    <div className={cn("ui-async-content", className)}>
      <span className="sr-only" role="status">
        {busy ? (loadingLabel ?? t("common.loading")) : ""}
      </span>
      <div aria-busy={busy}>
        {state.status === "error" ? (
          <ErrorState error={state.error} onRetry={onRetry} />
        ) : (
          <div
            className="ui-async-body"
            data-pending={state.status === "loading" || undefined}
            aria-hidden={state.status === "loading" || undefined}
            inert={state.status === "loading" || undefined}
          >
            {children(state)}
          </div>
        )}
      </div>
      {state.status === "ready" && state.refreshError != null && (
        <ErrorState error={state.refreshError} onRetry={onRetry} />
      )}
    </div>
  );
}

// pro nacitany seznam vcetne prazdneho stavu, pro jeden objekt pouzij AsyncContent.
export function AsyncList<T>({
  state,
  onRetry,
  label,
  empty,
  children,
  getKey,
  className,
  loadingCount = 3,
  layout = "list",
  limit,
}: {
  state: ContentState<readonly T[]>;
  onRetry: () => unknown;
  label: string;
  empty: ReactNode;
  children: (item: ContentValue<T>) => ReactNode;
  getKey: (item: T) => string;
  className?: string;
  loadingCount?: number;
  layout?: "list" | "columns" | "selection";
  limit?: number;
}) {
  const List =
    layout === "columns" ? ContentColumns : layout === "selection" ? SelectionList : "ul";
  return (
    <AsyncContent state={state} onRetry={onRetry}>
      {(value) =>
        value.status === "ready" && value.data.length === 0 ? (
          empty
        ) : (
          <List
            {...(layout === "columns" ? { as: "ul" as const } : {})}
            className={className}
            aria-label={label}
          >
            {value.status === "loading"
              ? Array.from({ length: loadingCount }, (_, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: placeholdery maji pevne poradi a zadny vlastni stav
                  <Fragment key={`loading:${index}`}>{children({ status: "loading" })}</Fragment>
                ))
              : value.data
                  .slice(0, limit)
                  .map((item) => (
                    <Fragment key={getKey(item)}>
                      {children({ status: "ready", data: item })}
                    </Fragment>
                  ))}
          </List>
        )
      }
    </AsyncContent>
  );
}
