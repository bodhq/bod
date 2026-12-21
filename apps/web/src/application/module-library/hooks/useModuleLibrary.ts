import {
  navigationTitle,
  pluginCatalogQuery,
  textMatcher,
  useAuthUser,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useModuleFailures, useModules } from "../../catalog";

const plans = [
  ["bakalari", "Bakaláři", "migration"],
  ["edupage", "EduPage", "migration"],
  ["online", "Škola OnLine", "migration"],
  ["msmt", "MŠMT", "reporting"],
  ["dipsy", "DiPSy", "admissions"],
] as const;

export function useModuleLibrary() {
  const { t } = useTranslation("library");
  const user = useAuthUser();
  const can = usePermissions();
  const modules = useModules();
  const failures = useModuleFailures();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  const catalog = useQuery(pluginCatalogQuery);
  const profiles = useExtension("system.import-profiles");
  const Profiles = can("people.manage") && can("school.manage") ? profiles : undefined;
  const [requested, setSection] = useQueryValue("library");
  const [selection, select] = useQueryValue("moduleId");
  const [query, search] = useState("");
  const sections = [
    { value: "installed", label: t("installedTab") },
    { value: "community", label: t("communityTab") },
    ...(Profiles ? [{ value: "profiles", label: t("profilesTab") }] : []),
  ];
  const section = sections.find((item) => item.value === requested)?.value ?? "installed";
  const active = new Map(modules.map((module) => [module.id, module]));
  const name = (id: string) => {
    const item = active.get(id);
    return item
      ? navigationTitle(item.navigation)
      : (catalog.data?.modules.find((row) => row.id === id)?.title ?? id);
  };
  const matches = textMatcher(query, "words");
  const items =
    section === "community"
      ? plans.map(([value, label, purpose]) => ({
          value,
          label,
          status: "planned" as const,
          description: t(`scope.${value}`),
          details: [
            { key: "purpose", label: t("purpose"), value: t(purpose) },
            { key: "limit", label: t("limit"), value: t(`limit.${value}`) },
          ],
          dependency: undefined,
          href: undefined,
        }))
      : (catalog.data?.modules ?? []).map(({ id, version, requires }) => {
          const module = active.get(id);
          const failure = failures.find((row) => row.id === id);
          const dependencyId = failure?.dependencyId;
          const dependency = catalog.data?.modules.find((row) => row.id === dependencyId);
          const consumers = catalog.data?.modules.filter((row) => row.requires.includes(id)) ?? [];
          return {
            value: id,
            label: name(id),
            status: module ? ("ready" as const) : ("failed" as const),
            description: failure
              ? t(`failure.${failure.stage}`, { module: dependencyId && name(dependencyId) })
              : undefined,
            dependency: dependency && { id: dependency.id, label: name(dependency.id) },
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
      ...item.details.map((row) => row.value),
    ),
  );
  return {
    t,
    catalog,
    Profiles,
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
    current: visible.find((item) => item.value === selection) ?? visible[0],
  };
}
