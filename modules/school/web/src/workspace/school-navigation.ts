import { Network, NotebookTabs, School } from "lucide-react";

export const schoolSections = [
  { titleKey: "navigation.classes", icon: School, resources: ["classes", "parent_students"] },
  {
    titleKey: "navigation.groups",
    icon: Network,
    resources: ["teaching_groups", "group_divisions"],
  },
  {
    titleKey: "navigation.foundation",
    icon: NotebookTabs,
    resources: ["school_years", "subjects", "study_fields", "specializations"],
  },
] as const;

export const schoolResourceIds = schoolSections.flatMap((section) => [...section.resources]);

export const schoolResourceLabels = {
  classes: "classes.title",
  parent_students: "families.title",
  teaching_groups: "navigation.groupList",
  group_divisions: "navigation.divisions",
  school_years: "navigation.years",
  subjects: "navigation.subjects",
  study_fields: "navigation.studyFields",
  specializations: "navigation.specializations",
} as const;

export const schoolResourceAliases = {
  class_enrollments: "classes",
  teaching_group_memberships: "teaching_groups",
  group_specialization_rules: "teaching_groups",
  group_study_field_rules: "teaching_groups",
};

export const schoolYearResources = new Set(["classes", "teaching_groups", "group_divisions"]);
