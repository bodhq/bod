import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  Select,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { CorrectionQueue } from "../../identity/views/CorrectionQueue";
import { PeopleView } from "../../people/views/PeopleView";
import { IssuedAccess } from "../../registry/students/views/IssuedAccess";
import {
  type SchoolAdministrationSection,
  schoolAdministrationSections,
} from "../../workspace/school-navigation";
import { administrationQueries } from "../api";
import { CodeLists } from "../collections/components/CodeLists";
import { CollectionsView } from "../collections/views/CollectionsView";
import { ReportInstitutions } from "../collections/views/ReportInstitutions";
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
  const can = usePermissions();
  if (section === "corrections") return <CorrectionQueue />;
  if (section === "incidents") return <IncidentsView />;
  if (section === "people") return <PeopleView />;
  if (section === "issuance") return <IssuedAccess />;
  if (section === "approvals") return <ReportInstitutions expert />;
  if (section === "collections" && !can("registry.manage"))
    return <ReportInstitutions expert={false} />;
  if (section === "codeLists") return <CodeLists />;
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
  if (creating) return <OrganizationForm onClose={() => setCreating(false)} />;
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
        <PanelHeader variant="page" title={title} />
        <EmptyState
          title={t("admin.noOrganizations")}
          action={<Button onClick={() => setCreating(true)}>{t("admin.addOrganization")}</Button>}
        />
      </Panel>
    );
  return (
    <div className="ui-stack">
      <Panel>
        <div className="ui-form-grid" data-layout="filters">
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
          {!!institutions.data?.length && (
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
        </div>
      </Panel>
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
          <PanelHeader variant="page" title={title} />
          <EmptyState
            title={t("admin.noInstitutions")}
            action={<Button onClick={onProfile}>{t("admin.openProfile")}</Button>}
          />
        </Panel>
      ) : section === "obligations" ? (
        <ObligationsView key={institution.id} institution={institution.id} />
      ) : section === "documents" ? (
        <DocumentsView key={institution.id} institution={institution.id} />
      ) : section === "collections" ? (
        <CollectionsView key={institution.id} institution={institution} />
      ) : (
        <StudyHistory key={institution.id} institution={institution.id} />
      )}
    </div>
  );
}
