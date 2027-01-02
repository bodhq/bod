import {
  Button,
  EmptyState,
  ErrorState,
  FormGrid,
  LoadingState,
  Panel,
  PanelHeader,
  Select,
  Stack,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { CorrectionQueue } from "../../identity/views/CorrectionQueue";
import { PeopleView } from "../../people/views/PeopleView";
import { PersonnelView } from "../../personnel/views/PersonnelView";
import { IssuedAccess } from "../../registry/students/views/IssuedAccess";
import {
  type SchoolAdministrationSection,
  schoolAdministrationSections,
} from "../../workspace/school-navigation";
import { administrationQueries } from "../api";
import { DocumentsView } from "../documents/views/DocumentsView";
import { StudyHistory } from "../history/views/StudyHistory";
import { IncidentsView } from "../incidents/views/IncidentsView";
import { ObligationsView } from "../obligations/views/ObligationsView";
import { OrganizationForm, OrganizationProfile } from "../organizations/views/OrganizationProfile";

export function SchoolAdministration({
  section,
  onProfile,
}: {
  section: SchoolAdministrationSection;
  onProfile: () => void;
}) {
  if (section === "corrections") return <CorrectionQueue />;
  if (section === "incidents") return <IncidentsView />;
  if (section === "people") return <PeopleView />;
  if (section === "issuance") return <IssuedAccess />;
  if (section === "personnel") return <PersonnelView onProfile={onProfile} />;
  return <RegistryAdministration key={section} section={section} onProfile={onProfile} />;
}

function RegistryAdministration({
  section,
  onProfile,
}: {
  section: SchoolAdministrationSection;
  onProfile: () => void;
}) {
  const { t } = useTranslation("school");
  const description = t(
    section === "profile"
      ? "admin.profileHint"
      : section === "documents"
        ? "admin.documentsHint"
        : section === "obligations"
          ? "admin.obligationsHint"
          : "admin.studyHint",
  );
  const title = t(
    schoolAdministrationSections.find((item) => item.id === section)?.titleKey ?? "admin.profile",
  );
  const organizations = useQuery(administrationQueries.organizations());
  const [requestedOrganization, setOrganization] = useQueryValue("adminOrganization");
  const organization =
    organizations.data?.find((row) => row.id === requestedOrganization) ?? organizations.data?.[0];
  const institutions = useQuery(administrationQueries.institutions(organization?.id ?? ""));
  const [requestedInstitution, setInstitution] = useQueryValue("adminInstitution");
  const institution =
    institutions.data?.find((row) => row.id === requestedInstitution) ?? institutions.data?.[0];
  const [creating, setCreating] = useState(false);
  const editor = creating && <OrganizationForm onClose={() => setCreating(false)} />;
  if (organizations.isPending)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  if (organizations.error)
    return (
      <Panel>
        <ErrorState error={organizations.error} onRetry={() => organizations.refetch()} />
      </Panel>
    );
  if (!organization)
    return (
      <Panel>
        <PanelHeader variant="page" title={title} description={description} />
        <EmptyState
          title={t("admin.noOrganizations")}
          action={<Button onClick={() => setCreating(true)}>{t("admin.addOrganization")}</Button>}
        />
        {editor}
      </Panel>
    );
  const showOrganization = (organizations.data?.length ?? 0) > 1;
  const showInstitution = (institutions.data?.length ?? 0) > 1;
  const filters = (showOrganization || showInstitution) && (
    <>
      {showOrganization && (
        <Select
          searchable
          label={t("admin.organization")}
          value={organization.id}
          onValueChange={(id) => setOrganization(id, { adminInstitution: "" })}
        >
          {organizations.data?.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </Select>
      )}
      {showInstitution && institutions.data && (
        <Select
          searchable
          label={t("admin.institution")}
          value={institution?.id ?? ""}
          onValueChange={setInstitution}
        >
          {institutions.data.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </Select>
      )}
    </>
  );
  const context = {
    filters,
    scope: [!showOrganization && organization.name, !showInstitution && institution?.name]
      .filter(Boolean)
      .join(" · "),
  };
  return (
    <Stack>
      {(section === "profile" || !institution || institutions.error) && filters && (
        <FormGrid layout="filters">{filters}</FormGrid>
      )}
      {institutions.isPending ? (
        <Panel>
          <LoadingState />
        </Panel>
      ) : institutions.error ? (
        <Panel>
          <ErrorState error={institutions.error} onRetry={() => institutions.refetch()} />
        </Panel>
      ) : section === "profile" ? (
        <OrganizationProfile
          key={`${organization.id}:${institution?.id ?? "new"}`}
          organization={organization}
          institution={institution}
          onCreate={() => setCreating(true)}
        />
      ) : !institution ? (
        <Panel>
          <PanelHeader variant="page" title={title} description={description} />
          <EmptyState
            title={t("admin.noInstitutions")}
            action={<Button onClick={onProfile}>{t("admin.openProfile")}</Button>}
          />
        </Panel>
      ) : section === "obligations" ? (
        <ObligationsView key={institution.id} institution={institution.id} {...context} />
      ) : section === "documents" ? (
        <DocumentsView key={institution.id} institution={institution.id} {...context} />
      ) : (
        <StudyHistory key={institution.id} institution={institution.id} {...context} />
      )}
      {editor}
    </Stack>
  );
}
