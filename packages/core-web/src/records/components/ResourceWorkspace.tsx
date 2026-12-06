import type { ReactNode } from "react";
import type { ResourceDefinition } from "../types";

import { List } from "lucide-react";
import { useEffect, useId, useRef } from "react";

import { usePathname, useRouter, useSearchParams } from "../../routing/index";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { useModuleNavigation } from "../../ui/layout/Page";
import { NavList } from "../../ui/navigation/NavList";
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
}: {
  module: string;
  resourceIds?: string[];
  beforeResource?: ReactNode;
  aliases?: Record<string, string>;
  labels?: Record<string, string>;
  renderResource?: (resource: ResourceDefinition) => ReactNode | undefined;
}) {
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
  const registerNavigation = useModuleNavigation();
  const navigationId = useId();
  const availableSignature = available.map((item) => `${item.id}:${item.title}`).join("|");
  const labelsSignature = Object.entries(labels).join("|");
  const navigationSignature = `${availableSignature}#${labelsSignature}`;
  const navigationSource = useRef({ available, labels, signature: navigationSignature });
  navigationSource.current = { available, labels, signature: navigationSignature };
  useEffect(() => {
    if (!activeId || requested === activeId) return;
    const url = new URL(window.location.href);
    url.searchParams.set("evidence", activeId);
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [activeId, requested, router]);
  useEffect(() => {
    if (available.length < 2) {
      registerNavigation(navigationId, null);
      return;
    }
    const source = navigationSource.current;
    if (source.signature !== navigationSignature) return;
    const navigationItems = source.available.map((item) => {
      const query = new URLSearchParams(search);
      query.set("evidence", item.id);
      query.delete("record");
      query.delete("section");
      return {
        title: source.labels[item.id] ?? item.title,
        icon: item.icon ?? List,
        href: `${pathname}?${query}`,
        isActive: () => activeId === item.id,
      };
    });
    registerNavigation(
      navigationId,
      <NavList ariaLabel="Evidence modulu" orientation="horizontal" items={navigationItems} />,
    );
    return () => registerNavigation(navigationId, null);
  }, [
    activeId,
    available.length,
    navigationId,
    navigationSignature,
    pathname,
    registerNavigation,
    search,
  ]);
  if (!resource)
    return (
      <EmptyState title="K této agendě nemáte oprávnění">
        Správce školy vám může přiřadit odpovídající provozní roli.
      </EmptyState>
    );
  return (
    <div className="ui-stack min-w-0">
      {beforeResource}
      <div key={resource.id}>
        {renderResource?.(resource) ?? <ResourceManager resource={resource} />}
      </div>
    </div>
  );
}
