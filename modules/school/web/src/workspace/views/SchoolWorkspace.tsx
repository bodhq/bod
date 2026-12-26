import type { NavItem, ResourceDefinition } from "@bod/core";
import type { ReactNode } from "react";

import {
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  NavList,
  Panel,
  ResourceLoading,
  ResourceManager,
  SubNavigation,
  usePathname,
  usePermissions,
  useResourceSelection,
  useRouter,
  useSearchParams,
  useTranslation,
} from "@bod/core";
import { ClipboardCheck, List } from "lucide-react";

import {
  ReportAccessContext,
  useReportAccessQuery,
} from "../../administration/collections/hooks/useReportAccess";
import { ClassDirectoryPlaceholder } from "../../classes/components/ClassDirectoryPanel";
import { SchoolYearScope } from "../../years/components/SchoolYearScope";
import {
  peopleSections,
  type SchoolAdministrationSection,
  schoolAdministrationSections,
  schoolResourceAliases,
  schoolResourceIds,
  schoolResourceLabels,
  schoolSections,
  schoolYearResources,
} from "../school-navigation";

// pro hlavni obsah skoly, jednotlive ulohy ponech v prislusne oblasti.
export function SchoolWorkspace({
  renderResource,
  renderAdministration,
}: {
  renderResource?: (resource: ResourceDefinition, filters?: ReactNode) => ReactNode | undefined;
  renderAdministration?: (section: SchoolAdministrationSection, onProfile: () => void) => ReactNode;
}) {
  const { t } = useTranslation("school");
  const { t: core } = useTranslation();
  const can = usePermissions();
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const reports = useReportAccessQuery();
  const access = reports.isSuccess ? reports.data : undefined;
  const administration = schoolAdministrationSections.filter((section) => {
    if (section.permission === "registry.report.read") return access?.read;
    if (section.id === "approvals") return can(section.permission) && !access?.read;
    return can(section.permission);
  });
  const people = peopleSections.filter((section) => can(section.permission));
  const area = params.get("schoolArea");
  const requested = params.get("adminSection");
  const hasEvidence = can("school.manage") || can("registry.manage");
  const section =
    (area === "administration" || area === "people"
      ? ([...people, ...administration].find((item) => item.id === requested) ??
        (area === "people" ? people[0] : administration[0]))
      : undefined) ?? (!hasEvidence ? (people[0] ?? administration[0]) : undefined);
  const { available, resource, resourceHref } = useResourceSelection({
    module: "school",
    resourceIds: schoolResourceIds,
    aliases: schoolResourceAliases,
    canonicalize: !section,
  });
  const activeId = section?.id ?? resource?.id;
  const contextual = [
    "record",
    "groupClass",
    "planningGroup",
    "section",
    "person",
    "zak",
    "familyAccess",
    "registryStudent",
  ];
  const hrefForSection = (id: SchoolAdministrationSection) => {
    const query = new URLSearchParams(params.toString());
    query.set(
      "schoolArea",
      peopleSections.some((item) => item.id === id) ? "people" : "administration",
    );
    query.set("adminSection", id);
    for (const key of contextual) query.delete(key);
    query.delete("evidence");
    return `${pathname}?${query}`;
  };
  const sectionItem = (item: (typeof people | typeof administration)[number]): NavItem => ({
    id: item.id,
    title: t(item.titleKey),
    icon: item.icon,
    href: hrefForSection(item.id),
    isActive: () => activeId === item.id,
  });
  const groups = schoolSections.map<{
    id: string;
    title: string;
    icon: NavItem["icon"];
    items: NavItem[];
  }>((group) => {
    const items: NavItem[] = available
      .filter((item) => group.resources.some((id) => id === item.id))

      .map((item) => ({
        id: item.id,
        title: t(schoolResourceLabels[item.id as keyof typeof schoolResourceLabels]),
        icon: item.icon ?? List,
        href: resourceHref(item.id, {
          schoolArea: "",
          adminSection: "",
          person: "",
          zak: "",
          familyAccess: "",
          registryStudent: "",
          groupClass: "",
          planningGroup: "",
        }),
        isActive: () => activeId === item.id,
      }));
    if (group.titleKey === "navigation.people") items.push(...people.map(sectionItem));
    return { id: group.titleKey, title: t(group.titleKey), icon: group.icon, items };
  });
  groups.push({
    id: "administration",
    title: t("admin.title"),
    icon: ClipboardCheck,
    items: administration.map(sectionItem),
  });
  const currentGroup = groups.find((group) => group.items.some((item) => item.id === activeId));
  const navigation: NavItem[] = groups.flatMap((group) => {
    const target = group.items.find((item) => item.id === activeId) ?? group.items[0];
    return target
      ? [
          {
            id: group.id,
            title: group.title,
            icon: group.icon,
            href: target.href,
            isActive: () => group === currentGroup,
          },
        ]
      : [];
  });

  const subNavigation = currentGroup && currentGroup.items.length > 1 && (
    <SubNavigation
      label={currentGroup.title}
      items={currentGroup.items}
      showTitle={resource?.id !== "teaching_groups" && resource?.id !== "group_divisions"}
    />
  );
  const wantsReports =
    area === "administration" &&
    (requested === "collections" || requested === "codeLists" || requested === "approvals");
  const denied = wantsReports && requested !== section?.id;
  const waitingForReports = wantsReports || (!hasEvidence && !people.length && !resource);
  return (
    <ModuleLayout
      contentKey={currentGroup?.id}
      title={t("navigation.title")}
      navigation={
        navigation.length > 1 ? (
          <NavList ariaLabel={t("navigation.title")} orientation="horizontal" items={navigation} />
        ) : undefined
      }
    >
      <div className="ui-stack min-w-0">
        {subNavigation}
        {reports.isError && <ErrorState error={reports.error} onRetry={reports.refetch} />}
        {waitingForReports && reports.isLoading ? (
          <LoadingState />
        ) : waitingForReports && reports.isError ? null : denied || (!section && !resource) ? (
          <Panel>
            <EmptyState
              title={core("records.noAccess")}
              description={core("records.noAccessHint")}
            />
          </Panel>
        ) : section ? (
          renderAdministration ? (
            <ReportAccessContext.Provider
              value={access}
              key={
                section.permission === "registry.report.read" ? JSON.stringify(access) : section.id
              }
            >
              {renderAdministration(section.id, () => router.push(hrefForSection("profile")))}
            </ReportAccessContext.Provider>
          ) : (
            <Panel>
              <LoadingState />
            </Panel>
          )
        ) : resource ? (
          <ResourceContent key={resource.id} resource={resource} renderResource={renderResource} />
        ) : null}
      </div>
    </ModuleLayout>
  );
}

function ResourceContent({
  resource,
  renderResource,
}: {
  resource: ResourceDefinition;
  renderResource?: (resource: ResourceDefinition, filters?: ReactNode) => ReactNode | undefined;
}) {
  const placeholder =
    resource.id === "classes" ? (
      <ClassDirectoryPlaceholder />
    ) : (
      <ResourceLoading resource={resource} />
    );
  const render = (filters?: ReactNode) =>
    renderResource
      ? (renderResource(resource, filters) ?? (
          <ResourceManager resource={resource} filters={filters} />
        ))
      : placeholder;
  return schoolYearResources.has(resource.id) ? (
    <SchoolYearScope compact inline fallback={placeholder}>
      {render}
    </SchoolYearScope>
  ) : (
    render()
  );
}
