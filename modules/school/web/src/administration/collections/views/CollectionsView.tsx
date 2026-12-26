import type { CodeListRead, CollectionRead, InstitutionChoice } from "@bod/api-client";

import {
  CommandForm,
  DatePicker,
  DateText,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  ItemTitle,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  usePagedRows,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";
import { CodeListSearch, ValidityPeriod } from "../components/CodeListSearch";
import { CollectionDetail, collectionStatusKey } from "../components/CollectionDetail";
import { useReportAccess } from "../hooks/useReportAccess";
import { ReportProfiles } from "./ReportProfiles";

// pro vyber sberu, pred zmenou zachovej rozsah skoly.
export function CollectionsView({ institution }: { institution: InstitutionChoice }) {
  const { t } = useTranslation("school");
  const access = useReportAccess();
  const query = usePagedRows((offset) => administrationQueries.collections(institution.id, offset));
  const [detail, setDetail] = useState<CollectionRead | null>(null);
  const [creating, setCreating] = useState(false);
  const [profiles, showProfiles] = useState(false);
  if (access?.write && creating)
    return <CollectionForm institution={institution.id} onClose={() => setCreating(false)} />;
  if (detail) return <CollectionDetail collection={detail} onClose={() => setDetail(null)} />;
  if (profiles)
    return (
      <ReportProfiles
        institution={institution}
        management={{ onClose: () => showProfiles(false), open: setDetail }}
      />
    );
  const rows = query.data ?? [];
  return (
    <Panel stack>
      <PanelHeader
        title={t("admin.collections")}
        description={t("admin.collectionsHint")}
        actions={
          <>
            {access?.write && (
              <NavigationButton size="default" onClick={() => setCreating(true)}>
                {t("admin.addCollection")}
              </NavigationButton>
            )}
            <NavigationButton size="default" onClick={() => showProfiles(true)}>
              {t("report.profiles")}
            </NavigationButton>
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
          {rows.map((row) => (
            <RecordRow
              key={row.id}
              title={row.collection_code}
              open={{ label: t("admin.openCollection"), onClick: () => setDetail(row) }}
              metadata={
                <ValueText
                  emphasis
                  tone={
                    row.status === "invalid"
                      ? "warning"
                      : row.status === "validated"
                        ? "success"
                        : "neutral"
                  }
                >
                  {t(collectionStatusKey(row))}
                </ValueText>
              }
            >
              <DateText value={row.reference_date} />
            </RecordRow>
          ))}
        </ul>
      )}
      {query.isSuccess && <LoadMore {...query.continuation} />}
    </Panel>
  );
}

type Version = Pick<CodeListRead, "id" | "code_list" | "version_label" | "valid_from" | "valid_to">;
const versionLimit = 100;

function validOn(version: Version, day: string) {
  return version.valid_from <= day && day < version.valid_to;
}

function CollectionForm({ institution, onClose }: { institution: string; onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const { t: coreT } = useTranslation();
  const [values, set] = useState({ code: "", day: "" });
  const [chosen, setChosen] = useState<Version[]>([]);
  const invalidDate = chosen.some((row) => !validOn(row, values.day));
  const versions = chosen.map((row) => row.id);
  const caption = (row: Version) =>
    t("admin.codeListCaption", { code: row.code_list, version: row.version_label });
  return (
    <CommandForm
      recoverable
      title={t("admin.addCollection")}
      values={{ ...values, versions }}
      onClose={onClose}
      disabled={!values.code.trim() || !values.day || invalidDate}
      onSubmit={() =>
        actions.createCollection({
          institution_id: institution,
          collection_code: values.code.trim(),
          reference_date: values.day,
          code_list_version_ids: versions,
        })
      }
    >
      <p className="panel-description">{t("admin.manualCollectionHint")}</p>
      <FormGrid layout="filters">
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
      </FormGrid>
      {!!chosen.length && (
        <>
          <ItemTitle>{t("admin.selectedVersions", { count: chosen.length })}</ItemTitle>
          <ul className="ui-plain-list">
            {chosen.map((row) => (
              <RecordRow
                key={row.id}
                title={caption(row)}
                metadata={
                  values.day && !validOn(row, values.day) ? (
                    <ValueText emphasis tone="warning">
                      {t("admin.outOfRange")}
                    </ValueText>
                  ) : undefined
                }
                actions={
                  <NavigationButton
                    size="default"
                    aria-label={coreT("copy.labelValue", {
                      label: coreT("common.remove"),
                      value: caption(row),
                    })}
                    onClick={() => setChosen(chosen.filter((item) => item.id !== row.id))}
                  >
                    {coreT("common.remove")}
                  </NavigationButton>
                }
              >
                <ValidityPeriod version={row} />
              </RecordRow>
            ))}
          </ul>
        </>
      )}
      {!values.day ? (
        <p className="panel-description">{t("admin.chooseDay")}</p>
      ) : (
        invalidDate && <p role="alert">{t("admin.versionDateInvalid")}</p>
      )}
      {chosen.length >= versionLimit && (
        <p role="status">{t("admin.versionLimit", { count: versionLimit })}</p>
      )}
      <CodeListSearch>
        {(row) => {
          const current = chosen.find((item) => item.code_list === row.code_list);
          const selected = current?.id === row.id;
          const outside = !!values.day && !validOn(row, values.day);
          const action = current
            ? t("admin.replaceVersion", { version: current.version_label })
            : t("admin.useVersion");
          return (
            <RecordRow
              key={row.id}
              title={caption(row)}
              metadata={
                outside ? (
                  <ValueText emphasis tone="warning">
                    {t("admin.outOfRange")}
                  </ValueText>
                ) : selected ? (
                  <ValueText emphasis tone="success">
                    {t("admin.versionSelected")}
                  </ValueText>
                ) : undefined
              }
              actions={
                !selected &&
                !outside &&
                !!values.day &&
                (current || chosen.length < versionLimit) && (
                  <NavigationButton
                    size="default"
                    aria-label={coreT("copy.labelValue", { label: action, value: caption(row) })}
                    onClick={() => {
                      const { id, code_list, version_label, valid_from, valid_to } = row;
                      const version = { id, code_list, version_label, valid_from, valid_to };
                      setChosen(
                        current
                          ? chosen.map((item) => (item === current ? version : item))
                          : [...chosen, version],
                      );
                    }}
                  >
                    {action}
                  </NavigationButton>
                )
              }
            >
              <ValidityPeriod version={row} />
            </RecordRow>
          );
        }}
      </CodeListSearch>
    </CommandForm>
  );
}
