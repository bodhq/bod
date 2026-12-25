import type { AssignmentRead } from "@bod/api-client";

import {
  AsyncContent,
  EmptyState,
  FormNavigation,
  LoadingState,
  ModuleLayout,
  NavigationButton,
  Panel,
  queryContent,
  useFormNavigation,
  usePermissions,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { useState } from "react";

import { TeacherActivities } from "../../activities/authoring/views/TeacherActivities";
import { HostWorkspace } from "../../activities/live/views/HostWorkspace";
import { LiveWorkspace } from "../../activities/live/views/LiveWorkspace";
import { StudentActivities } from "../../activities/student/views/StudentActivities";
import { AssignmentForm } from "../../workflow/components/AssignmentForm";
import { useAssignments } from "../../workflow/hooks/useAssignments";
import { AssignmentBoard } from "../../workflow/views/AssignmentBoard";
import { AssignmentDetail } from "../../workflow/views/AssignmentDetail";
import { useAssignmentNavigation } from "../hooks/useAssignmentNavigation";

export function AssignmentsView() {
  return (
    <FormNavigation>
      <AssignmentWorkspace />
    </FormNavigation>
  );
}
function AssignmentWorkspace() {
  const navigate = useFormNavigation();
  const { t } = useTranslation("assignments");
  const [document] = useQueryValue("assignment");
  const [activity] = useQueryValue("activity");
  const [liveSession] = useQueryValue("liveSession");
  const [submission] = useQueryValue("submission");
  const { area, items, canHost, setArea } = useAssignmentNavigation();
  return (
    <ModuleLayout
      title={t("activity.workspaceTitle")}
      contentKey={
        area === "assignments"
          ? [area, document, submission].join(":")
          : [area, area === "live" ? liveSession : activity].join(":")
      }
      navigation={
        items.length > 1 ? (
          <ViewSwitcher
            label={t("activity.workspaceTitle")}
            items={items}
            value={area ?? ""}
            onChange={(value) => {
              if (value !== area) navigate(() => setArea(value));
            }}
          />
        ) : undefined
      }
    >
      {area === "assignments" ? (
        <AssignmentAgenda />
      ) : area === "quizzes" ? (
        canHost ? (
          <TeacherActivities onLive={(id) => setArea("live", { liveSession: id, activity: "" })} />
        ) : (
          <StudentActivities />
        )
      ) : area === "live" ? (
        canHost ? (
          <HostWorkspace />
        ) : (
          <LiveWorkspace />
        )
      ) : (
        <Panel>
          <EmptyState title={t("activity.unavailable")} />
        </Panel>
      )}
    </ModuleLayout>
  );
}

function AssignmentAgenda() {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const canWrite = can("assignments.write");
  const list = useAssignments();
  const [created, setCreated] = useState<AssignmentRead | null>(null);
  const [selected, select] = useQueryValue("assignment");
  const record =
    list.data?.find((item) => item.id === selected) ??
    (created?.id === selected ? created : undefined);

  return (
    <div className="ui-stack">
      {selected === "new" && canWrite ? (
        <AssignmentForm
          onClose={() => select("")}
          onCreated={(item) => {
            setCreated(item);
            select(item.id, {
              assignmentTab: "",
              submission: "",
              attempt: "",
              filter: "",
              search: "",
              subject: "",
              assignmentGroup: "",
            });
          }}
        />
      ) : selected ? (
        record ? (
          <AssignmentDetail key={record.id} assignment={record} onClose={() => select("")} />
        ) : (
          <Panel>
            <AsyncContent state={queryContent(list)} onRetry={() => list.refetch()}>
              {(state) =>
                state.status === "loading" ? (
                  <LoadingState layout="detail" />
                ) : (
                  <EmptyState
                    title={t("unavailable")}
                    action={
                      <NavigationButton size="default" onClick={() => select("")}>
                        {t("back")}
                      </NavigationButton>
                    }
                  />
                )
              }
            </AsyncContent>
          </Panel>
        )
      ) : (
        <AssignmentBoard
          onCreate={() => select("new")}
          onOpen={(row, progress, submission) =>
            select(row.id, {
              assignmentTab: progress ? "progress" : "instructions",
              submission: submission ?? "",
              progressState: "",
              progressSearch: "",
              progressPage: "",
              attempt: "",
            })
          }
        />
      )}
    </div>
  );
}
