import type { RegistryStudentRead } from "@bod/api-client";

import {
  Button,
  CommandForm,
  DetailSection,
  Input,
  RecordRow,
  searchText,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { PersonCode } from "../../../people/components/PersonCode";
import { useRegistryActions } from "../../api";
import { studentAccountLabel } from "../identity";
export function StudentForm({
  row,
  existing,
  onOpen,
  onClose,
  onSaved,
}: {
  row?: RegistryStudentRead;
  existing: RegistryStudentRead[];
  onOpen: (student: RegistryStudentRead) => void;
  onClose: () => void;
  onSaved: (row: RegistryStudentRead) => void;
}) {
  const { t } = useTranslation("school");
  const actions = useRegistryActions();
  const [values, set] = useState({
    first_name: row?.first_name ?? "",
    last_name: row?.last_name ?? "",
    reason: "",
  });
  const first = searchText(values.first_name.trim());
  const last = searchText(values.last_name.trim());
  const matches =
    !row && first && last
      ? existing.filter(
          (item) => searchText(item.first_name) === first && searchText(item.last_name) === last,
        )
      : [];
  const valid =
    !!values.first_name.trim() &&
    !!values.last_name.trim() &&
    (!row || (!!row.revision && !!values.reason.trim()));
  return (
    <CommandForm
      title={t(row ? "registry.correct" : "registry.create")}
      submitLabel={t(row ? "registry.correct" : "registry.create")}
      values={values}
      disabled={!valid}
      onClose={onClose}
      onSubmit={async () => {
        const names = { first_name: values.first_name.trim(), last_name: values.last_name.trim() };
        const saved = row
          ? await actions.correct(row.id, {
              ...names,
              reason: values.reason.trim(),
              expected_revision: row.revision ?? "",
            })
          : await actions.create(names);
        onSaved(saved);
      }}
    >
      <p>{t("registry.nameHint")}</p>
      <div className="ui-form-grid">
        <Input
          required
          label={t("registry.firstName")}
          maxLength={150}
          value={values.first_name}
          onChange={(e) => set({ ...values, first_name: e.target.value })}
        />
        <Input
          required
          label={t("registry.lastName")}
          maxLength={150}
          value={values.last_name}
          onChange={(e) => set({ ...values, last_name: e.target.value })}
        />
      </div>
      {!!matches.length && (
        <DetailSection title={t("registry.matchesFound")}>
          <p>{t("registry.verifyNames")}</p>
          <ul className="ui-plain-list">
            {matches.map((item) => (
              <RecordRow
                key={item.id}
                title={[item.first_name, item.last_name].join(" ")}
                actions={
                  <Button variant="secondary" onClick={() => onOpen(item)}>
                    {t("registry.open")}
                  </Button>
                }
              >
                {item.record_code && <PersonCode code={item.record_code} />}
                <p>{t(studentAccountLabel(item))}</p>
              </RecordRow>
            ))}
          </ul>
        </DetailSection>
      )}
      {row && (
        <Textarea
          required
          label={t("registry.reason")}
          maxLength={1000}
          value={values.reason}
          onChange={(e) => set({ ...values, reason: e.target.value })}
        />
      )}
    </CommandForm>
  );
}
