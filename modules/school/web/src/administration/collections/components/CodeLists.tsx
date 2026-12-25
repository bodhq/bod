import type { CodeListRead } from "@bod/api-client";

import {
  addDays,
  CommandForm,
  clampPageOffset,
  DateRangePicker,
  Input,
  MoreRows,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  Textarea,
  TextContent,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useSchoolAdministrationActions } from "../../api";
import { useReportAccess } from "../hooks/useReportAccess";
import { CodeListSearch, ValidityPeriod, validCodeListCode } from "./CodeListSearch";

export function CodeLists() {
  const { t } = useTranslation("school");
  const access = useReportAccess();
  const [code, setCode] = useState("");
  const [form, setForm] = useState(false);
  const [detail, setDetail] = useState<CodeListRead | null>(null);
  const [offset, setOffset] = useState(0);
  if (access?.write && form)
    return <CodeListForm initialCode={code} onClose={() => setForm(false)} />;
  const rows = detail?.entries ?? [];
  const start = clampPageOffset(offset, rows.length, 30);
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
            access?.write && (
              <NavigationButton size="default" onClick={() => setForm(true)}>
                {t("admin.addCodeList")}
              </NavigationButton>
            )
          )
        }
      />
      {detail ? (
        <>
          <TextContent>{detail.source_reference}</TextContent>
          <ValidityPeriod version={detail} />
          <ul className="ui-plain-list">
            {detail.entries.slice(0, start + 30).map((entry) => (
              <RecordRow key={entry.code} title={entry.label}>
                <TextContent>{entry.code}</TextContent>
              </RecordRow>
            ))}
          </ul>
        </>
      ) : (
        <CodeListSearch initialCode={code} onChange={setCode}>
          {(row) => (
            <RecordRow
              key={row.id}
              title={row.version_label}
              open={{ label: t("admin.showEntries"), onClick: () => setDetail(row) }}
            >
              <ValidityPeriod version={row} />
            </RecordRow>
          )}
        </CodeListSearch>
      )}
      <MoreRows offset={start} pageSize={30} total={rows.length} onChange={setOffset} />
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
        !validCodeListCode(values.code) ||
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
        error={!!values.code && !validCodeListCode(values.code) && t("admin.invalidCodeList")}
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
