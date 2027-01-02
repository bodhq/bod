import {
  BriefcaseBusiness,
  Building2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  GraduationCap,
  KeyRound,
  Network,
  NotebookTabs,
  School,
  ShieldPlus,
  UsersRound,
} from "lucide-react";

export const schoolSections = [
  { titleKey: "navigation.classes", icon: School, resources: ["classes"] },
  {
    titleKey: "navigation.people",
    icon: UsersRound,
    resources: ["registry_students", "parent_students"],
  },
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
  registry_students: "registry.title",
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

export const personnelPermissions = [
  "personnel.read",
  "personnel.write",
  "personnel.export",
  "personnel.planning",
] as const;

export function canAccessSection(
  can: (permission: string) => boolean,
  section: { permission: string | readonly string[] },
) {
  return typeof section.permission === "string"
    ? can(section.permission)
    : section.permission.some((permission) => can(permission));
}

export const schoolAdministrationSections = [
  { id: "profile", titleKey: "admin.profile", icon: Building2, permission: "registry.manage" },
  {
    id: "obligations",
    titleKey: "admin.obligations",
    icon: ClipboardCheck,
    permission: "registry.manage",
  },
  { id: "documents", titleKey: "admin.documents", icon: FileText, permission: "registry.manage" },
  {
    id: "history",
    titleKey: "admin.studyHistory",
    icon: GraduationCap,
    permission: "registry.manage",
  },
  {
    id: "incidents",
    titleKey: "admin.incidents",
    icon: ShieldPlus,
    permission: "incidents.manage",
  },
  {
    id: "personnel",
    titleKey: "personnel.title",
    icon: BriefcaseBusiness,
    permission: personnelPermissions,
  },
] as const;

export const peopleSections = [
  {
    id: "corrections",
    titleKey: "correction.queue",
    icon: FileCheck2,
    permission: "school.identity.verify",
  },
  { id: "people", titleKey: "people.title", icon: UsersRound, permission: "people.manage" },
  { id: "issuance", titleKey: "people.issuance", icon: KeyRound, permission: "accounts.issue" },
] as const;

export type SchoolAdministrationSection = (
  | typeof schoolAdministrationSections
  | typeof peopleSections
)[number]["id"];

export function personHref(personId: string) {
  return `/app/school?schoolArea=people&adminSection=people&person=${encodeURIComponent(personId)}`;
}

export function registryHref(studentId?: string) {
  const query = new URLSearchParams({ evidence: "registry_students" });
  if (studentId) query.set("record", studentId);
  return `/app/school?${query}`;
}

export function familyHref(personId: string) {
  return `/app/school?evidence=parent_students&zak=${encodeURIComponent(personId)}`;
}
