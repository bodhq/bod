import {
  EmptyState,
  ModuleLayout,
  ResourceWorkspace,
  useAuthUser,
  useConfirm,
  usePermissions,
  useQueryValue,
  useRouter,
} from "@bod/core";
import { SchoolYearScope, schoolRole } from "@bod/school";
import { useState } from "react";

import "../classbook.css";
import { AttendanceRecords } from "../components/AttendanceRecords";
import { ClassbookNavigation } from "../components/ClassbookNavigation";
import { ExcuseInbox } from "../components/ExcuseInbox";
import { ExcuseRecords } from "../components/ExcuseRecords";
import { LessonJournal } from "../components/LessonJournal";
import { OwnAttendance } from "../components/OwnAttendance";
import { OwnAttendanceOverview } from "../components/OwnAttendanceOverview";
import { OwnExcuses } from "../components/OwnExcuses";
import { classbookViews } from "../navigation";
import { AttendanceReviewView } from "./AttendanceReviewView";

export function ClassbookView() {
  const can = usePermissions();
  const confirm = useConfirm();
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const user = useAuthUser();
  const personal = ["student", "parent"].includes(schoolRole(user) ?? "");
  const views = classbookViews(can, schoolRole(user));
  const [selected] = useQueryValue("view");
  const creatingExcuse =
    personal && selected === "attendance" && can("classbook.read") && can("attendance.request");
  const current = creatingExcuse
    ? "attendance"
    : views.some((view) => view.id === selected)
      ? selected
      : views[0]?.id;

  return (
    <ModuleLayout
      title={personal ? "Docházka a omluvenky" : "Třídnice"}
      className="classbook-page"
      navigation={
        views.length > 1 ? (
          <ClassbookNavigation
            views={views}
            active={creatingExcuse ? "excuses" : (current ?? "")}
            label={personal ? "Docházka a omluvenky" : "Třídnice"}
            onNavigate={(event) => {
              if (
                event.defaultPrevented ||
                !dirty ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              const href = event.currentTarget.getAttribute("href");
              if (!href) return;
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
                destructive: true,
                onConfirm: () => router.push(href),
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
          {current === "students" && <AttendanceReviewView />}
          {current === "lessons" && <LessonJournal onDirtyChange={setDirty} />}
          {current === "overview" && <OwnAttendanceOverview />}
          {current === "attendance" && <OwnAttendance onDirtyChange={setDirty} />}
          {current === "excuses" && <OwnExcuses />}
          {current === "decide" && <ExcuseInbox />}
          {current === "manage" && (
            <SchoolYearScope>
              {(yearSelector) => (
                <ResourceWorkspace
                  beforeResource={yearSelector}
                  module="classbook"
                  navigationPlacement="content"
                  resourceIds={["attendance_records", "absence_excuse_requests"]}
                  renderResource={(resource) =>
                    resource.id === "absence_excuse_requests" ? (
                      <ExcuseRecords resource={resource} />
                    ) : resource.id === "attendance_records" ? (
                      <AttendanceRecords resource={resource} />
                    ) : undefined
                  }
                />
              )}
            </SchoolYearScope>
          )}
        </div>
      )}
    </ModuleLayout>
  );
}
