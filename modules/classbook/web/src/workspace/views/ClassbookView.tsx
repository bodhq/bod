import {
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  i18n as moduleI18n,
  useAuthUser,
  useConfirm,
  useTranslation as useModuleTranslation,
  usePermissions,
  useQueryValue,
  useRouter,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useState } from "react";

import { OwnAttendance } from "../../attendance/components/OwnAttendance";
import { OwnAttendanceOverview } from "../../attendance/components/OwnAttendanceOverview";
import { AttendanceReviewView } from "../../attendance/views/AttendanceReviewView";
import { CompletenessView } from "../../completeness/views/CompletenessView";
import { ExcuseInbox } from "../../excuses/components/ExcuseInbox";
import { OwnExcuses } from "../../excuses/components/OwnExcuses";
import { LessonJournal } from "../../journal/components/LessonJournal";
import { ClassbookNavigation } from "../components/ClassbookNavigation";
import { useExcuseScope } from "../hooks/useExcuseScope";
import { classbookViews } from "../navigation";
import "../styles.css";
import { ClassbookManagement } from "./ClassbookManagement";

export function ClassbookView() {
  useModuleTranslation("classbook");
  const can = usePermissions();
  const confirm = useConfirm();
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const user = useAuthUser();
  const personal = ["student", "parent"].includes(schoolRole(user) ?? "");
  const role = schoolRole(user);
  const checkScope = role === "teacher" && can("attendance.excuse") && !can("classbook.manage");
  const access = useExcuseScope(checkScope);
  const scope = checkScope ? access.data?.scope : undefined;
  const views = classbookViews(can, role, scope);
  const [selected] = useQueryValue("view");
  const [student] = useQueryValue("student");
  const [absenceDay] = useQueryValue("absenceDay");
  const creatingExcuse =
    personal && selected === "attendance" && can("classbook.read") && can("attendance.request");
  const current = creatingExcuse
    ? "attendance"
    : views.some((view) => view.id === selected)
      ? selected
      : views[0]?.id;

  return (
    <ModuleLayout
      contentKey={current}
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
      {checkScope && !access.data && access.isError && (
        <ErrorState error={access.error} onRetry={() => access.refetch()} />
      )}
      {checkScope &&
      (!views.length || ["students", "decide", "check"].includes(selected)) &&
      !access.data ? (
        access.isPending ? (
          <LoadingState layout="inline" />
        ) : null
      ) : !current ? (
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
          {current === "attendance" && (
            <OwnAttendance key={JSON.stringify([student, absenceDay])} onDirtyChange={setDirty} />
          )}
          {current === "excuses" && <OwnExcuses />}
          {current === "decide" && <ExcuseInbox readOnly={scope === "read"} />}
          {current === "manage" && <ClassbookManagement />}
        </div>
      )}
    </ModuleLayout>
  );
}
