"use client";

import {
  BookOpen,
  ChartColumn,
  ClipboardCheck,
  MessageSquare,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";
import { useState } from "react";

import { schoolRole } from "@/core/auth/roles";
import { useAuthUser } from "@/core/auth/store";
import { useQueryValue } from "@/core/hooks/useQueryValue";
import { RelatedRecords } from "@/core/records/components/RelatedRecords";
import { ResourceWorkspace } from "@/core/records/components/ResourceWorkspace";
import { usePermissions } from "@/core/records/hooks";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ModuleLayout } from "@/core/ui/layout/Page";
import { ViewSwitcher } from "@/core/ui/navigation/ViewSwitcher";
import { useConfirm } from "@/core/ui/overlays/ConfirmProvider";
import { SchoolYearScope } from "@/modules/school/components/SchoolYearScope";

import "../classbook.css";
import { ExcuseInbox } from "../components/ExcuseInbox";
import { LessonJournal } from "../components/LessonJournal";
import { OwnAttendance } from "../components/OwnAttendance";
import { OwnAttendanceOverview } from "../components/OwnAttendanceOverview";
import { OwnExcuses } from "../components/OwnExcuses";
import { classbookViews } from "../navigation";

export function ClassbookView() {
  const can = usePermissions();
  const confirm = useConfirm();
  const [dirty, setDirty] = useState(false);
  const user = useAuthUser();
  const personal = ["student", "parent"].includes(schoolRole(user) ?? "");
  const views = classbookViews(can, schoolRole(user));
  const [selected, setSelected] = useQueryValue("view");
  const current = views.some((view) => view.id === selected) ? selected : views[0]?.id;

  return (
    <ModuleLayout
      title={personal ? "Docházka a omluvenky" : "Třídnice"}
      className="classbook-page"
      navigation={
        views.length > 1 ? (
          <ViewSwitcher
            label={personal ? "Docházka a omluvenky" : "Třídnice"}
            items={views.map((item) => ({
              ...item,
              icon:
                (
                  {
                    lessons: BookOpen,
                    attendance: UserCheck,
                    overview: ChartColumn,
                    excuses: MessageSquare,
                    decide: ClipboardCheck,
                    manage: SlidersHorizontal,
                  } as Record<string, typeof BookOpen>
                )[item.id] ?? BookOpen,
            }))}
            value={current ?? ""}
            onChange={(value) => {
              if (!dirty) {
                setSelected(value);
                return;
              }
              confirm({
                title:
                  current === "attendance"
                    ? "Zahodit rozepsanou omluvenku?"
                    : "Zahodit rozepsaný zápis?",
                description:
                  current === "attendance"
                    ? "Výběr hodin a důvod žádosti ještě nejsou odeslané."
                    : "Zápis ještě není uložený.",
                confirmLabel: "Zahodit změny",
                onConfirm: () => setSelected(value),
              });
            }}
          />
        ) : undefined
      }
    >
      {!current ? (
        <EmptyState
          title={personal ? "K docházce nemáte oprávnění" : "Ke třídnici nemáte oprávnění"}
        >
          Příslušná oprávnění přiděluje správce školy.
        </EmptyState>
      ) : (
        <div className="ui-stack classbook-workspace">
          {current === "lessons" && <LessonJournal onDirtyChange={setDirty} />}
          {current === "overview" && <OwnAttendanceOverview />}
          {current === "attendance" && <OwnAttendance onDirtyChange={setDirty} />}
          {current === "excuses" && <OwnExcuses />}
          {current === "decide" && <ExcuseInbox />}
          {current === "manage" && (
            <SchoolYearScope>
              <ResourceWorkspace
                module="classbook"
                resourceIds={["attendance_records", "absence_excuse_requests"]}
                renderResource={(resource) =>
                  resource.id === "absence_excuse_requests" ? (
                    <RelatedRecords
                      resourceId={resource.id}
                      sections={[
                        {
                          id: "absence_excuse_items",
                          parentField: "request_id",
                          title: "Absence v omluvence",
                        },
                      ]}
                    />
                  ) : undefined
                }
              />
            </SchoolYearScope>
          )}
        </div>
      )}
    </ModuleLayout>
  );
}
