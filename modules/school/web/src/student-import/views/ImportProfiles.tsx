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
import { profileIssue } from "../profile";
import { StudentImportDialog } from "./StudentImport";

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
        const issue = profileIssue(item, coreVersion, activeModules);
        const known =
          !issue || issue === "profiles.coreMismatch" || issue === "profiles.incompatible";
        return (
          <DetailSection
            key={item.approval_digest || `${profile.profile_id}:${profile.revision}`}
            title={known ? t("profiles.person") : profile.profile_id}
            actions={
              !issue && (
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
                ...(known &&
                "origin" in profile &&
                profile.origin === "built_in" &&
                "publisher" in profile &&
                typeof profile.publisher === "string"
                  ? [{ key: "publisher", label: t("profiles.publisher"), value: profile.publisher }]
                  : []),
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
            {issue && (
              <ErrorState
                message={t(issue, { version: coreVersion, revision: profile.revision })}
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
