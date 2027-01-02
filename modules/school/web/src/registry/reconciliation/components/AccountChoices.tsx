import type { StudentAccount } from "@bod/api-client";

import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  RecordRow,
  Stack,
  useTranslation,
  ValueText,
} from "@bod/core";

import { schoolLimits as limits } from "../../../limits";
import { useRegistryAccounts } from "../hooks/useRegistryAccounts";

// pro volbu postupu s uctem, odlis existujici ucet od noveho.
export function AccountChoices({
  selected,
  onSelect,
  limit = limits.reconcileAccounts,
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
    <Stack>
      <Input
        type="search"
        label={t("registry.accountSearch")}
        maxLength={limits.accountSearch}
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
      <LoadMore {...m.query.continuation} />
    </Stack>
  );
}
