import { useTranslation } from "@bod/core";
import { useState } from "react";

import { plans, releases } from "../community";

export function useCommunityModules(
  core: string | undefined,
  active: ReadonlyMap<string, unknown>,
  name: (id: string) => string,
) {
  const { t } = useTranslation("library");
  const [version, chooseVersion] = useState<{ id: string; version: string }>();
  const published = [...releases].flatMap(([id, versions]) => {
    const preferred =
      versions.find((item) => item.status === "listed" && item.core === core) ??
      versions.find((item) => item.status === "listed") ??
      versions[0];
    const item =
      (version?.id === id && versions.find((row) => row.version === version.version)) || preferred;
    if (!item) return [];
    const dependencyName = (key: string) => releases.get(key)?.[0]?.title ?? name(key);
    const unconfirmed = item.requires.filter((key) => !active.has(key));
    const permissions = Object.entries(item.permissions);
    return [
      {
        value: id,
        label: item.title,
        status: item.status,
        description: t("publisherName", { publisher: item.publisher }),
        dependency: undefined,
        href: undefined,
        selectedVersion: item.version,
        versions,
        details: [
          ...(versions.length === 1
            ? [{ key: "version", label: t("version"), value: item.version }]
            : []),
          {
            key: "core",
            label: t("core"),
            value: t(item.core === core ? "sameCore" : "otherCore", {
              required: item.core,
              current: core,
            }),
          },
          { key: "web", label: t("interface"), value: t(item.web ? "withWeb" : "withoutWeb") },
          {
            key: "requires",
            label: t("requires"),
            value: item.requires.map(dependencyName).join(", ") || t("standalone"),
          },
          ...(unconfirmed.length
            ? [
                {
                  key: "unknown",
                  label: t("unconfirmed"),
                  value: unconfirmed.map(dependencyName).join(", "),
                },
              ]
            : []),
          { key: "license", label: t("license"), value: item.license },
          {
            key: "permissions",
            label: t("permissions"),
            fullWidth: true,
            value:
              permissions
                .map(([key, label]) => t("permissionDetail", { label, code: key }))
                .join(", ") || t("noneDeclared"),
          },
        ],
      },
    ];
  });
  const entries = [
    ...published,
    ...plans.map(({ id: value, name: label, purpose }) => ({
      value,
      label,
      status: "planned" as const,
      description: t(`scope.${value}`),
      details: [
        { key: "purpose", label: t("purpose"), value: t(`category.${purpose}`) },
        { key: "limit", label: t("limit"), value: t(`limit.${value}`) },
      ],
      dependency: undefined,
      href: undefined,
    })),
  ];
  return { entries, chooseVersion };
}
