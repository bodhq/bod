import type { CodeListRead } from "@bod/api-client";
import type { ReactNode } from "react";

import {
  addDays,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  usePagedRows,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { administrationQueries, codeListPageSize } from "../../api";

export function validCodeListCode(code: string) {
  return /^[a-zA-Z0-9_-]{1,100}$/.test(code);
}

// pro platnost zaznamu, otevreny konec nenahrazuj dnesnim datem.
export function ValidityPeriod({
  version,
}: {
  version: Pick<CodeListRead, "valid_from" | "valid_to">;
}) {
  return (
    <p>
      <DateText value={version.valid_from} />
      {" – "}
      <DateText value={addDays(version.valid_to, -1)} />
    </p>
  );
}

// pro hledani v ciselniku, ukladej kod a zobraz jeho vyznam.
export function CodeListSearch({
  initialCode = "",
  onChange,
  children,
}: {
  initialCode?: string;
  onChange?: (code: string) => void;
  children: (version: CodeListRead) => ReactNode;
}) {
  const { t } = useTranslation("school");
  const [search, setSearch] = useState(initialCode);
  const [code, submit] = useState(initialCode);
  const candidate = search.trim();
  const valid = validCodeListCode(candidate);
  const versions = usePagedRows(
    (offset) => administrationQueries.codeLists(code, offset),
    codeListPageSize,
  );
  const find = () => {
    if (!valid) return;
    if (code === candidate) void versions.refetch();
    else submit(candidate);
  };
  return (
    <>
      <Input
        type="search"
        label={t("admin.codeListCode")}
        maxLength={100}
        value={search}
        error={!!candidate && !valid && t("admin.invalidCodeList")}
        onChange={(event) => {
          const value = event.target.value;
          setSearch(value);
          if (value.trim() !== code) submit("");
          onChange?.(validCodeListCode(value.trim()) ? value.trim() : "");
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          find();
        }}
      />
      <div className="page-actions">
        <NavigationButton size="default" disabled={!valid || versions.isFetching} onClick={find}>
          {t("admin.findVersions")}
        </NavigationButton>
      </div>
      {code &&
        (versions.isError ? (
          <ErrorState error={versions.error} onRetry={versions.refetch} />
        ) : versions.isPending ? (
          <LoadingState />
        ) : !versions.data?.length ? (
          <EmptyState title={t("admin.noCodeLists")} />
        ) : (
          <>
            <ul className="ui-plain-list">{versions.data.map(children)}</ul>
            <LoadMore {...versions.continuation} />
          </>
        ))}
    </>
  );
}
