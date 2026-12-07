import type { ReactNode } from "react";

import {
  ModuleLayout,
  type ResourceDefinition,
  ResourceWorkspace,
  useTranslation,
} from "@bod/core";
import { CalendarRange, LibraryBig, UsersRound } from "lucide-react";

import { SchoolYearScope } from "../components/SchoolYearScope";

export function SchoolWorkspace({
  renderResource,
}: {
  renderResource: (resource: ResourceDefinition) => ReactNode | undefined;
}) {
  const { t } = useTranslation("school");
  return (
    <ModuleLayout title="Evidence školy">
      <SchoolYearScope>
        {(selector) => (
          <ResourceWorkspace
            beforeResource={selector}
            module="school"
            navigationGroups={[
              {
                title: t("navigation.people"),
                icon: UsersRound,
                resources: ["parent_students", "classes", "teaching_groups", "group_divisions"],
              },
              {
                title: t("navigation.curriculum"),
                icon: LibraryBig,
                resources: ["subjects", "study_fields", "specializations"],
              },
              { title: t("navigation.years"), icon: CalendarRange, resources: ["school_years"] },
            ]}
            labels={{ parent_students: "Žáci a rodiče" }}
            aliases={{
              class_enrollments: "classes",
              teaching_group_memberships: "teaching_groups",
              group_specialization_rules: "teaching_groups",
              group_study_field_rules: "teaching_groups",
            }}
            resourceIds={[
              "parent_students",
              "classes",
              "teaching_groups",
              "group_divisions",
              "subjects",
              "study_fields",
              "specializations",
              "school_years",
            ]}
            renderResource={renderResource}
          />
        )}
      </SchoolYearScope>
    </ModuleLayout>
  );
}
