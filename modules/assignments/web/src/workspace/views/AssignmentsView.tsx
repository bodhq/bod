import type { AssignmentRead } from "@bod/api-client";

import {
  AsyncContent,
  EmptyState,
  FormNavigation,
  LoadingState,
  ModuleLayout,
  Panel,
  queryContent,
  Stack,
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
import { AssignmentDialog } from "./AssignmentDialog";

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
  const { area, items, canHost, setArea } = useAssignmentNavigation();
  return (
    <ModuleLayout
      title={t("activity.workspaceTitle")}
      contentKey={area}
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

  const reset = {
    assignmentTab: "",
    submission: "",
    attempt: "",
    progressState: "",
    progressSearch: "",
    progressPage: "",
  };
  const close = () => select("", reset);
  return (
    <Stack>
      <AssignmentBoard
        onCreate={() => select("new", reset)}
        active={!selected}
        onOpen={(row, progress, submission) =>
          select(row.id, {
            ...reset,
            assignmentTab: progress ? "progress" : "instructions",
            submission: submission ?? "",
          })
        }
      />
      {selected === "new" && canWrite ? (
        <AssignmentForm
          onClose={close}
          onCreated={(item) => {
            setCreated(item);
            select(item.id, reset, { replace: true });
          }}
        />
      ) : selected ? (
        <AssignmentDialog title={record?.title || t("pageTitle")} onClose={close}>
          {record ? (
            <AssignmentDetail key={record.id} assignment={record} />
          ) : (
            <AsyncContent state={queryContent(list)} onRetry={() => list.refetch()}>
              {(state) =>
                state.status === "loading" ? (
                  <LoadingState layout="detail" />
                ) : (
                  <EmptyState title={t("unavailable")} />
                )
              }
            </AsyncContent>
          )}
        </AssignmentDialog>
      ) : null}
    </Stack>
  );
}
