import {
  navigationTitle,
  pluginCatalogQuery,
  textMatcher,
  useAuthStore,
  useAuthUser,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useModuleFailures, useModules } from "../../catalog";
import { extensionOwner } from "../../module-extensions";
import { index } from "../community";
import { schoolCommunityQuery } from "../queries";
import { useCommunityModules } from "./useCommunityModules";

export function useModuleLibrary() {
  const { t } = useTranslation("library");
  const user = useAuthUser();
  const can = usePermissions();
  const modules = useModules();
  const failures = useModuleFailures();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  const catalog = useQuery(pluginCatalogQuery);
  const profiles = useExtension("system.import-profiles");
  const owner = extensionOwner("system.import-profiles");
  const Profiles = owner && can("people.manage") && can("school.manage") ? profiles : undefined;
  const [requested, setSection] = useQueryValue("library");
  const [selection, select] = useQueryValue("moduleId");
  const [query, search] = useState("");
  const sections = [
    { value: "installed", label: t("installedTab") },
    { value: "community", label: t("communityTab") },
  ];
  const section = requested === "community" ? "community" : "installed";
  const session = useAuthStore((state) => state.sessionVersion);
  const local = useQuery({
    ...schoolCommunityQuery(session),
    enabled: section === "community" && !!user,
  });
  const active = new Map(modules.map((module) => [module.id, module]));
  const name = (id: string) => {
    const item = active.get(id);
    return item
      ? navigationTitle(item.navigation)
      : (catalog.data?.modules.find((row) => row.id === id)?.title ?? id);
  };
  const matches = textMatcher(query, "words");
  const { entries, chooseVersion } = useCommunityModules(catalog.data?.core_version, active, name);
  const items =
    section === "community"
      ? entries
      : (catalog.data?.modules ?? []).map(({ id, version, requires }) => {
          const module = active.get(id);
          const failure = failures.find((row) => row.id === id);
          const dependencyId = failure?.dependencyId;
          const dependency = catalog.data?.modules.find((row) => row.id === dependencyId);
          const consumers = catalog.data?.modules.filter((row) => row.requires.includes(id)) ?? [];
          const failureText = failure
            ? t(`failure.${failure.stage}`, {
                module: dependencyId && name(dependencyId),
              })
            : undefined;
          const requiresText = requires.length
            ? t("requiresList", { modules: requires.map(name).join(", ") })
            : t("standalone");
          return {
            value: id,
            label: name(id),
            status: module ? ("ready" as const) : ("failed" as const),
            description: failureText,
            meta: failureText ? [version, failureText] : [version, requiresText],
            dependency: dependency && {
              id: dependency.id,
              label: name(dependency.id),
            },
            details: [
              { key: "version", label: t("version"), value: version },
              {
                key: "requires",
                label: t("requires"),
                value: requires.map(name).join(", ") || t("standalone"),
              },
              ...(consumers.length
                ? [
                    {
                      key: "requiredBy",
                      label: t("requiredBy"),
                      value: consumers.map((row) => name(row.id)).join(", "),
                    },
                  ]
                : []),
            ],
            href: module?.canAccess(can, role) ? module.navigation.href : undefined,
          };
        });
  const visible = items.filter((item) =>
    matches(
      item.label,
      item.value,
      item.description,
      t(item.status),
      ...("versions" in item
        ? item.versions.flatMap((row) => [row.version, row.core, t(row.status)])
        : []),
      ...item.details.map((row) => row.value),
    ),
  );
  const current = items.find((item) => item.value === selection);
  const installedCount = catalog.data?.modules.length ?? 0;
  const readyCount = (catalog.data?.modules ?? []).filter((row) => active.has(row.id)).length;
  return {
    t,
    counts: {
      total: installedCount,
      ready: readyCount,
      failed: Math.max(0, installedCount - readyCount),
    },
    schoolModules:
      section === "community" && user && local.isSuccess
        ? local.data
            .filter((item) => matches(item.title, item.id, item.version, item.publisher ?? ""))
            .map((item) => ({
              key: item.id,
              label: item.title,
              value: item.version,
              session,
              formPlan: item.form_plan,
              summary: item.record_summary,
              access: item.summary_access,
              publisher: item.publisher,
              official: item.official,
            }))
        : [],
    revision: index.revision,
    release:
      current && "versions" in current
        ? {
            version: current.selectedVersion,
            options: current.versions,
            select: (next: string) => chooseVersion({ id: current.value, version: next }),
          }
        : undefined,
    catalog,
    Profiles: requested === "profiles" ? Profiles : undefined,
    openImport:
      owner && Profiles && current?.status === "ready" && current.value === owner
        ? () => setSection("profiles", { moduleId: owner })
        : undefined,
    closeImport: () => {
      setSection("installed", { moduleId: owner ?? "" });
    },

    activeModules: [...active.keys()],
    sections,
    section,
    changeSection: (value: string) => {
      search("");
      setSection(value, { moduleId: "" });
    },
    query,
    search,
    visible,
    inspectDependency: (id: string) => {
      search("");
      select(id);
    },
    select: (id: string) => select(id, {}, { replace: true }),
    current,
  };
}
