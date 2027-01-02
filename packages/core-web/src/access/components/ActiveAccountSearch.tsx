import { zUserDirectoryApiV1AdminUserDirectoryGetQuery } from "@bod/api-client/zod.gen";
import { useState } from "react";

import { usePagedRows } from "../../api/hooks/usePageSeries";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useTranslation } from "../../i18n/runtime";
import { requireValue } from "../../records/require-value";
import { Button } from "../../ui/actions/Button";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { Stack } from "../../ui/layout/Flow";
import { RecordRow } from "../../ui/layout/RecordRow";
import { LoadMore } from "../../ui/navigation/LoadMore";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { activeAccountChoices } from "../api";

export type AccountChoice = { id: string; name: string; username: string };

// pro hledani aktivnich uctu, pro evidovane osoby pouzij vyber agendy.
export function ActiveAccountSearch({
  label,
  action,
  empty,
  include,
  onSelect,
}: {
  label: string;
  action: string;
  empty: string;
  include?: (row: AccountChoice) => boolean;
  onSelect: (row: AccountChoice) => void;
}) {
  const { t } = useTranslation();
  const can = usePermissions();
  const allowed = can("users.manage");
  const [input, setInput] = useState("");
  const [search, find] = useState("");
  const query = usePagedRows((offset) => activeAccountChoices(allowed ? search : "", offset));
  if (!allowed) return <p role="status">{t("records.pickerUnavailable", { label })}</p>;
  const candidates = query.data?.filter((row) => !include || include(row)) ?? [];
  function submit() {
    if (!input.trim() || query.isFetching) return;
    if (input.trim() === search) void query.refetch();
    else find(input.trim());
  }
  return (
    <Stack>
      <Input
        type="search"
        maxLength={requireValue(
          zUserDirectoryApiV1AdminUserDirectoryGetQuery.shape.search.unwrap().unwrap().maxLength,
        )}
        label={label}
        placeholder={t("access.searchPlaceholder")}
        value={input}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
        onChange={(event) => {
          setInput(event.target.value);
          if (event.target.value.trim() !== search) find("");
        }}
      />
      <div className="page-actions">
        <Button variant="secondary" disabled={!input.trim() || query.isFetching} onClick={submit}>
          {t("access.findAccounts")}
        </Button>
      </div>
      {search &&
        (query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : query.isPending ? (
          <LoadingState />
        ) : (
          <>
            {!candidates.length && !query.continuation.hasMore && <EmptyState title={empty} />}
            <ul className="ui-plain-list">
              {candidates.map((account) => (
                <RecordRow
                  key={account.id}
                  title={account.name}
                  actions={
                    <NavigationButton size="default" onClick={() => onSelect(account)}>
                      {action}
                    </NavigationButton>
                  }
                >
                  {account.username !== account.name && <p>{account.username}</p>}
                </RecordRow>
              ))}
            </ul>
            <LoadMore {...query.continuation} />
          </>
        ))}
    </Stack>
  );
}
