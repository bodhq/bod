import type { ReactNode } from "react";

import {
  ModuleLayout,
  type ResourceDefinition,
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
      <SchoolYearScope>
        {(selector) => (
          <ResourceWorkspace
            beforeResource={(resource) => (schoolYearResources.has(resource.id) ? selector : null)}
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
            renderResource={renderResource}
          />
        )}
      </SchoolYearScope>
    </ModuleLayout>
  );
}
