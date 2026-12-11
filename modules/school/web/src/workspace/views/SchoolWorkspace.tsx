import type { ReactNode } from "react";

import {
  ModuleLayout,
  type ResourceDefinition,
  ResourceLoading,
  ResourceManager,
  ResourceWorkspace,
  useTranslation,
} from "@bod/core";

import { SchoolYearScope } from "../../years/SchoolYearScope";
import {
  schoolResourceAliases,
  schoolResourceIds,
  schoolResourceLabels,
  schoolSections,
  schoolYearResources,
} from "../school-navigation";

export function SchoolWorkspace({
  renderResource,
}: {
  renderResource: (resource: ResourceDefinition) => ReactNode | undefined;
}) {
  const { t } = useTranslation("school");
  return (
    <ModuleLayout title={t("navigation.title")}>
      <ResourceWorkspace
        module="school"
        navigationGroups={schoolSections.map((section) => ({
          title: t(section.titleKey),
          icon: section.icon,
          resources: [...section.resources],
        }))}
        labels={Object.fromEntries(
          Object.entries(schoolResourceLabels).map(([id, key]) => [id, t(key)]),
        )}
        aliases={schoolResourceAliases}
        resourceIds={schoolResourceIds}
        renderResource={(resource) => {
          const content = renderResource(resource) ?? <ResourceManager resource={resource} />;
          return schoolYearResources.has(resource.id) ? (
            <SchoolYearScope fallback={<ResourceLoading resource={resource} />}>
              {(selector) => (
                <div className="ui-stack">
                  {selector}
                  {content}
                </div>
              )}
            </SchoolYearScope>
          ) : (
            content
          );
        }}
      />
    </ModuleLayout>
  );
}
