import type { AssignmentRead } from "@bod/api-client";

import {
  AsyncContent,
  Button,
  ChoiceGroup,
  EmptyState,
  Input,
  NavigationButton,
  Panel,
  PanelHeader,
  queryContent,
  Select,
  TextContent,
  usePageCommands,
  useTranslation,
} from "@bod/core";

import { AssignmentBoardPlaceholder } from "../../workspace/views/AssignmentsLoadingView";
import { Deadline } from "../components/Deadline";
import { useAssignmentBoard } from "../hooks/useAssignmentBoard";

export function AssignmentBoard({
  onOpen,
  onCreate,
}: {
  onOpen: (assignment: AssignmentRead, progress?: boolean, submission?: string) => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation("assignments");
  const model = useAssignmentBoard();
  usePageCommands(
    model.canWrite
      ? [{ id: "new-assignment", title: t("newAssignment"), run: onCreate }]
      : undefined,
  );
  if (model.query.isSuccess && !model.query.data.length) {
    return (
      <Panel>
        <EmptyState
          title={t(model.canWrite ? "board.first" : "board.caughtUp")}
          description={model.canWrite ? t("flow.draftHint") : undefined}
          action={model.canWrite && <Button onClick={onCreate}>{t("newAssignment")}</Button>}
        />
      </Panel>
    );
  }
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={t("pageTitle")}
          actions={model.canWrite && <Button onClick={onCreate}>{t("newAssignment")}</Button>}
        />
        <div className="ui-form-grid" data-layout="filters">
          <Input
            type="search"
            aria-label={t("findRecord")}
            placeholder={t("findRecord")}
            value={model.search}
            onChange={(event) => model.setSearch(event.target.value, {}, { replace: true })}
          />
          {model.teacher && (model.teachingGroups.length > 1 || model.groupId) && (
            <Select
              aria-label={t("group")}
              searchable
              value={model.groupId}
              onValueChange={model.setGroupId}
            >
              <option value="">{t("board.allGroups")}</option>
              {model.teachingGroups.map(([id, label]) => (
                <option key={id} value={id}>
                  {label || t("unknownGroup")}
                </option>
              ))}
            </Select>
          )}
          {(model.subjects.length > 1 || model.subject) && (
            <Select
              aria-label={t("subject")}
              value={model.subject}
              onValueChange={model.setSubject}
            >
              <option value="">{t("board.allSubjects")}</option>
              {model.subjects.map(([id, name]) => (
                <option key={id} value={id}>
                  {name || t("unknownSubject")}
                </option>
              ))}
            </Select>
          )}
        </div>
        <ChoiceGroup
          variant="filter"
          stretch={false}
          label={t("filterLabel")}
          value={model.filter}
          onChange={model.setFilter}
          options={[
            { value: "all", label: t("all") },
            { value: "upcoming", label: t("upcoming") },
            { value: "past", label: t("past") },
            ...(model.teacher
              ? [{ value: "drafts", label: t("drafts") }]
              : [
                  { value: "todo", label: t("board.todo") },
                  { value: "returned", label: t("board.state.returned") },
                  { value: "reviewed", label: t("feedback") },
                ]),
          ]}
        />
      </Panel>
      <AsyncContent state={queryContent(model.query)} onRetry={() => model.query.refetch()}>
        {(state) =>
          state.status === "loading" ? (
            <AssignmentBoardPlaceholder />
          ) : !model.visible.length ? (
            <Panel>
              <EmptyState
                title={model.query.data?.length ? t("noMatches") : t("empty")}
                action={
                  model.query.data?.length ? (
                    <NavigationButton
                      size="default"
                      onClick={() =>
                        model.setFilter("all", { search: "", subject: "", assignmentGroup: "" })
                      }
                    >
                      {t("showAll")}
                    </NavigationButton>
                  ) : undefined
                }
              />
            </Panel>
          ) : (
            <div className="ui-stack">
              {model.groups.map((group) => (
                <Panel key={group.id} className="assignment-lane">
                  <PanelHeader
                    level="h3"
                    title={t("board.progressCount", {
                      label: t(`board.${group.id}`),
                      count: group.rows.length,
                    })}
                  />
                  <ul className="assignment-cards">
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
                        <li key={row.id} className="assignment-card">
                          <Deadline due={row.due_at} overdue={overdue} />
                          <div className="assignment-copy">
                            <p className="assignment-byline">
                              {[row.subject_name, model.teacher ? row.group_name : row.author_name]
                                .filter(Boolean)
                                .join(", ")}
                            </p>
                            <h4>{row.title}</h4>
                            {feedback?.feedback && (pending || group.id === "submitted") ? (
                              <div className="assignment-excerpt" inert>
                                {feedback.feedback}
                              </div>
                            ) : (
                              <div className="assignment-excerpt" inert>
                                <TextContent>{row.instructions}</TextContent>
                              </div>
                            )}
                            {model.teacher && group.id === "history" && <p>{t(row.status)}</p>}
                            {!model.teacher &&
                              state &&
                              state !== "missing" &&
                              !(group.id === "returned" && state === "returned") && (
                                <p className="assignment-byline">{t(`board.state.${state}`)}</p>
                              )}
                            {overdue && (
                              <p className="assignment-byline">
                                {t(row.allow_late ? "board.lateAllowed" : "board.deadlinePassed")}
                              </p>
                            )}
                          </div>
                          <div className="page-actions">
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
                          </div>
                        </li>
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
