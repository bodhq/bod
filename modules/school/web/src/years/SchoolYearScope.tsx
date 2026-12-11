import type { ReactNode } from "react";

import {
  addDays,
  Button,
  dateLabel,
  ErrorState,
  LoadingState,
  listRows,
  monday,
  PAGE_SIZE,
  Panel,
  PanelToolbar,
  type RecordScope,
  RecordScopeProvider,
  type Row,
  Select,
  today,
  usePermissions,
  useQueryValue,
  useRecordCatalog,
  useTranslation,
  ValueText,
  workspaceKey,
} from "@bod/core";
import { useInfiniteQuery } from "@tanstack/react-query";

export function SchoolYearScope({
  children,
  fallback,
  compact = false,
  beforeChange,
  source,
}: {
  children: ReactNode | ((selector: ReactNode) => ReactNode);
  compact?: boolean;
  fallback?: ReactNode;
  beforeChange?: (action: () => void) => void;
  source?: { key: string; load: (signal: AbortSignal) => Promise<Row[]> };
}) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const { getResource } = useRecordCatalog();
  const [chosen, setChosen] = useQueryValue("schoolYear", "");
  const years = useInfiniteQuery({
    queryKey: [...workspaceKey, "academic-years", source?.key ?? "school"],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      source ? source.load(signal) : listRows(getResource("school_years"), pageParam, signal),
    getNextPageParam: (last, pages) =>
      !source && last.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!source || can("school.manage"),
  });
  const available = (years.data?.pages.flat() ?? [])
    .filter(
      (year) =>
        typeof year.id === "string" &&
        typeof year.starts_on === "string" &&
        typeof year.ends_on === "string",
    )
    .sort((a, b) => String(b.starts_on).localeCompare(String(a.starts_on)));
  const day = today();
  const year =
    available.find((item) => item.id === chosen) ??
    available.find((item) => String(item.starts_on) <= day && day < String(item.ends_on)) ??
    available[0];
  const scope: RecordScope | null = year
    ? {
        labels: { school_year_id: String(year.name) },
        defaults: {
          school_year_id: year.id,
          valid_from: year.starts_on,
          valid_to: year.ends_on,
          effective_from: year.starts_on,
          cycle_anchor_monday: monday(String(year.starts_on)),
        },
        interval: {
          start: String(year.starts_on),
          end: String(year.ends_on),
          label: String(year.name),
        },
        referenceFilters: Object.fromEntries(
          ["classes", "teaching_groups", "teaching_plans"].map((id) => [
            id,
            { school_year_id: year.id },
          ]),
        ),
      }
    : null;
  const selector = (
    <>
      {(source || can("school.manage")) && year && (
        <PanelToolbar>
          <Select
            fieldWidth={compact ? "short" : "standard"}
            label={compact ? undefined : t("scope.year")}
            aria-label={t("scope.year")}
            value={String(year.id)}
            onValueChange={(value) => {
              const action = () => setChosen(value);
              if (beforeChange) beforeChange(action);
              else action();
            }}
          >
            {available.map((item) => (
              <option key={String(item.id)} value={String(item.id)}>
                {String(item.name)}
              </option>
            ))}
          </Select>
          {!compact && (
            <ValueText>
              {dateLabel(String(year.starts_on))}
              {"–"}
              {dateLabel(addDays(String(year.ends_on), -1))}
            </ValueText>
          )}
          {years.hasNextPage && (
            <Button
              variant="secondary"
              size="sm"
              disabled={years.isFetchingNextPage}
              onClick={() => years.fetchNextPage()}
            >
              {t("scope.loadMore")}
            </Button>
          )}
        </PanelToolbar>
      )}
      {years.isError && (
        <ErrorState title={t("scope.failed")} error={years.error} onRetry={() => years.refetch()} />
      )}
    </>
  );
  const content =
    typeof children === "function" ? (
      children(selector)
    ) : (
      <div className="ui-stack">
        {selector}
        {children}
      </div>
    );
  return (
    <RecordScopeProvider value={scope}>
      {(source || can("school.manage")) && years.isLoading ? (
        (fallback ?? (
          <Panel>
            <LoadingState>{t("scope.loading")}</LoadingState>
          </Panel>
        ))
      ) : years.isError && !year ? (
        <ErrorState title={t("scope.failed")} error={years.error} onRetry={() => years.refetch()} />
      ) : (
        content
      )}
    </RecordScopeProvider>
  );
}
