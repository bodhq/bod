import type { useStudentImport } from "../hooks/useStudentImport";

import {
  Button,
  ChoiceGroup,
  DetailList,
  DetailSection,
  ErrorState,
  Input,
  Select,
  Textarea,
  useTranslation,
} from "@bod/core";
import { Download } from "lucide-react";

import { importFields, importKinds, separators, templateFields } from "../model";

export function ImportData({ model: m }: { model: ReturnType<typeof useStudentImport> }) {
  const { t } = useTranslation("school");
  function downloadTemplate() {
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", templateFields(m.kind).join(separators[m.delimiter]), "\r\n"], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${m.kind}-import.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return (
    <>
      <p>{t(m.kind === "person" ? "import.recordsHint" : "import.description")}</p>
      {m.kind !== "person" && (
        <ChoiceGroup
          label={t("import.type")}
          options={importKinds.map((value) => ({ value, label: t(`import.type.${value}`) }))}
          value={m.kind}
          onChange={(kind) => {
            m.setKind(kind);
            m.setColumns({});
          }}
          disabled={m.pending}
        />
      )}
      <Input
        label={t("import.source")}
        description={t("import.sourceHint")}
        value={m.source}
        maxLength={100}
        required
        onChange={(event) => m.setSource(event.target.value)}
        disabled={m.pending}
      />
      <ChoiceGroup
        label={t("import.delimiter")}
        options={(["semicolon", "comma", "tab"] as const).map((value) => ({
          value,
          label: t(`import.delimiter.${value}`),
        }))}
        value={m.delimiter}
        onChange={(value) => {
          m.setDelimiter(value);
          m.setColumns({});
        }}
        disabled={m.pending}
      />
      <div>
        <Button variant="secondary" onClick={downloadTemplate}>
          <Download size={16} aria-hidden="true" />
          {t("import.template")}
        </Button>
      </div>
      <Input
        type="file"
        label={t("import.file")}
        accept=".csv,.tsv,text/csv,text/tab-separated-values"
        disabled={m.pending}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          if (selected) m.file.mutate(selected);
        }}
      />
      {m.file.error && <ErrorState error={m.file.error} />}
      <Textarea
        label={t("import.data")}
        description={t("import.dataHint")}
        value={m.text}
        onChange={(event) => {
          m.setText(event.target.value);
          m.setColumns({});
          m.file.reset();
        }}
        rows={5}
        maxLength={4 * 1024 * 1024}
        disabled={m.pending}
      />
      {m.text.trim() && !m.headers.length && <ErrorState message={t("import.headerError")} />}
      {!!m.headers.length && (
        <DetailSection title={t("import.mapping")}>
          <p>{t("import.mappingHint")}</p>
          <div className="ui-form-grid">
            {m.headers.map((header) => (
              <Select
                key={header}
                label={header}
                value={Object.entries(m.mapping).find(([, column]) => column === header)?.[0] ?? ""}
                disabled={m.pending}
                onValueChange={(field) =>
                  m.setColumns((previous) => {
                    const next = { ...previous };
                    for (const target of importFields[m.kind]) {
                      if (m.mapping[target] === header) next[target] = "";
                    }
                    if (field) next[field] = header;
                    return next;
                  })
                }
              >
                <option value="">{t("import.unmapped")}</option>
                {importFields[m.kind].map((field) => (
                  <option key={field} value={field}>
                    {t(`import.field.${field}`)}
                  </option>
                ))}
              </Select>
            ))}
          </div>
        </DetailSection>
      )}
      {m.kind === "person" && !m.mapping.class_name && m.named?.error && (
        <ErrorState
          title={t("import.checkMapping")}
          message={t(m.named.error, { row: m.named.row ?? "" })}
        />
      )}
      {(m.kind === "student" || m.kind === "person") && (
        <>
          {m.classes.error ? (
            <ErrorState error={m.classes.error} onRetry={() => m.classes.refetch()} />
          ) : m.mapping.class_name ? (
            <>
              {m.named?.error && (
                <ErrorState
                  title={t("import.checkMapping")}
                  message={t(m.named.error, { row: m.named.row ?? "" })}
                />
              )}
              {m.named?.rows && (
                <div role="status">
                  <DetailList
                    items={[
                      { key: "rows", label: t("import.rows"), value: String(m.named.rows.length) },
                      {
                        key: "classes",
                        label: t("import.matchedClasses"),
                        value: String(m.named.counts.size),
                      },
                    ]}
                  />
                  <p>{t("import.classByName")}</p>
                </div>
              )}
            </>
          ) : !m.mapping.class_id ? (
            <Select
              label={t("import.defaultClass")}
              description={t(m.kind === "person" ? "import.recordClass" : "import.classHint")}
              value={m.classId}
              onValueChange={m.setClassId}
              disabled={m.pending || m.classes.isPending}
            >
              <option value="">{t("import.noClass")}</option>
              {m.availableClasses.map((row) => (
                <option key={String(row.id)} value={String(row.id)}>
                  {String(row.name)}
                </option>
              ))}
            </Select>
          ) : null}
          {!m.mapping.class_id && !m.mapping.class_name && m.classId && (
            <p>{t("import.classDates")}</p>
          )}
        </>
      )}
      {m.kind === "parent_link" && <p>{t("import.parentHint")}</p>}
    </>
  );
}
