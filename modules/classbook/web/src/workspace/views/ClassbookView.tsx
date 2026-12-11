import {
  EmptyState,
  ModuleLayout,
  i18n as moduleI18n,
  ResourceLoading,
  ResourceWorkspace,
  useAuthUser,
  useConfirm,
  useTranslation as useModuleTranslation,
  usePermissions,
  useQueryValue,
  useRouter,
} from "@bod/core";
import { SchoolYearScope, schoolRole } from "@bod/school";
import { useState } from "react";

import { AttendanceRecords } from "../../attendance/components/AttendanceRecords";
import { OwnAttendance } from "../../attendance/components/OwnAttendance";
import { OwnAttendanceOverview } from "../../attendance/components/OwnAttendanceOverview";
import { AttendanceReviewView } from "../../attendance/views/AttendanceReviewView";
import { CompletenessView } from "../../completeness/CompletenessView";
import { ExcuseInbox } from "../../excuses/components/ExcuseInbox";
import { ExcuseRecords } from "../../excuses/components/ExcuseRecords";
import { OwnExcuses } from "../../excuses/components/OwnExcuses";
import { LessonJournal } from "../../journal/LessonJournal";
import { ClassbookNavigation } from "../ClassbookNavigation";
import { classbookViews } from "../navigation";
import "../styles.css";

export function ClassbookView() {
  useModuleTranslation("classbook");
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
      title={
        personal
          ? moduleI18n.t("classbook:copy.attendanceAndExcuses2")
          : moduleI18n.t("classbook:copy.classRegister")
      }
      className="classbook-page"
      navigation={
        views.length > 1 ? (
          <ClassbookNavigation
            views={views}
            active={creatingExcuse ? "excuses" : (current ?? "")}
            label={
              personal
                ? moduleI18n.t("classbook:copy.attendanceAndExcuses2")
                : moduleI18n.t("classbook:copy.classRegister")
            }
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
                    ? moduleI18n.t("classbook:copy.discardDraftExcuse")
                    : moduleI18n.t("classbook:copy.discardTheLessonDraft"),
                description:
                  current === "attendance"
                    ? moduleI18n.t("classbook:copy.theLessonSelectionAndRequestReasonHave")
                    : moduleI18n.t("classbook:copy.theRecordHasNotBeenSavedYet"),
                confirmLabel: moduleI18n.t("classbook:copy.discardChanges"),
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
          title={
            personal
              ? moduleI18n.t("classbook:copy.youDoNotHavePermissionToManage")
              : moduleI18n.t("classbook:copy.youDoNotHavePermissionToAccess")
          }
        >
          {moduleI18n.t("classbook:copy.askYourSchoolAdministratorForTheRequired")}
        </EmptyState>
      ) : (
        <div className="ui-stack classbook-workspace">
          {current === "check" && <CompletenessView />}
          {current === "students" && <AttendanceReviewView />}
          {current === "lessons" && <LessonJournal onDirtyChange={setDirty} />}
          {current === "overview" && <OwnAttendanceOverview />}
          {current === "attendance" && <OwnAttendance onDirtyChange={setDirty} />}
          {current === "excuses" && <OwnExcuses />}
          {current === "decide" && <ExcuseInbox />}
          {current === "manage" && (
            <ResourceWorkspace
              module="classbook"
              navigationPlacement="content"
              resourceIds={["attendance_records", "absence_excuse_requests"]}
              renderResource={(resource) => (
                <SchoolYearScope fallback={<ResourceLoading resource={resource} />}>
                  {(yearSelector) => (
                    <div className="ui-stack">
                      {yearSelector}
                      {resource.id === "absence_excuse_requests" ? (
                        <ExcuseRecords resource={resource} />
                      ) : (
                        <AttendanceRecords resource={resource} />
                      )}
                    </div>
                  )}
                </SchoolYearScope>
              )}
            />
          )}
        </div>
      )}
    </ModuleLayout>
  );
}
