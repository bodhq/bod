import {
  DisclosureSummary,
  EmptyState,
  i18n as moduleI18n,
  Panel,
  RelatedRecords,
  useTranslation as useModuleTranslation,
  usePermissions,
} from "@bod/core";

import { SchoolClassesView } from "../../classes/views/SchoolClassesView";
import { StudentFamilies } from "../../families/StudentFamilies";
import { PlanningGroups } from "../../groups/components/PlanningGroups";
import { SchoolYearsView } from "../../years/views/SchoolYearsView";
import { SchoolWorkspace } from "./SchoolWorkspace";

export function SchoolView() {
  useModuleTranslation("school");
  const can = usePermissions();
  return (
    <SchoolWorkspace
      renderResource={(resource) => {
        if (resource.id === "parent_students")
          return can("users.manage") ? (
            <StudentFamilies />
          ) : (
            <EmptyState
              title={moduleI18n.t("school:copy.managingStudentsAndParentsRequiresAccessTo")}
            >
              {moduleI18n.t("school:copy.askAnAdministratorForAccountManagementPermission")}
            </EmptyState>
          );
        if (resource.id === "school_years") return <SchoolYearsView />;
        if (resource.id === "classes") return <SchoolClassesView />;
        if (resource.id === "teaching_groups")
          return (
            <div className="ui-stack">
              <PlanningGroups />
              <Panel as="details">
                <DisclosureSummary tabIndex={0} className="cursor-pointer text-sm font-medium">
                  {moduleI18n.t("school:copy.manageGroupMembershipsAndRules")}
                </DisclosureSummary>
                <div className="mt-4">
                  <RelatedRecords
                    resourceId="teaching_groups"
                    createLabel={moduleI18n.t("school:copy.newGroup")}
                    sections={[
                      {
                        id: "teaching_group_memberships",
                        parentField: "group_id",
                        title: moduleI18n.t("school:copy.groupStudents"),
                        createLabel: moduleI18n.t("school:copy.addStudentToGroup"),
                      },
                      {
                        id: "group_study_field_rules",
                        parentField: "group_id",
                        title: moduleI18n.t("school:copy.assignmentByFieldOfStudy"),
                        createLabel: moduleI18n.t("school:copy.addFieldOfStudy"),
                      },
                      {
                        id: "group_specialization_rules",
                        parentField: "group_id",
                        title: moduleI18n.t("school:copy.assignmentBySpecialisation"),
                        createLabel: moduleI18n.t("school:copy.addSpecialisation"),
                      },
                    ]}
                  />
                </div>
              </Panel>
            </div>
          );
      }}
    />
  );
}
