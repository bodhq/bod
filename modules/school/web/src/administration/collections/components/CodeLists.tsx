import type { CodeListRead } from "@bod/api-client";

import {
  addDays,
  Button,
  CommandForm,
  DateRangePicker,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  Textarea,
  TextContent,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";

export function CodeLists() {
  const { t } = useTranslation("school");
  const [search, setSearch] = useState("");
  const [code, setCode] = useState("");
  const [form, setForm] = useState(false);
  const [detail, setDetail] = useState<CodeListRead | null>(null);
  const [offset, setOffset] = useState(0);
  const query = useQuery(administrationQueries.codeLists(code));
  if (form) return <CodeListForm initialCode={code} onClose={() => setForm(false)} />;
  const rows = detail?.entries ?? query.data ?? [];
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 30) * 30));
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={detail ? `${detail.code_list}: ${detail.version_label}` : t("admin.codeLists")}
        description={t("admin.codeListsHint")}
        actions={
          detail ? (
            <NavigationButton
              size="default"
              onClick={() => {
                setDetail(null);
                setOffset(0);
              }}
            >
              {t("admin.back")}
            </NavigationButton>
          ) : (
            <Button onClick={() => setForm(true)}>{t("admin.addCodeList")}</Button>
          )
        }
      />
      {detail ? (
        <>
          <TextContent>{detail.source_reference}</TextContent>
          <p>
            <DateText value={detail.valid_from} />
            {" – "}
            <DateText value={addDays(detail.valid_to, -1)} />
          </p>
          <ul className="ui-plain-list">
            {detail.entries.slice(start, start + 30).map((entry) => (
              <RecordRow key={entry.code} title={entry.label}>
                <TextContent>{entry.code}</TextContent>
              </RecordRow>
            ))}
          </ul>
        </>
      ) : (
        <>
          <form
            className="ui-stack"
            onSubmit={(event) => {
              event.preventDefault();
              setCode(search.trim());
              setOffset(0);
            }}
          >
            <Input
              required
              label={t("admin.codeListCode")}
              maxLength={100}
              pattern="[a-zA-Z0-9_-]+"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="page-actions">
              <Button type="submit" variant="secondary" disabled={!search.trim()}>
                {t("admin.findVersions")}
              </Button>
            </div>
          </form>
          {!code ? (
            <EmptyState title={t("admin.chooseCodeList")} />
          ) : query.isPending ? (
            <LoadingState />
          ) : query.error ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : !query.data?.length ? (
            <EmptyState title={t("admin.noCodeLists")} />
          ) : (
            <ul className="ui-plain-list">
              {query.data.slice(start, start + 30).map((row) => (
                <RecordRow
                  key={row.id}
                  title={row.version_label}
                  actions={
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setDetail(row);
                        setOffset(0);
                      }}
                    >
                      {t("admin.showEntries")}
                    </Button>
                  }
                >
                  <p>
                    <DateText value={row.valid_from} />
                    {" – "}
                    <DateText value={addDays(row.valid_to, -1)} />
                  </p>
                </RecordRow>
              ))}
            </ul>
          )}
        </>
      )}
      <Pagination
        offset={start}
        pageSize={30}
        count={rows.slice(start, start + 30).length}
        total={rows.length}
        onChange={setOffset}
      />
    </Panel>
  );
}

function CodeListForm({ initialCode, onClose }: { initialCode: string; onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [values, set] = useState({
    code: initialCode,
    version: "",
    source: "",
    from: "",
    to: "",
    entries: "",
  });
  const entries = values.entries
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => {
      const split = line.indexOf("\t");
      return {
        code: split < 0 ? "" : line.slice(0, split).trim(),
        label: split < 0 ? "" : line.slice(split + 1).trim(),
      };
    });
  const invalidEntries =
    !entries.length ||
    entries.length > 5000 ||
    entries.some(
      (row) => !row.code || !row.label || row.code.length > 100 || row.label.length > 500,
    ) ||
    new Set(entries.map((row) => row.code)).size !== entries.length;
  return (
    <CommandForm
      recoverable
      title={t("admin.addCodeList")}
      values={values}
      onClose={onClose}
      disabled={
        !/^[a-zA-Z0-9_-]+$/.test(values.code) ||
        !values.version.trim() ||
        !values.source.trim() ||
        !values.from ||
        !values.to ||
        values.to < values.from ||
        invalidEntries
      }
      onSubmit={() =>
        actions.createCodeList({
          code_list: values.code,
          version_label: values.version.trim(),
          source_reference: values.source.trim(),
          valid_from: values.from,
          valid_to: addDays(values.to, 1),
          entries,
        })
      }
    >
      <p>{t("admin.codeListsHint")}</p>
      <Input
        required
        maxLength={100}
        label={t("admin.codeListCode")}
        value={values.code}
        onChange={(event) => set({ ...values, code: event.target.value })}
      />
      <Input
        required
        maxLength={100}
        label={t("admin.version")}
        value={values.version}
        onChange={(event) => set({ ...values, version: event.target.value })}
      />
      <Textarea
        required
        maxLength={1000}
        label={t("admin.source")}
        value={values.source}
        onChange={(event) => set({ ...values, source: event.target.value })}
      />
      <DateRangePicker
        label={t("admin.period")}
        value={{ from: values.from, to: values.to }}
        onChange={(range) => set({ ...values, ...range })}
      />
      <Textarea
        required
        label={t("admin.entries")}
        description={t("admin.entriesHint")}
        value={values.entries}
        onChange={(event) => set({ ...values, entries: event.target.value })}
      />
      {!!values.entries && invalidEntries && <p role="alert">{t("admin.entriesInvalid")}</p>}
    </CommandForm>
  );
}
