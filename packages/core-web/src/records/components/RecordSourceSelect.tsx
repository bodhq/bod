import type { UseQueryResult } from "@tanstack/react-query";
import type { RecordSourceChoiceProps, RecordSourceOption } from "./RecordShareButton";

import { Check } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { SelectionButton } from "../../ui/forms/SelectionButton";
import { Stack } from "../../ui/layout/Flow";
import { SelectionList } from "../../ui/layout/SelectionList";
import { LoadMore } from "../../ui/navigation/LoadMore";
import { useScrollEdges } from "../../ui/navigation/scroll-edges";
import { searchText } from "../../ui/search";

const chunk = 40;

type SourceOptions<T extends RecordSourceOption> = RecordSourceChoiceProps & {
  options: readonly T[];
  renderOption?: (option: T) => ReactNode;
};

// pro volbu zdroje zaznamu, pro jednotlivou polozku pouzij RecordPicker.
export function RecordSourceSelect<T extends RecordSourceOption>({
  query,
  ...props
}: SourceOptions<T> & { query?: Pick<UseQueryResult, "isPending" | "error" | "refetch"> }) {
  if (query?.isPending) return <LoadingState />;
  if (query?.error) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  return <SourceOptionsList {...props} />;
}

function SourceOptionsList<T extends RecordSourceOption>({
  sourceIds,
  label,
  value,
  icon,
  onChange,
  options,
  renderOption,
}: SourceOptions<T>) {
  const { t } = useTranslation();
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listEdges = useScrollEdges(list);
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(chunk);
  const allowed = new Set(sourceIds);
  const rows = options.filter((row) => allowed.has(row.sourceId));
  const terms = searchText(filter).split(/\s+/).filter(Boolean);
  const matches = !terms.length
    ? rows
    : rows.filter((row) => {
        const text = searchText([row.title, row.description].join(" "));
        return terms.every((term) => text.includes(term));
      });
  const valid = !value || matches.slice(0, limit).some((row) => row.sourceId === value);
  useEffect(() => {
    if (!valid) onChange(null);
  }, [valid, onChange]);
  if (!rows.length) return <EmptyState title={t("select.empty")} />;
  return (
    <Stack spacing="compact" className="ui-record-source">
      {rows.length > 1 && (
        <Input
          ref={search}
          type="search"
          aria-label={label}
          placeholder={t("select.search")}
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            list.current?.scrollTo(0, 0);
            setLimit(chunk);
            if (value) onChange(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && matches.length) {
              event.preventDefault();
              list.current?.querySelector("button")?.focus();
              return;
            }
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (!event.nativeEvent.isComposing && matches[0]) onChange(matches[0]);
          }}
        />
      )}
      {matches.length ? (
        <SelectionList ref={listEdges} className="ui-record-options" aria-label={label}>
          {matches.slice(0, limit).map((row) => {
            const selected = row.sourceId === value;
            return (
              <li key={row.sourceId}>
                <SelectionButton
                  variant="row"
                  selected={selected}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                    event.preventDefault();
                    const item = event.currentTarget.closest("li");
                    if (event.key === "ArrowUp" && !item?.previousElementSibling) {
                      search.current?.focus();
                      return;
                    }
                    const next =
                      event.key === "ArrowDown"
                        ? item?.nextElementSibling
                        : item?.previousElementSibling;
                    next?.querySelector("button")?.focus();
                  }}
                  onClick={() => onChange(selected ? null : row)}
                >
                  {renderOption ? (
                    renderOption(row)
                  ) : (
                    <>
                      {icon}
                      <span className="ui-stack">
                        <strong>{row.title}</strong>
                        {row.description && <small>{row.description}</small>}
                      </span>
                    </>
                  )}
                  <Check
                    size={18}
                    aria-hidden="true"
                    className={selected ? undefined : "invisible"}
                  />
                </SelectionButton>
              </li>
            );
          })}
          {matches.length > limit && (
            <li>
              <LoadMore
                loaded={limit}
                hasMore={matches.length > limit}
                onLoad={() => setLimit(limit + chunk)}
              />
            </li>
          )}
        </SelectionList>
      ) : (
        <EmptyState title={t("select.empty")} />
      )}
    </Stack>
  );
}
