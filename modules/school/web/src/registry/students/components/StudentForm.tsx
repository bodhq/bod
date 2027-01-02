import type { RegistryStudentRead } from "@bod/api-client";

import { CommandForm, FormGrid, Input, Textarea, usePermissions, useTranslation } from "@bod/core";
import { useState } from "react";

import { schoolLimits as limits } from "../../../limits";
import { PersonMatches, usePersonMatches } from "../../../people/components/PersonMatches";
import { useRegistryActions } from "../../api";

export function StudentForm({
  row,
  onOpen,
  onClose,
  onSaved,
}: {
  row?: RegistryStudentRead;
  onOpen: (id: string) => void;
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
  const can = usePermissions();
  const model = usePersonMatches(values.first_name, values.last_name, "registry", !row);
  const valid =
    model.ready &&
    !!values.first_name.trim() &&
    !!values.last_name.trim() &&
    (!row || (!!row.revision && !!values.reason.trim()));
  return (
    <CommandForm
      title={t(row ? "registry.correct" : "registry.create")}
      submitLabel={t(
        row ? "registry.correct" : model.selected ? "people.register" : "registry.create",
      )}
      values={{ ...values, selected: model.selected?.person_id }}
      recoverable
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
          : await actions.create(
              model.selected
                ? {
                    person_id: model.selected.person_id,
                    expected_revision: model.selected.revision,
                  }
                : names,
            );
        onSaved(saved);
      }}
    >
      <p>{t("registry.nameHint")}</p>
      <FormGrid>
        <Input
          required
          label={t("registry.firstName")}
          maxLength={row ? limits.correctFirst : limits.createFirst}
          value={values.first_name}
          onChange={(e) => set({ ...values, first_name: e.target.value })}
        />
        <Input
          required
          label={t("registry.lastName")}
          maxLength={row ? limits.correctLast : limits.createLast}
          value={values.last_name}
          onChange={(e) => set({ ...values, last_name: e.target.value })}
        />
      </FormGrid>
      {!row && (
        <PersonMatches
          model={model}
          register
          open={(item) => {
            if (item.registry_student_id) onOpen(item.registry_student_id);
          }}
          canRegister={can("school.manage")}
        />
      )}
      {row && (
        <Textarea
          required
          label={t("registry.reason")}
          maxLength={limits.nameReason}
          value={values.reason}
          onChange={(e) => set({ ...values, reason: e.target.value })}
        />
      )}
    </CommandForm>
  );
}
