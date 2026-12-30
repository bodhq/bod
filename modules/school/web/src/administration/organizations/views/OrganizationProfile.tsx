import type { InstitutionRead, OrganizationRead } from "@bod/api-client";

import {
  Button,
  CommandForm,
  DetailList,
  FormGrid,
  Input,
  Panel,
  PanelHeader,
  PanelToolbar,
  SupportingText,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useSchoolAdministrationActions } from "../../api";

export function OrganizationProfile({
  organization,
  institution,
  onCreate,
}: {
  organization: OrganizationRead;
  institution?: InstitutionRead;
  onCreate: () => void;
}) {
  const { t } = useTranslation("school");
  const [editing, setEditing] = useState<"organization" | "institution" | "newInstitution" | null>(
    null,
  );
  return (
    <>
      <Panel stack="compact">
        <PanelHeader
          variant="page"
          eyebrow={t("admin.organization")}
          title={organization.name}
          description={t("admin.profileHint")}
        />
        <PanelToolbar>
          <Button variant="secondary" onClick={() => setEditing("organization")}>
            {t("admin.editOrganization")}
          </Button>
          <Button variant="secondary" onClick={onCreate}>
            {t("admin.addOrganization")}
          </Button>
        </PanelToolbar>
        <DetailList
          layout="summary"
          items={[
            { key: "redIzo", label: t("admin.redIzo"), value: organization.red_izo },
            { key: "founder", label: t("admin.founder"), value: organization.founder },
          ]}
        />
      </Panel>
      <Panel stack="compact">
        <PanelHeader
          variant="title"
          eyebrow={t("admin.institution")}
          title={institution?.name ?? t("admin.noInstitutions")}
        />
        <PanelToolbar>
          {institution && (
            <Button variant="secondary" onClick={() => setEditing("institution")}>
              {t("admin.editInstitution")}
            </Button>
          )}
          <Button onClick={() => setEditing("newInstitution")}>{t("admin.addInstitution")}</Button>
        </PanelToolbar>
        {institution && (
          <DetailList
            layout="summary"
            items={[
              { key: "izo", label: t("admin.izo"), value: institution.izo },
              { key: "kind", label: t("admin.institutionKind"), value: institution.kind },
              {
                key: "activities",
                label: t("admin.activityCodes"),
                value: institution.activity_codes.join(", ") || t("admin.none"),
              },
            ]}
          />
        )}
      </Panel>
      {editing === "organization" && (
        <OrganizationForm organization={organization} onClose={() => setEditing(null)} />
      )}
      {(editing === "institution" || editing === "newInstitution") && (
        <InstitutionForm
          organization={organization.id}
          institution={editing === "institution" ? institution : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

// pro udaje organizace, pro instituci pouzij InstitutionForm.
export function OrganizationForm({
  organization,
  onClose,
}: {
  organization?: OrganizationRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [values, set] = useState({
    name: organization?.name ?? "",
    red_izo: organization?.red_izo ?? "",
    founder: organization?.founder ?? "",
    reason: "",
  });
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t(organization ? "admin.editOrganization" : "admin.addOrganization")}
      values={values}
      onClose={onClose}
      disabled={
        !values.name.trim() ||
        !/^\d{9}$/.test(values.red_izo) ||
        !values.founder.trim() ||
        (!!organization && !values.reason.trim())
      }
      onSubmit={() => {
        const body = {
          name: values.name.trim(),
          red_izo: values.red_izo,
          founder: values.founder.trim(),
        };
        return organization
          ? actions.updateOrganization(organization.id, {
              ...body,
              expected_revision: organization.revision,
              reason: values.reason.trim(),
            })
          : actions.createOrganization(body);
      }}
    >
      <SupportingText>{t("admin.profileHint")}</SupportingText>
      <Input
        required
        maxLength={250}
        label={t("admin.name")}
        value={values.name}
        onChange={(e) => set({ ...values, name: e.target.value })}
      />
      <FormGrid>
        <Input
          required
          inputMode="numeric"
          maxLength={9}
          label={t("admin.redIzo")}
          error={
            values.red_izo && !/^\d{9}$/.test(values.red_izo) ? t("admin.idFormat") : undefined
          }
          value={values.red_izo}
          onChange={(e) => set({ ...values, red_izo: e.target.value })}
        />
        <Input
          required
          maxLength={250}
          label={t("admin.founder")}
          value={values.founder}
          onChange={(e) => set({ ...values, founder: e.target.value })}
        />
      </FormGrid>
      {organization && (
        <Textarea
          required
          maxLength={1000}
          label={t("admin.reason")}
          value={values.reason}
          onChange={(e) => set({ ...values, reason: e.target.value })}
        />
      )}
    </CommandForm>
  );
}

// pro udaje instituce, pro organizaci pouzij OrganizationForm.
export function InstitutionForm({
  organization,
  institution,
  onClose,
}: {
  organization: string;
  institution?: InstitutionRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [values, set] = useState({
    name: institution?.name ?? "",
    izo: institution?.izo ?? "",
    kind: institution?.kind ?? "",
    codes: institution?.activity_codes.join("\n") ?? "",
    reason: "",
  });
  const codes = values.codes
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean);
  const codesError =
    codes.length > 100
      ? t("admin.codesLimit")
      : codes.some((code) => code.length > 100)
        ? t("admin.codeLength")
        : new Set(codes).size !== codes.length
          ? t("admin.codeDuplicate")
          : undefined;
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t(institution ? "admin.editInstitution" : "admin.addInstitution")}
      values={values}
      onClose={onClose}
      disabled={
        !values.name.trim() ||
        !/^\d{9}$/.test(values.izo) ||
        !values.kind.trim() ||
        !!codesError ||
        (!!institution && !values.reason.trim())
      }
      onSubmit={() => {
        const body = {
          name: values.name.trim(),
          izo: values.izo,
          kind: values.kind.trim(),
          activity_codes: codes,
        };
        return institution
          ? actions.updateInstitution(institution.id, {
              ...body,
              expected_revision: institution.revision,
              reason: values.reason.trim(),
            })
          : actions.createInstitution({ ...body, organization_id: organization });
      }}
    >
      <Input
        required
        maxLength={250}
        label={t("admin.name")}
        value={values.name}
        onChange={(e) => set({ ...values, name: e.target.value })}
      />
      <FormGrid>
        <Input
          required
          inputMode="numeric"
          maxLength={9}
          label={t("admin.izo")}
          error={values.izo && !/^\d{9}$/.test(values.izo) ? t("admin.idFormat") : undefined}
          value={values.izo}
          onChange={(e) => set({ ...values, izo: e.target.value })}
        />
        <Input
          required
          maxLength={100}
          label={t("admin.institutionKind")}
          value={values.kind}
          onChange={(e) => set({ ...values, kind: e.target.value })}
        />
      </FormGrid>
      <Textarea
        label={t("admin.activityCodes")}
        error={codesError}
        description={t("admin.codesHint")}
        value={values.codes}
        onChange={(e) => set({ ...values, codes: e.target.value })}
      />
      {institution && (
        <Textarea
          required
          maxLength={1000}
          label={t("admin.reason")}
          value={values.reason}
          onChange={(e) => set({ ...values, reason: e.target.value })}
        />
      )}
    </CommandForm>
  );
}
