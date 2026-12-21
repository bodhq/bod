import type { ProfileDescription } from "@bod/api-client/types.gen";

import {
  Button,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  PanelHeader,
  usePermissions,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { studentImportApi } from "../api";
import { StudentImportDialog } from "./StudentImport";

const columns = ["external_id", "first_name", "last_name", "role"];

function supported({ profile, approval_digest }: ProfileDescription) {
  return (
    profile.profile_id === "school-person-csv" &&
    profile.source === profile.profile_id &&
    profile.revision === 1 &&
    profile.contract_version === 1 &&
    profile.format === "csv" &&
    !!approval_digest.trim() &&
    profile.dependencies.length === 1 &&
    profile.dependencies[0] === "school" &&
    profile.permissions.length === 2 &&
    profile.permissions.includes("school.manage") &&
    profile.permissions.includes("people.manage") &&
    Object.keys(profile.columns).length === columns.length &&
    columns.every((key) => profile.columns[key] === key)
  );
}

export default function ImportProfiles({
  coreVersion,
  activeModules,
}: {
  coreVersion: string;
  activeModules: readonly string[];
}) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const allowed = can("school.manage") && can("people.manage");
  const [selected, choose] = useState<ProfileDescription>();
  const query = useQuery({
    queryKey: [...workspaceKey, "school", "import-profiles"],
    queryFn: ({ signal }) => studentImportApi.profiles(signal),
    enabled: allowed && !selected,
    retry: false,
    gcTime: 0,
  });
  if (!allowed) return null;
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data.length) return <EmptyState title={t("profiles.empty")} />;
  return (
    <>
      <PanelHeader title={t("profiles.title")} description={t("profiles.hint")} />
      {query.data.map((item) => {
        const { profile } = item;
        const known = supported(item);
        const compatible =
          known && profile.core_version === coreVersion && activeModules.includes("school");
        return (
          <DetailSection
            key={item.approval_digest}
            title={known ? t("profiles.person") : profile.profile_id}
            actions={
              compatible && (
                <Button disabled={query.isFetching} onClick={() => choose(item)}>
                  {t("profiles.approve", { revision: profile.revision })}
                </Button>
              )
            }
          >
            {known && <p>{t("profiles.description")}</p>}
            <DetailList
              items={[
                { key: "source", label: t("import.source"), value: profile.source },
                { key: "revision", label: t("profiles.revision"), value: profile.revision },
                { key: "contract", label: t("profiles.contract"), value: profile.contract_version },
                { key: "version", label: t("profiles.version"), value: profile.core_version },
                {
                  key: "dependencies",
                  label: t("profiles.dependencies"),
                  value: profile.dependencies.join(", "),
                },
                {
                  key: "permissions",
                  label: t("profiles.permissions"),
                  value: profile.permissions.join(", "),
                },
                {
                  key: "columns",
                  label: t("import.mapping"),
                  value: Object.values(profile.columns).join(", "),
                },
                {
                  key: "digest",
                  label: t("profiles.digest"),
                  value: item.approval_digest,
                  fullWidth: true,
                },
              ]}
            />
            {!compatible && (
              <ErrorState
                message={
                  !known
                    ? t("profiles.unknown")
                    : profile.core_version !== coreVersion
                      ? t("profiles.coreMismatch", { version: coreVersion })
                      : t("profiles.incompatible")
                }
              />
            )}
          </DetailSection>
        );
      })}
      {selected && (
        <StudentImportDialog
          registry={false}
          profile={selected}
          onClose={() => choose(undefined)}
        />
      )}
    </>
  );
}
