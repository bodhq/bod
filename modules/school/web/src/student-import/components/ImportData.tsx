import type { useStudentImport } from "../hooks/useStudentImport";

import {
  Button,
  ChoiceGroup,
  DetailList,
  DetailSection,
  ErrorState,
  FileInput,
  FormGrid,
  Input,
  PanelToolbar,
  Select,
  Textarea,
  useTranslation,
} from "@bod/core";
import { Download, Upload } from "lucide-react";
import { type ReactNode, useRef } from "react";

import { gradeCategory } from "../../groups/grade-category";
import { schoolLimits as limits } from "../../limits";
import { genders } from "../class-names";
import { importKinds, recordKinds, separators, templateFields } from "../model";

export function ImportData({
  model: m,
  selector,
}: {
  model: ReturnType<typeof useStudentImport>;
  selector?: ReactNode;
}) {
  const { t } = useTranslation("school");
  const picker = useRef<HTMLInputElement>(null);
  function downloadTemplate() {
    const url = URL.createObjectURL(
      new Blob(
        ["\uFEFF", templateFields(m.kind, m.registry).join(separators[m.delimiter]), "\r\n"],
        {
          type: "text/csv;charset=utf-8",
        },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${m.kind}-import.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return (
    <>
      <p>{t(m.registry ? "import.recordsHint" : "import.description")}</p>
      <ChoiceGroup
        label={t("import.type")}
        options={(m.registry ? recordKinds : importKinds).map((value) => ({
          value,
          label: t(value === "person" ? "import.type.student" : `import.type.${value}`),
        }))}
        value={m.kind}
        onChange={m.setKind}
        disabled={m.pending}
      />
      <PanelToolbar compact>
        <Button variant="secondary" disabled={m.pending} onClick={() => picker.current?.click()}>
          <Upload size={16} aria-hidden="true" />
          {t("import.file")}
        </Button>
        <Button variant="secondary" onClick={downloadTemplate}>
          <Download size={16} aria-hidden="true" />
          {t("import.template")}
        </Button>
      </PanelToolbar>
      <FileInput
        ref={picker}
        accept=".csv,.tsv,text/csv,text/tab-separated-values"
        disabled={m.pending}
        onFiles={([file]) => {
          if (file) m.file.mutate(file);
        }}
      />
      {m.file.isError ? (
        <ErrorState
          title={t("import.failedFile", { name: m.file.variables?.name ?? "" })}
          error={m.file.error}
          action={
            m.text.trim() ? (
              <Button variant="secondary" onClick={() => m.file.reset()}>
                {t("import.keepText")}
              </Button>
            ) : undefined
          }
        />
      ) : m.fileName && !m.file.isPending ? (
        <p role="status">{t("import.loadedFile", { name: m.fileName })}</p>
      ) : null}
      <Textarea
        label={t("import.data")}
        description={m.file.isError && m.text ? t("import.previousData") : t("import.dataHint")}
        value={m.text}
        onChange={(event) => m.setText(event.target.value)}
        error={m.text.trim() && !m.headers.length ? t("import.headerError") : undefined}
        rows={4}
        maxLength={limits.csvContent}
        disabled={m.pending}
      />
      <FormGrid>
        <Input
          label={t("import.source")}
          description={t("import.sourceHint")}
          error={!m.source.trim() ? t("import.sourceMissing") : undefined}
          value={m.source}
          maxLength={limits.csvSource}
          required
          onChange={(event) => m.setSource(event.target.value)}
          disabled={m.pending}
        />
        <ChoiceGroup
          showLabel
          label={t("import.delimiter")}
          options={(["semicolon", "comma", "tab"] as const).map((value) => ({
            value,
            label: t(`import.delimiter.${value}`),
          }))}
          value={m.delimiter}
          onChange={m.setDelimiter}
          disabled={m.pending}
        />
      </FormGrid>
      {m.mapping.gender && <p>{t("import.genderHint", { values: genders.join(", ") })}</p>}
      {(m.kind === "student" || m.kind === "person") &&
        (selector || m.classes.error || (!m.mapping.class_id && !m.mapping.class_name)) && (
          <>
            <FormGrid as="fieldset" disabled={m.pending}>
              {selector}
              {m.classes.error ? (
                <ErrorState error={m.classes.error} onRetry={() => m.classes.refetch()} />
              ) : !m.mapping.class_id && !m.mapping.class_name ? (
                <Select
                  key={m.classUnavailable ? "unavailable" : "available"}
                  label={t("import.defaultClass")}
                  description={
                    m.classUnavailable
                      ? undefined
                      : t(m.kind === "person" ? "import.recordClass" : "import.classHint")
                  }
                  value={m.classUnavailable ? "unavailable" : m.classId}
                  error={m.classUnavailable ? t("import.classUnavailable") : undefined}
                  onValueChange={m.setClassId}
                  disabled={m.pending || m.classes.isPending}
                >
                  {m.classUnavailable && (
                    <option value="unavailable" disabled>
                      {t("import.chooseClass")}
                    </option>
                  )}
                  <option value="">{t("import.noClass")}</option>
                  {m.availableClasses.map((row) => (
                    <option
                      data-category={gradeCategory(row)}
                      key={String(row.id)}
                      value={String(row.id)}
                    >
                      {String(row.name)}
                    </option>
                  ))}
                </Select>
              ) : null}
            </FormGrid>
            {m.classId && <p>{t("import.classDates")}</p>}
          </>
        )}
      {!!m.headers.length && (
        <DetailSection title={t("import.mapping")}>
          <p role="status">
            {t("import.mappingCount", {
              mapped: Object.keys(m.mapping).length,
              total: m.headers.length,
            })}
          </p>
          <p>{t("import.mappingHint")}</p>
          {!!m.removed.length && (
            <p role="status">{t("import.removedColumns", { columns: m.removed.join(", ") })}</p>
          )}
          <FormGrid>
            {m.headers.map((header) => (
              <Select
                key={header}
                label={header}
                value={Object.entries(m.mapping).find(([, column]) => column === header)?.[0] ?? ""}
                disabled={m.pending}
                onValueChange={(field) => m.assignColumn(header, field)}
              >
                <option value="">{t("import.unmapped")}</option>
                {m.fields.map((field) => (
                  <option key={field} value={field}>
                    {t(`import.field.${field}`)}
                  </option>
                ))}
              </Select>
            ))}
          </FormGrid>
        </DetailSection>
      )}
      {m.named?.error && (
        <ErrorState
          title={t("import.checkMapping")}
          message={t(m.named.error, { row: m.named.row ?? "" })}
        />
      )}
      {m.mapping.class_name && m.named?.rows && (
        <div role="status">
          <DetailList
            items={[
              {
                key: "rows",
                label: t("import.rows"),
                value: String(m.registry ? m.named.people.length : m.named.rows.length),
              },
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
      {m.kind === "parent_link" && <p>{t("import.parentHint")}</p>}
    </>
  );
}
