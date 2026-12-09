import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { ResourceDefinition } from "../types";

import { List } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef } from "react";

import { useTranslation } from "../../i18n/runtime";
import { usePathname, useRouter, useSearchParams } from "../../routing";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { useModuleNavigation } from "../../ui/layout/Page";
import { NavList } from "../../ui/navigation/NavList";
import { SubNavigation } from "../../ui/navigation/SubNavigation";
import { useRecordCatalog } from "../catalog";
import { usePermissions } from "../hooks";
import { ResourceManager } from "./ResourceManager";

export function ResourceWorkspace({
  module,
  resourceIds,
  renderResource,
  beforeResource,
  aliases = {},
  labels = {},
  navigationGroups = [],
  navigationPlacement = "module",
}: {
  module: string;
  resourceIds?: string[];
  beforeResource?: ReactNode | ((resource: ResourceDefinition) => ReactNode);
  aliases?: Record<string, string>;
  labels?: Record<string, string>;
  navigationPlacement?: "module" | "content";
  navigationGroups?: { title: string; icon: LucideIcon; resources: string[] }[];
  renderResource?: (resource: ResourceDefinition) => ReactNode | undefined;
}) {
  const { t } = useTranslation();
  const { resources } = useRecordCatalog();
  const can = usePermissions();
  const available = resources.filter(
    (resource) =>
      resource.module === module &&
      can(resource.permission) &&
      (!resourceIds || resourceIds.includes(resource.id)),
  );
  if (resourceIds) available.sort((a, b) => resourceIds.indexOf(a.id) - resourceIds.indexOf(b.id));
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const search = params.toString();
  const requested = params.get("evidence") ?? "";
  const selected = aliases[requested] ?? requested;
  const resource = available.find((item) => item.id === selected) ?? available[0];
  const activeId = resource?.id;
  const activeGroup = navigationGroups.find((group) => group.resources.includes(activeId ?? ""));
  const resourceHref = (id: string) => {
    const query = new URLSearchParams(search);
    query.set("evidence", id);
    query.delete("record");
    query.delete("section");
    return `${pathname}?${query}`;
  };
  const registerNavigation = useModuleNavigation();
  const navigationId = useId();
  const availableSignature = available.map((item) => `${item.id}:${item.title}`).join("|");
  const labelsSignature = Object.entries(labels).join("|");
  const navigationSignature = `${availableSignature}#${labelsSignature}#${JSON.stringify(navigationGroups)}`;
  const navigationSource = useRef({
    available,
    labels,
    groups: navigationGroups,
    signature: navigationSignature,
  });
  navigationSource.current = {
    available,
    labels,
    groups: navigationGroups,
    signature: navigationSignature,
  };
  useEffect(() => {
    if (!activeId || requested === activeId) return;
    const url = new URL(window.location.href);
    url.searchParams.set("evidence", activeId);
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [activeId, requested, router]);
  useLayoutEffect(() => {
    if (navigationPlacement === "content" || available.length < 2) {
      registerNavigation(navigationId, null);
      return;
    }
    const source = navigationSource.current;
    if (source.signature !== navigationSignature) return;
    const entries = source.groups.length
      ? source.groups.flatMap((group) => {
          const members = source.available.filter((item) => group.resources.includes(item.id));
          const target = members.find((item) => item.id === activeId) ?? members[0];
          return target
            ? [
                {
                  ...target,
                  title: group.title,
                  icon: group.icon,
                  active: group.resources.includes(activeId ?? ""),
                },
              ]
            : [];
        })
      : source.available.map((item) => ({
          ...item,
          title: source.labels[item.id] ?? item.title,
          active: activeId === item.id,
        }));
    const navigationItem = (
      item: Pick<ResourceDefinition, "id" | "title" | "icon"> & { active: boolean },
    ) => {
      const query = new URLSearchParams(search);
      query.set("evidence", item.id);
      query.delete("record");
      query.delete("section");
      return {
        title: item.title,
        icon: item.icon ?? List,
        href: `${pathname}?${query}`,
        isActive: () => item.active,
      };
    };
    registerNavigation(
      navigationId,
      <NavList
        ariaLabel={t("records.navigation")}
        orientation="horizontal"
        items={entries.map(navigationItem)}
      />,
    );
    return () => registerNavigation(navigationId, null);
  }, [
    activeId,
    available.length,
    navigationId,
    navigationPlacement,
    navigationSignature,
    pathname,
    registerNavigation,
    search,
    t,
  ]);
  if (!resource)
    return <EmptyState title={t("records.noAccess")} description={t("records.noAccessHint")} />;
  return (
    <div className="ui-stack min-w-0">
      {typeof beforeResource === "function" ? beforeResource(resource) : beforeResource}
      {navigationPlacement === "content" ? (
        <SubNavigation
          label={t("records.navigation")}
          items={available.map((item) => ({
            title: labels[item.id] ?? item.title,
            icon: item.icon ?? List,
            href: resourceHref(item.id),
            isActive: () => item.id === activeId,
          }))}
        />
      ) : (
        activeGroup &&
        activeGroup.resources.length > 1 && (
          <SubNavigation
            label={activeGroup.title}
            items={available
              .filter((item) => activeGroup.resources.includes(item.id))
              .map((item) => ({
                title: labels[item.id] ?? item.title,
                icon: item.icon ?? List,
                href: resourceHref(item.id),
                isActive: () => item.id === activeId,
              }))}
          />
        )
      )}
      <div key={resource.id}>
        {renderResource?.(resource) ?? <ResourceManager resource={resource} />}
      </div>
    </div>
  );
}
