import type { CollectionRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  CommandForm,
  DatePicker,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";
import { CollectionDetail, collectionStatusKey } from "../components/CollectionDetail";
import { ReportProfiles } from "./ReportProfiles";

export function CollectionsView({ institution }: { institution: string }) {
  const { t } = useTranslation("school");
  const query = useQuery(administrationQueries.collections(institution));
  const [detail, setDetail] = useState<CollectionRead | null>(null);
  const [creating, setCreating] = useState(false);
  const [profiles, showProfiles] = useState(false);
  const [offset, setOffset] = useState(0);
  if (creating)
    return <CollectionForm institution={institution} onClose={() => setCreating(false)} />;
  if (detail) return <CollectionDetail collection={detail} onClose={() => setDetail(null)} />;
  if (profiles)
    return (
      <ReportProfiles
        institution={institution}
        onClose={() => showProfiles(false)}
        open={setDetail}
      />
    );
  const rows = query.data ?? [];
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 30) * 30));
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("admin.collections")}
        description={t("admin.collectionsHint")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setCreating(true)}>
              {t("admin.addCollection")}
            </Button>
            <Button onClick={() => showProfiles(true)}>{t("report.profiles")}</Button>
          </>
        }
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("admin.noCollections")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(start, start + 30).map((row) => (
            <li key={row.id} className="ui-stack">
              <div className="page-actions">
                <Button variant="secondary" onClick={() => setDetail(row)}>
                  {row.collection_code}
                </Button>
                <DateText value={row.reference_date} />
              </div>
              <p>{t(collectionStatusKey(row))}</p>
            </li>
          ))}
        </ul>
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

function CollectionForm({ institution, onClose }: { institution: string; onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const { t: coreT } = useTranslation();
  const [values, set] = useState({ code: "", day: "", versions: [] as string[] });
  const [search, setSearch] = useState("");
  const [code, setCode] = useState("");
  const [chosen, setChosen] = useState<
    Record<string, { code: string; label: string; from: string; to: string }>
  >({});
  const query = useQuery(administrationQueries.codeLists(code));
  const invalidDate = values.versions.some(
    (id) => !chosen[id] || chosen[id].from > values.day || chosen[id].to <= values.day,
  );
  return (
    <CommandForm
      recoverable
      title={t("admin.addCollection")}
      values={values}
      onClose={onClose}
      disabled={!values.code.trim() || !values.day || invalidDate}
      onSubmit={() =>
        actions.createCollection({
          institution_id: institution,
          collection_code: values.code.trim(),
          reference_date: values.day,
          code_list_version_ids: values.versions,
        })
      }
    >
      <p>{t("admin.collectionsHint")}</p>
      <Input
        required
        maxLength={100}
        label={t("admin.collectionCode")}
        value={values.code}
        onChange={(event) => set({ ...values, code: event.target.value })}
      />
      <DatePicker
        required
        label={t("admin.referenceDate")}
        value={values.day}
        onChange={(day) => set({ ...values, day })}
      />
      <Input
        maxLength={100}
        label={t("admin.codeListCode")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="page-actions">
        <Button
          variant="secondary"
          disabled={!/^[a-zA-Z0-9_-]+$/.test(search.trim())}
          onClick={() => setCode(search.trim())}
        >
          {t("admin.findVersions")}
        </Button>
      </div>
      {query.isFetching && <LoadingState />}
      {query.error && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      {code && !query.isPending && !query.error && !query.data?.length && (
        <EmptyState title={t("admin.noCodeLists")} />
      )}
      {(query.data ?? []).map((row) => (
        <Checkbox
          key={row.id}
          label={t("admin.codeListCaption", { code: row.code_list, version: row.version_label })}
          checked={values.versions.includes(row.id)}
          disabled={
            !values.day ||
            row.valid_from > values.day ||
            row.valid_to <= values.day ||
            (!values.versions.includes(row.id) && values.versions.length >= 100)
          }
          onChange={(event) => {
            if (event.target.checked) {
              setChosen({
                ...chosen,
                [row.id]: {
                  code: row.code_list,
                  label: row.version_label,
                  from: row.valid_from,
                  to: row.valid_to,
                },
              });
              set({
                ...values,
                versions: [
                  ...values.versions.filter((id) => chosen[id]?.code !== row.code_list),
                  row.id,
                ],
              });
            } else set({ ...values, versions: values.versions.filter((id) => id !== row.id) });
          }}
        />
      ))}
      {!!values.versions.length && (
        <>
          <p>{t("admin.selectedVersions")}</p>
          <ul className="ui-plain-list">
            {values.versions.map((id) => (
              <li key={id}>
                <Checkbox
                  label={
                    chosen[id]
                      ? t("admin.codeCaption", {
                          code: chosen[id].code,
                          label: chosen[id].label,
                        })
                      : coreT("common.notAvailable")
                  }
                  checked
                  onChange={() =>
                    set({ ...values, versions: values.versions.filter((value) => value !== id) })
                  }
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {invalidDate && <p role="alert">{t("admin.versionDateInvalid")}</p>}
    </CommandForm>
  );
}
