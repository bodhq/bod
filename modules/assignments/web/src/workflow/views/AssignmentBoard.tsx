import type { AssignmentRead } from "@bod/api-client";

import {
  AsyncContent,
  Button,
  CreateButton,
  EmptyState,
  NoResults,
  Panel,
  PanelHeader,
  queryContent,
  TextContent,
  usePageCommands,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useRef } from "react";

import { AssignmentBoardPlaceholder } from "../../workspace/views/AssignmentsLoadingView";
import { AssignmentBoardFilters } from "../components/AssignmentBoardFilters";
import { AssignmentRow } from "../components/AssignmentRow";
import { useAssignmentBoard } from "../hooks/useAssignmentBoard";

export function AssignmentBoard({
  onOpen,
  onCreate,
}: {
  onOpen: (assignment: AssignmentRead, progress?: boolean, submission?: string) => void;
  onCreate: () => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation("assignments");
  const model = useAssignmentBoard();
  usePageCommands(
    model.canWrite
      ? [{ id: "new-assignment", title: t("newAssignment"), run: onCreate }]
      : undefined,
  );
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          variant="page"
          title={t("pageTitle")}
          actions={
            model.canWrite && <CreateButton onClick={onCreate}>{t("newAssignment")}</CreateButton>
          }
        />
        {(model.query.isPending || !!model.query.data?.length) && (
          <AssignmentBoardFilters
            searchRef={searchRef}
            model={model.query.isPending ? undefined : model}
          />
        )}
      </Panel>
      <AsyncContent state={queryContent(model.query)} onRetry={() => model.query.refetch()}>
        {(state) =>
          state.status === "loading" ? (
            <AssignmentBoardPlaceholder />
          ) : !model.query.data?.length ? (
            <EmptyState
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
            <div className="ui-stack">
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
                      const pending = group.id === "returned" || group.id === "todo";
                      const late = Date.parse(row.due_at) < Date.now();
                      const overdue = !model.teacher && (pending || group.id === "locked") && late;
                      const state = row.own_workflow_state;
                      return (
                        <AssignmentRow
                          key={row.id}
                          due={row.due_at}
                          overdue={overdue}
                          title={row.title}
                          byline={[
                            row.subject_name,
                            model.teacher ? row.group_name : row.author_name,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                          actions={
                            <>
                              {review && (
                                <Button variant="secondary" onClick={() => onOpen(row)}>
                                  {t("instructions")}
                                </Button>
                              )}
                              {feedback && (
                                <Button
                                  variant="secondary"
                                  onClick={() => onOpen(row, false, feedback.id)}
                                >
                                  {t("board.openFeedback")}
                                </Button>
                              )}
                              <Button
                                variant={pending ? "primary" : "secondary"}
                                onClick={() => onOpen(row, review)}
                              >
                                {t(
                                  review
                                    ? "board.toReview"
                                    : group.id === "preparing" && model.canWrite
                                      ? "board.openDraft"
                                      : state === "draft" && pending
                                        ? "board.resume"
                                        : group.id === "returned"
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
                            <div className="assignment-excerpt" inert>
                              {feedback.feedback}
                            </div>
                          ) : (
                            <div className="assignment-excerpt" inert>
                              <TextContent>{row.instructions}</TextContent>
                            </div>
                          )}
                          {model.teacher && group.id === "history" && (
                            <ValueText emphasis>{t(row.status)}</ValueText>
                          )}
                          {!model.teacher &&
                            state &&
                            state !== "missing" &&
                            !(group.id === "returned" && state === "returned") && (
                              <ValueText emphasis>{t(`board.state.${state}`)}</ValueText>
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
            </div>
          )
        }
      </AsyncContent>
    </div>
  );
}
