import { DisclosureSummary, EmptyState, Panel, RelatedRecords, usePermissions } from "@bod/core";

import { StudentFamilies } from "../components/StudentFamilies";
import { PlanningGroups } from "../groups/components/PlanningGroups";
import "../school.css";
import { SchoolClassesView } from "./SchoolClassesView";
import { SchoolWorkspace } from "./SchoolWorkspace";
import { SchoolYearsView } from "./SchoolYearsView";

export function SchoolView() {
  const can = usePermissions();
  return (
    <SchoolWorkspace
      renderResource={(resource) => {
        if (resource.id === "parent_students")
          return can("users.manage") ? (
            <StudentFamilies />
          ) : (
            <EmptyState title="Správa žáků a rodičů vyžaduje přístup k účtům">
              Požádejte správce o oprávnění ke správě uživatelských účtů.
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
                  Spravovat členství a pravidla skupin
                </DisclosureSummary>
                <div className="mt-4">
                  <RelatedRecords
                    resourceId="teaching_groups"
                    createLabel="Nová skupina"
                    sections={[
                      {
                        id: "teaching_group_memberships",
                        parentField: "group_id",
                        title: "Žáci ve skupině",
                        createLabel: "Přidat žáka do skupiny",
                      },
                      {
                        id: "group_study_field_rules",
                        parentField: "group_id",
                        title: "Zařazení podle oboru",
                        createLabel: "Přidat obor",
                      },
                      {
                        id: "group_specialization_rules",
                        parentField: "group_id",
                        title: "Zařazení podle zaměření",
                        createLabel: "Přidat zaměření",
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
