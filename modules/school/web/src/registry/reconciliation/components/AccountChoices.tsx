import type { StudentAccount } from "@bod/api-client";

import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";

import { useRegistryAccounts } from "../hooks/useRegistryAccounts";
export function AccountChoices({
  selected,
  onSelect,
  limit = 100,
}: {
  selected: string[];
  onSelect: (row: StudentAccount, checked: boolean) => void;
  limit?: number;
}) {
  const { t } = useTranslation("school");
  const m = useRegistryAccounts();
  const available =
    m.query.data
      ?.filter((row) => row.is_active && !selected.includes(row.account_id))
      .slice(0, Math.max(0, limit - selected.length)) ?? [];
  return (
    <div className="ui-stack">
      <Input
        label={t("registry.accountSearch")}
        maxLength={100}
        value={m.search}
        onChange={(e) => m.setSearch(e.target.value)}
      />
      {limit > 1 && !!available.length && !m.query.isFetching && (
        <div className="page-actions">
          <Button
            variant="secondary"
            onClick={() => {
              for (const row of available) onSelect(row, true);
            }}
          >
            {t("registry.selectPage", { count: available.length })}
          </Button>
        </div>
      )}
      {m.query.isPending ? (
        <LoadingState />
      ) : m.query.isError ? (
        <ErrorState error={m.query.error} onRetry={() => m.query.refetch()} />
      ) : !m.query.data.length ? (
        <EmptyState title={t("registry.noAccounts")} />
      ) : (
        <ul className="ui-plain-list">
          {m.query.data.map((row) => {
            const name = [row.first_name, row.last_name].filter(Boolean).join(" ") || row.username;
            const checked = selected.includes(row.account_id);
            return (
              <RecordRow
                key={row.account_id}
                title={
                  <Checkbox
                    label={name}
                    checked={checked}
                    disabled={!checked && limit > 1 && selected.length >= limit}
                    onChange={(e) => onSelect(row, e.target.checked)}
                  />
                }
              >
                {row.username !== name && <ValueText>{row.username}</ValueText>}
              </RecordRow>
            );
          })}
        </ul>
      )}
      <Pagination
        offset={m.offset}
        pageSize={20}
        count={m.query.data?.length ?? 0}
        pending={m.query.isPending}
        onChange={m.setOffset}
      />
    </div>
  );
}
