import {
  Button,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  Select,
  Stack,
  SupportingText,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { administrationQueries } from "../../administration/api";
import { personnelQueries } from "../api";
import { CapacityPanel } from "../components/CapacityPanel";
import { EmploymentsPanel } from "../components/EmploymentsPanel";
import { PersonnelSummaryPanel } from "../components/PersonnelSummaryPanel";
import { WorkplacesPanel } from "../components/WorkplacesPanel";

type PersonnelTab = "workplaces" | "employments" | "capacity" | "summary";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function PersonnelView({ onProfile }: { onProfile: () => void }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const canManageRegistry = can("registry.manage");
  const canRead = can("personnel.read");
  const canWrite = can("personnel.write");
  const canExport = can("personnel.export");
  const canPlan = can("personnel.planning");

  const tabs = useMemo(() => {
    const items: { value: PersonnelTab; label: string }[] = [];
    if (canRead || canWrite) {
      items.push(
        { value: "workplaces", label: t("personnel.tab.workplaces") },
        { value: "employments", label: t("personnel.tab.employments") },
      );
    }
    if (canPlan) {
      items.push({ value: "capacity", label: t("personnel.tab.capacity") });
    }
    if (canRead || canExport) {
      items.push({ value: "summary", label: t("personnel.tab.summary") });
    }
    return items;
  }, [canRead, canWrite, canPlan, canExport, t]);

  const [requestedTab, setTab] = useState<PersonnelTab | "">("");
  const activeTab = tabs.find((item) => item.value === requestedTab)?.value ?? tabs[0]?.value;

  const organizations = useQuery(administrationQueries.organizations(canManageRegistry));
  const [requestedOrganization, setOrganization] = useQueryValue("adminOrganization");
  const [manualOrganization, setManualOrganization] = useState(() => requestedOrganization);
  const selectedOrganization = canManageRegistry
    ? (organizations.data?.find((row) => row.id === requestedOrganization) ??
      organizations.data?.[0])
    : undefined;
  const organizationId = canManageRegistry
    ? (selectedOrganization?.id ?? "")
    : uuidPattern.test(manualOrganization.trim())
      ? manualOrganization.trim()
      : "";

  const institutions = useQuery(
    administrationQueries.institutions(canManageRegistry ? organizationId : ""),
  );
  const [requestedInstitution, setInstitution] = useQueryValue("adminInstitution");
  const [manualInstitution, setManualInstitution] = useState(() => requestedInstitution);
  const selectedInstitution = canManageRegistry
    ? (institutions.data?.find((row) => row.id === requestedInstitution) ?? institutions.data?.[0])
    : undefined;
  const institutionId = canManageRegistry
    ? (selectedInstitution?.id ?? "")
    : uuidPattern.test(manualInstitution.trim())
      ? manualInstitution.trim()
      : "";

  const workplacesQuery = useQuery(personnelQueries.workplaces(institutionId, canRead));
  const workplaces = workplacesQuery.data ?? [];

  if (canManageRegistry && organizations.isPending) {
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  }
  if (canManageRegistry && organizations.error) {
    return (
      <Panel>
        <ErrorState error={organizations.error} onRetry={() => organizations.refetch()} />
      </Panel>
    );
  }
  if (canManageRegistry && !selectedOrganization) {
    return (
      <Panel stack>
        <PanelHeader
          variant="page"
          title={t("personnel.title")}
          description={t("personnel.hint")}
        />
        <EmptyState
          title={t("admin.noOrganizations")}
          action={<Button onClick={onProfile}>{t("admin.openProfile")}</Button>}
        />
      </Panel>
    );
  }

  return (
    <Stack>
      <Panel stack="compact">
        <PanelHeader
          variant="page"
          title={t("personnel.title")}
          description={t("personnel.hint")}
        />
        {canManageRegistry ? (
          ((organizations.data?.length ?? 0) > 1 || (institutions.data?.length ?? 0) > 1) && (
            <FormGrid layout="filters">
              {(organizations.data?.length ?? 0) > 1 && (
                <Select
                  searchable
                  label={t("admin.organization")}
                  value={organizationId}
                  onValueChange={(id) => setOrganization(id, { adminInstitution: "" })}
                >
                  {organizations.data?.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </Select>
              )}
              {(institutions.data?.length ?? 0) > 1 && (
                <Select
                  searchable
                  label={t("admin.institution")}
                  value={institutionId}
                  onValueChange={setInstitution}
                >
                  {institutions.data?.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </Select>
              )}
            </FormGrid>
          )
        ) : (
          <>
            <SupportingText>{t("personnel.scopeHint")}</SupportingText>
            <FormGrid layout="filters">
              <Input
                label={t("personnel.organizationId")}
                value={manualOrganization}
                onChange={(event) => {
                  const value = event.target.value;
                  setManualOrganization(value);
                  setOrganization(value.trim());
                }}
              />
              <Input
                label={t("personnel.institutionId")}
                value={manualInstitution}
                onChange={(event) => {
                  const value = event.target.value;
                  setManualInstitution(value);
                  setInstitution(value.trim());
                }}
              />
            </FormGrid>
          </>
        )}
        {tabs.length > 1 && activeTab && (
          <ChoiceGroup
            variant="filter"
            label={t("personnel.tab")}
            value={activeTab}
            onChange={setTab}
            options={tabs}
          />
        )}
      </Panel>

      {activeTab === "workplaces" && <WorkplacesPanel institutionId={institutionId} />}
      {activeTab === "employments" && (
        <EmploymentsPanel organizationId={organizationId} workplaces={workplaces} />
      )}
      {activeTab === "capacity" && (
        <CapacityPanel organizationId={organizationId} workplaces={workplaces} />
      )}
      {activeTab === "summary" && (
        <PersonnelSummaryPanel organizationId={organizationId} workplaces={workplaces} />
      )}
    </Stack>
  );
}
