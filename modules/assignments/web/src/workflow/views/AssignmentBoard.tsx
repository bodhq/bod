import type { AssignmentRead } from "@bod/api-client";

import {
  AsyncContent,
  Badge,
  Button,
  CreateButton,
  EmptyState,
  NavigationButton,
  NoResults,
  Panel,
  PanelHeader,
  queryContent,
  Stack,
  TextContent,
  usePageCommands,
  useTranslation,
} from "@bod/core";
import { ClipboardCheck, ClipboardList, MessageSquareText } from "lucide-react";
import { useRef } from "react";

import { AssignmentBoardPlaceholder } from "../../workspace/views/AssignmentsLoadingView";
import { AssignmentBoardFilters } from "../components/AssignmentBoardFilters";
import { AssignmentRow } from "../components/AssignmentRow";
import { useAssignmentBoard } from "../hooks/useAssignmentBoard";

export function AssignmentBoard({
  onOpen,
  onCreate,
  active,
}: {
  onOpen: (assignment: AssignmentRead, progress?: boolean, submission?: string) => void;
  onCreate: () => void;
  active: boolean;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation("assignments");
  const model = useAssignmentBoard();
  const create = model.canWrite && (
    <CreateButton onClick={onCreate}>{t("newAssignment")}</CreateButton>
  );
  usePageCommands(
    active && model.canWrite
      ? [{ id: "new-assignment", title: t("newAssignment"), run: onCreate }]
      : undefined,
  );
  return (
    <Stack>
      <Panel stack>
        <PanelHeader variant="page" title={t("pageTitle")} description={t("listHint")} />
        {model.query.isPending || model.query.data?.length ? (
          <AssignmentBoardFilters
            actions={create}
            searchRef={searchRef}
            model={model.query.isPending ? undefined : model}
          />
        ) : null}
      </Panel>
      <AsyncContent state={queryContent(model.query)} onRetry={() => model.query.refetch()}>
        {(state) =>
          state.status === "loading" ? (
            <AssignmentBoardPlaceholder />
          ) : !model.query.data?.length ? (
            <EmptyState
              icon={<ClipboardList size={32} />}
              action={create}
              title={t(model.canWrite ? "board.first" : "board.caughtUp")}
              description={model.canWrite ? t("flow.draftHint") : undefined}
            />
          ) : !model.visible.length ? (
            <Panel>
              <NoResults
                searchRef={searchRef}
                title={t("noMatches")}
                onClear={() =>
                  model.setFilter("all", { search: "", subject: "", assignmentGroup: "" })
                }
                clearLabel={t("showAll")}
              />
            </Panel>
          ) : (
            <Stack>
              {model.groups.map((group) => (
                <Panel key={group.id} className="ui-stack assignment-lane">
                  <PanelHeader
                    level="h3"
                    title={t("board.progressCount", {
                      label: t(`board.${group.id}`),
                      count: group.rows.length,
                    })}
                  />
                  <ul className="ui-group-list">
                    {group.rows.map((row) => {
                      const latest = row.own_submissions?.[0];
                      const feedback =
                        !model.teacher &&
                        latest &&
                        (latest.feedback_at ||
                          latest.feedback ||
                          latest.workflow_status === "reviewed" ||
                          latest.workflow_status === "returned")
                          ? latest
                          : undefined;
                      const review = model.canReview(row);
                      const pending =
                        model.canSubmit && (group.id === "returned" || group.id === "todo");
                      const late = Date.parse(row.due_at) < Date.now();
                      const overdue = !model.teacher && (pending || group.id === "locked") && late;
                      const state = row.own_workflow_state;
                      return (
                        <AssignmentRow
                          key={row.id}
                          due={row.due_at}
                          overdue={overdue}
                          title={row.title}
                          onOpen={() => onOpen(row)}
                          group={model.teacher ? row.group_name : undefined}
                          byline={[row.subject_name, model.teacher ? null : row.author_name]
                            .filter(Boolean)
                            .join(", ")}
                          actions={
                            <>
                              {feedback && (
                                <NavigationButton
                                  size="default"
                                  aria-haspopup="dialog"
                                  onClick={() => onOpen(row, false, feedback.id)}
                                >
                                  <MessageSquareText size={17} aria-hidden="true" />
                                  {t("board.openFeedback")}
                                </NavigationButton>
                              )}
                              <Button
                                aria-haspopup="dialog"
                                variant={pending ? "primary" : "secondary"}
                                onClick={() => onOpen(row, review)}
                              >
                                {review && <ClipboardCheck size={17} aria-hidden="true" />}
                                {t(
                                  review
                                    ? "board.toReview"
                                    : group.id === "preparing" && model.canWrite
                                      ? "board.openDraft"
                                      : state === "draft" && pending
                                        ? "board.resume"
                                        : pending && group.id === "returned"
                                          ? "board.revise"
                                          : pending
                                            ? "board.work"
                                            : group.id === "submitted"
                                              ? "instructions"
                                              : "open",
                                )}
                              </Button>
                            </>
                          }
                        >
                          {feedback?.feedback && (pending || group.id === "submitted") ? (
                            <div className="assignment-excerpt ui-excerpt" inert>
                              {feedback.feedback}
                            </div>
                          ) : (
                            <div className="assignment-excerpt ui-excerpt" inert>
                              <TextContent>{row.instructions}</TextContent>
                            </div>
                          )}
                          {model.teacher && group.id === "history" && (
                            <Badge kind="status">{t(row.status)}</Badge>
                          )}
                          {!model.teacher &&
                            state &&
                            state !== "missing" &&
                            !(group.id === "returned" && state === "returned") && (
                              <Badge kind="status">{t(`board.state.${state}`)}</Badge>
                            )}
                          {overdue && (
                            <p className="assignment-byline">
                              {t(row.allow_late ? "board.lateAllowed" : "board.deadlinePassed")}
                            </p>
                          )}
                        </AssignmentRow>
                      );
                    })}
                  </ul>
                </Panel>
              ))}
            </Stack>
          )
        }
      </AsyncContent>
    </Stack>
  );
}
